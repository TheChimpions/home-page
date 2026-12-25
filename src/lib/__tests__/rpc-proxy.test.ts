import { describe, expect, it } from "vitest";
import {
  MAX_BATCH_SIZE,
  RATE_LIMIT_PER_MINUTE,
  isSameOrigin,
  underRateLimit,
  validateRpcPayload,
  type RateLimitStore,
} from "../rpc-proxy";

const PROGRAM = "GrA1Lprogram11111111111111111111111111111111";
const call = (method: string, params: unknown[] = []) => ({
  jsonrpc: "2.0",
  id: 1,
  method,
  params,
});

describe("validateRpcPayload", () => {
  it("lets through the calls the site's pages make", () => {
    for (const method of [
      "getBalance",
      "getAccountInfo",
      "getTokenAccountsByOwner",
      "getLatestBlockhash",
      "sendTransaction",
      "getSignatureStatuses",
      "getBlockHeight",
    ]) {
      expect(validateRpcPayload(call(method), PROGRAM)).toEqual({ ok: true, calls: 1 });
    }
  });

  // The proxy spends the site's provider key for whoever calls it, so the
  // costly and the unrelated methods stay shut.
  it("refuses methods the site does not use", () => {
    for (const method of [
      "getBlock",
      "getSignaturesForAddress",
      "getTransaction",
      "getAssetsByGroup",
      "getLargestAccounts",
      "requestAirdrop",
    ]) {
      const result = validateRpcPayload(call(method), PROGRAM);
      expect(result).toEqual({ ok: false, error: `Method not allowed: ${method}` });
    }
  });

  it("allows getProgramAccounts for the Grail Grove program only", () => {
    expect(
      validateRpcPayload(call("getProgramAccounts", [PROGRAM, {}]), PROGRAM).ok,
    ).toBe(true);
    for (const params of [
      ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", {}],
      [],
      undefined,
    ]) {
      expect(
        validateRpcPayload({ ...call("getProgramAccounts"), params }, PROGRAM).ok,
      ).toBe(false);
    }
  });

  it("counts a batch and refuses it whole when one call is not allowed", () => {
    expect(
      validateRpcPayload([call("getBalance"), call("getSlot")], PROGRAM),
    ).toEqual({ ok: true, calls: 2 });
    expect(
      validateRpcPayload([call("getBalance"), call("getBlock")], PROGRAM).ok,
    ).toBe(false);
  });

  it("refuses an empty or oversized batch", () => {
    expect(validateRpcPayload([], PROGRAM).ok).toBe(false);
    const batch = Array.from({ length: MAX_BATCH_SIZE + 1 }, () => call("getSlot"));
    expect(validateRpcPayload(batch, PROGRAM).ok).toBe(false);
    expect(validateRpcPayload(batch.slice(1), PROGRAM).ok).toBe(true);
  });

  it("refuses what is not a JSON-RPC request", () => {
    for (const payload of [null, "getBalance", 7, {}, { method: 7 }, [[call("getSlot")]]]) {
      expect(validateRpcPayload(payload, PROGRAM)).toEqual({
        ok: false,
        error: "Not a JSON-RPC request",
      });
    }
  });

  it("does not echo an arbitrarily long method name back", () => {
    const result = validateRpcPayload(call("x".repeat(5000)), PROGRAM);
    expect(result.ok).toBe(false);
    expect((result as { error: string }).error.length).toBeLessThan(100);
  });
});

describe("isSameOrigin", () => {
  it("accepts a page of this site", () => {
    expect(isSameOrigin("https://chimpions.co", "chimpions.co")).toBe(true);
    expect(isSameOrigin("http://localhost:3000", "localhost:3000")).toBe(true);
  });

  it("refuses another site, a missing Origin and a malformed one", () => {
    expect(isSameOrigin("https://evil.example", "chimpions.co")).toBe(false);
    expect(isSameOrigin("https://chimpions.co.evil.example", "chimpions.co")).toBe(false);
    expect(isSameOrigin("http://localhost:3001", "localhost:3000")).toBe(false);
    expect(isSameOrigin(null, "chimpions.co")).toBe(false);
    expect(isSameOrigin("https://chimpions.co", null)).toBe(false);
    expect(isSameOrigin("null", "chimpions.co")).toBe(false);
  });
});

describe("underRateLimit", () => {
  function store() {
    const counts = new Map<string, number>();
    const expired: string[] = [];
    const impl: RateLimitStore = {
      async incrby(key, amount) {
        counts.set(key, (counts.get(key) ?? 0) + amount);
        return counts.get(key)!;
      },
      async expire(key) {
        expired.push(key);
      },
    };
    return { impl, counts, expired };
  }

  it("allows up to the limit in a minute and refuses past it", async () => {
    const { impl } = store();
    const now = 1_800_000_000_000;
    expect(await underRateLimit(impl, "1.2.3.4", RATE_LIMIT_PER_MINUTE, now)).toBe(true);
    expect(await underRateLimit(impl, "1.2.3.4", 1, now)).toBe(false);
  });

  it("counts each address and each minute apart", async () => {
    const { impl } = store();
    const now = 1_800_000_000_000;
    await underRateLimit(impl, "1.2.3.4", RATE_LIMIT_PER_MINUTE, now);
    expect(await underRateLimit(impl, "5.6.7.8", 1, now)).toBe(true);
    expect(await underRateLimit(impl, "1.2.3.4", 1, now + 60_000)).toBe(true);
  });

  it("counts a batch as its number of calls", async () => {
    const { impl, counts } = store();
    await underRateLimit(impl, "1.2.3.4", 7, 0);
    expect([...counts.values()]).toEqual([7]);
  });

  it("sets the counter to expire once, when it is created", async () => {
    const { impl, expired } = store();
    await underRateLimit(impl, "1.2.3.4", 1, 0);
    await underRateLimit(impl, "1.2.3.4", 1, 0);
    expect(expired).toHaveLength(1);
  });

  it("lets the call through with no store or a failing one", async () => {
    expect(await underRateLimit(null, "1.2.3.4", 1)).toBe(true);
    const failing: RateLimitStore = {
      incrby: () => Promise.reject(new Error("redis down")),
      expire: () => Promise.resolve(),
    };
    expect(await underRateLimit(failing, "1.2.3.4", 1)).toBe(true);
  });
});
