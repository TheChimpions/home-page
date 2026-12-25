import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Stands in for Next's data cache: the first result is kept for good, and, as
// in Next, a call that throws stores nothing.
vi.mock("next/cache", () => ({
  unstable_cache: <T>(fn: () => Promise<T>) => {
    let stored: { value: T } | null = null;
    return async () => {
      if (!stored) stored = { value: await fn() };
      return stored.value;
    };
  },
}));

const asset = (id: string, name: string) => ({
  id,
  content: {
    metadata: { name, attributes: [{ trait_type: "Tribe", value: "Forest" }] },
    links: { image: `https://img.test/${id}.png` },
  },
  ownership: { owner: "owner111" },
});

const helius = vi.fn();
const ok = (items: unknown[]) =>
  new Response(JSON.stringify({ result: { items } }), { status: 200 });

async function loadFetchAllChimpions() {
  vi.resetModules();
  return (await import("../solana-nft")).fetchAllChimpions;
}

beforeEach(() => {
  vi.stubEnv("HELIUS_API_KEY", "test-key");
  vi.stubEnv("KV_REST_API_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  helius.mockReset();
  vi.stubGlobal("fetch", helius);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fetchAllChimpions", () => {
  // The failure this guards against: the Helius key was revoked, the lookup
  // failed, [] was cached for 30 days, and the gallery stayed empty after the
  // key was replaced.
  it("does not cache a failed lookup: the next call asks again and gets the collection", async () => {
    const fetchAllChimpions = await loadFetchAllChimpions();
    helius.mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }));
    expect(await fetchAllChimpions()).toEqual([]);

    helius.mockResolvedValueOnce(ok([asset("mintB", "Bravo"), asset("mintA", "Alpha")]));
    const nfts = await fetchAllChimpions();
    expect(nfts.map((nft) => nft.name)).toEqual(["Alpha", "Bravo"]);
    expect(helius).toHaveBeenCalledTimes(2);
  });

  it("does not cache an empty collection or an RPC error either", async () => {
    const fetchAllChimpions = await loadFetchAllChimpions();
    helius.mockResolvedValueOnce(ok([]));
    expect(await fetchAllChimpions()).toEqual([]);
    helius.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: -32000, message: "nope" } })),
    );
    expect(await fetchAllChimpions()).toEqual([]);
    helius.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await fetchAllChimpions()).toEqual([]);

    helius.mockResolvedValueOnce(ok([asset("mintA", "Alpha")]));
    expect(await fetchAllChimpions()).toHaveLength(1);
  });

  it("caches a good collection: later calls do not ask Helius again", async () => {
    const fetchAllChimpions = await loadFetchAllChimpions();
    helius.mockResolvedValueOnce(ok([asset("mintA", "Alpha")]));
    await fetchAllChimpions();
    expect(await fetchAllChimpions()).toHaveLength(1);
    expect(helius).toHaveBeenCalledOnce();
  });

  it("gives an empty list, uncached, when the key is not configured", async () => {
    vi.stubEnv("HELIUS_API_KEY", "");
    const fetchAllChimpions = await loadFetchAllChimpions();
    expect(await fetchAllChimpions()).toEqual([]);
    expect(helius).not.toHaveBeenCalled();
  });
});
