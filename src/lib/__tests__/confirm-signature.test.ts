import { describe, expect, it } from "vitest";
import { confirmSignature } from "../confirm-signature";

type Status = { confirmationStatus?: string; err: unknown } | null;

/** A connection that answers getSignatureStatuses with `statuses` in turn. */
function connection(statuses: Status[], blockHeight = 100) {
  const calls = { status: 0, height: 0 };
  return {
    calls,
    getSignatureStatuses: async () => {
      const value = statuses[Math.min(calls.status, statuses.length - 1)];
      calls.status++;
      return { context: { slot: 1 }, value: [value] };
    },
    getBlockHeight: async () => {
      calls.height++;
      return blockHeight;
    },
  } as unknown as Parameters<typeof confirmSignature>[0] & {
    calls: { status: number; height: number };
  };
}

const noSleep = () => Promise.resolve();
const SIG = "5gmwR1Tma7rg";

describe("confirmSignature", () => {
  it("returns once the transaction is confirmed", async () => {
    const conn = connection([
      null,
      { confirmationStatus: "processed", err: null },
      { confirmationStatus: "confirmed", err: null },
    ]);
    await confirmSignature(conn, SIG, { sleep: noSleep });
    expect(conn.calls.status).toBe(3);
  });

  it("accepts finalized as well", async () => {
    const conn = connection([{ confirmationStatus: "finalized", err: null }]);
    await confirmSignature(conn, SIG, { sleep: noSleep });
    expect(conn.calls.status).toBe(1);
  });

  // confirmTransaction returned the error for the caller to check, and the
  // stake flow did not check it: a failed swap was reported as done.
  it("throws when the transaction failed on chain", async () => {
    const conn = connection([
      { confirmationStatus: "confirmed", err: { InstructionError: [0, "Custom"] } },
    ]);
    await expect(confirmSignature(conn, SIG, { sleep: noSleep })).rejects.toThrow(
      `Transaction ${SIG} failed: {"InstructionError":[0,"Custom"]}`,
    );
  });

  it("throws when the blockhash expired before it landed", async () => {
    const conn = connection([null], 501);
    await expect(
      confirmSignature(conn, SIG, { lastValidBlockHeight: 500, sleep: noSleep }),
    ).rejects.toThrow("expired");
    expect(conn.calls.status).toBe(1);
  });

  it("keeps waiting while the blockhash is still valid", async () => {
    const conn = connection([null, null, { confirmationStatus: "confirmed", err: null }], 499);
    await confirmSignature(conn, SIG, { lastValidBlockHeight: 500, sleep: noSleep });
    expect(conn.calls.status).toBe(3);
  });

  it("does not call a seen transaction expired", async () => {
    const conn = connection(
      [
        { confirmationStatus: "processed", err: null },
        { confirmationStatus: "confirmed", err: null },
      ],
      501,
    );
    await confirmSignature(conn, SIG, { lastValidBlockHeight: 500, sleep: noSleep });
    expect(conn.calls.height).toBe(0);
  });

  it("gives up after the timeout and says it may still land", async () => {
    const conn = connection([null]);
    await expect(
      confirmSignature(conn, SIG, { timeoutMs: 6_000, intervalMs: 1_500, sleep: noSleep }),
    ).rejects.toThrow("was not confirmed in 6s. It may still land");
    expect(conn.calls.status).toBe(4);
  });
});
