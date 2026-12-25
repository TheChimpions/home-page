import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../route";

const KEY = "test-key-0000-1111-2222";
const ORIGIN = "https://chimpions.test";

function request(body: string, headers: Record<string, string> = { origin: ORIGIN }) {
  return new NextRequest(`${ORIGIN}/api/rpc`, {
    method: "POST",
    headers: { host: "chimpions.test", "content-type": "application/json", ...headers },
    body,
  });
}

const slotCall = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot" });
const upstream = vi.fn();

beforeEach(() => {
  vi.stubEnv("HELIUS_API_KEY", KEY);
  vi.stubEnv("KV_REST_API_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  upstream.mockReset();
  upstream.mockResolvedValue(
    new Response('{"jsonrpc":"2.0","id":1,"result":484198446}', { status: 200 }),
  );
  vi.stubGlobal("fetch", upstream);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/rpc", () => {
  it("forwards an allowed call to Helius with the server's key and returns the answer", async () => {
    const response = await POST(request(slotCall));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ jsonrpc: "2.0", id: 1, result: 484198446 });
    expect(upstream).toHaveBeenCalledOnce();
    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe(`https://mainnet.helius-rpc.com/?api-key=${KEY}`);
    expect(init.body).toBe(slotCall);
  });

  it("never sends the key back, in the body or a header", async () => {
    const response = await POST(request(slotCall));
    const headers = [...response.headers].flat().join(" ");
    expect(await response.text()).not.toContain(KEY);
    expect(headers).not.toContain(KEY);
  });

  // A fetch failure names the URL it was fetching, and the URL holds the key.
  it("keeps the key out of the answer when the provider cannot be reached", async () => {
    upstream.mockRejectedValue(
      new TypeError(`fetch failed: https://mainnet.helius-rpc.com/?api-key=${KEY}`),
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(request(slotCall));

    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain(KEY);
    expect(JSON.stringify(logged.mock.calls)).not.toContain(KEY);
    logged.mockRestore();
  });

  it("passes the provider's status through", async () => {
    upstream.mockResolvedValue(new Response("Unauthorized", { status: 401 }));
    expect((await POST(request(slotCall))).status).toBe(401);
  });

  it("refuses another site's page, and a request with no Origin, without calling the provider", async () => {
    expect((await POST(request(slotCall, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await POST(request(slotCall, {}))).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("refuses a method off the list without calling the provider", async () => {
    const response = await POST(
      request(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBlock", params: [1] })),
    );
    expect(response.status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("refuses a body that is not JSON, or too large", async () => {
    expect((await POST(request("getSlot"))).status).toBe(400);
    expect((await POST(request(JSON.stringify("x".repeat(20_000))))).status).toBe(413);
    expect(upstream).not.toHaveBeenCalled();
  });
});
