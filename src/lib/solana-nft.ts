import { unstable_cache } from "next/cache";
import { ChimpionMetadata } from "@/types/nft";
import { mergeMatricaEntries, scrapeMatricaOwners } from "./matrica";
import {
  detectListingByHolder,
  fetchActiveListings,
  MARKETPLACE_ADDRESSES,
} from "./marketplace-listings";
import { fetchTensorListingsBatch } from "./tensor-listings";
import { getAllScrapedTwitters } from "./twitter-overrides";
import {
  getAllListingsByMint,
  getAllMatricaByWallet,
  getAllProvenanceByMint,
  setListingsByMint,
  setMatricaByWallet,
  setProvenanceByMint,
  type MatricaEntry,
  type ProvenanceStep,
} from "./enrichment-cache";
import { fetchProvenanceBatch } from "./provenance";
import { mergeListings, mergeProvenance } from "./enrichment-merge";
import { isEscrowOrProgramAccount } from "./program-accounts";
import { COLLECTION_ADDRESS } from "./collection";
import { resolveAssetImage } from "./asset-overrides";
import { getArtists, getAttribute } from "./utils";

interface HeliusAssetFile {
  mime?: string;
  cdn_uri?: string;
  uri?: string;
}

interface HeliusAssetMetadata {
  name?: string;
  animation_url?: string;
  image?: string;
  attributes?: { trait_type: string; value: string }[];
}

interface HeliusAsset {
  id: string;
  content?: {
    metadata?: HeliusAssetMetadata;
    json_uri?: string;
    files?: HeliusAssetFile[];
    links?: { image?: string };
  };
  ownership?: { owner?: string };
}

const HELIUS_API_KEY = process.env.HELIUS_API_KEY;

const ASSEMBLY_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

// assembleAllNFTs throws when it has no collection to give, and a call that
// throws is not stored. It used to return [] on any failure, so the day the
// Helius key was revoked an empty collection was cached for 30 days and the
// gallery stayed empty after the key was replaced. v6 drops that entry.
const cachedAssemble = unstable_cache(
  () => assembleAllNFTs(),
  ["chimpions-assembly-v6"],
  { revalidate: ASSEMBLY_TTL_SECONDS, tags: ["chimpions-assembly"] },
);

export async function fetchAllChimpions(): Promise<ChimpionMetadata[]> {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    console.log("[cache] build phase: returning []");
    return [];
  }
  let skeleton: ChimpionMetadata[];
  try {
    skeleton = await cachedAssemble();
  } catch (error) {
    // Not cached: the next request asks Helius again.
    console.error("[cache] assembly error:", error);
    return [];
  }
  const nfts = skeleton.map((n) => ({ ...n }));
  await applyEnrichmentFromCache(nfts);
  return nfts;
}

/** The whole collection from Helius. Throws rather than return an empty one. */
async function assembleAllNFTs(): Promise<ChimpionMetadata[]> {
  const t0 = Date.now();
  console.log(`[helius] fetching getAssetsByGroup (${COLLECTION_ADDRESS})`);

  if (!HELIUS_API_KEY) {
    throw new Error("HELIUS_API_KEY is not configured in .env.local");
  }

  const url = `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "the-chimpions",
      method: "getAssetsByGroup",
      params: {
        groupKey: "collection",
        groupValue: COLLECTION_ADDRESS,
        limit: 1000,
        page: 1,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(
      `Helius API error: ${response.status} ${response.statusText}`,
    );
  }

  const data = await response.json();

  if (data.error) {
    throw new Error(`Helius API error: ${JSON.stringify(data.error)}`);
  }

  const assets = data.result?.items || [];
  console.log(
    `[helius] returned ${assets.length} assets in ${Date.now() - t0}ms`,
  );

  if (assets.length === 0) {
    throw new Error(
      `Helius returned no assets for collection ${COLLECTION_ADDRESS}`,
    );
  }

  const nftsPromises = (assets as HeliusAsset[]).map(async (asset, index) => {
    try {
      const metadata = asset.content?.metadata;
      const jsonUri = asset.content?.json_uri;

      let fullMetadata: HeliusAssetMetadata | undefined = metadata;
      if (
        jsonUri &&
        (!metadata?.attributes || metadata.attributes.length === 0)
      ) {
        try {
          const metaResponse = await fetch(jsonUri);
          if (metaResponse.ok) {
            fullMetadata = await metaResponse.json();
          }
        } catch (err) {
          console.warn(`Failed to fetch metadata from ${jsonUri}:`, err);
        }
      }

      const attributes =
        fullMetadata?.attributes || asset.content?.metadata?.attributes || [];

      const tribe = getAttribute(attributes, "Tribe");
      const type = getAttribute(attributes, "Type");
      const artists = getArtists(attributes).join(", ");

      const files = asset.content?.files || [];
      const gifFile = files.find(
        (f) => f.mime === "image/gif" || f.cdn_uri?.includes(".gif"),
      );

      const image = resolveAssetImage(
        asset.id,
        fullMetadata?.animation_url ||
          gifFile?.cdn_uri ||
          gifFile?.uri ||
          asset.content?.links?.image ||
          fullMetadata?.image ||
          files[0]?.cdn_uri ||
          files[0]?.uri ||
          "",
      );

      return {
        tokenId: index + 1,
        mint: asset.id,
        name:
          fullMetadata?.name || metadata?.name || `Chimpion #${index + 1}`,
        image,
        animationUrl: resolveAssetImage(
          asset.id,
          fullMetadata?.animation_url || image,
        ),
        attributes,
        tribe: tribe || "Unknown",
        type: type || "1/1",
        artist: artists || "Unknown",
        holder: asset.ownership?.owner || "Unknown",
      };
    } catch (error) {
      console.error(`Error processing NFT ${index}:`, error);
      return null;
    }
  });

  const nfts = (await Promise.all(nftsPromises)).filter(
    (nft) => nft !== null,
  ) as ChimpionMetadata[];

  nfts.sort((a, b) => a.name.localeCompare(b.name));

  nfts.forEach((nft, index) => {
    nft.tokenId = index + 1;
  });

  console.log(
    `[helius] assembled ${nfts.length} NFT skeletons in ${Date.now() - t0}ms (no enrichment — applied per-request)`,
  );

  return nfts;
}

export async function getCacheSnapshot(): Promise<{
  count: number;
  nfts: ChimpionMetadata[];
}> {
  const nfts = await fetchAllChimpions();
  return {
    count: nfts.length,
    nfts,
  };
}

async function applyEnrichmentFromCache(
  nfts: ChimpionMetadata[],
): Promise<void> {
  const [matricaByWallet, listingsByMint, scrapedByUsername, provenanceByMint] =
    await Promise.all([
      getAllMatricaByWallet(),
      getAllListingsByMint(),
      getAllScrapedTwitters(),
      getAllProvenanceByMint(),
    ]);

  let nftsWithName = 0;
  let nftsWithTwitter = 0;
  let nftsWithListing = 0;
  let nftsWithProvenance = 0;

  for (const nft of nfts) {
    if (nft.holder) {
      const entry = matricaByWallet[nft.holder];
      if (entry?.username) {
        nft.holderName = entry.username;
        nftsWithName++;
        const handle = scrapedByUsername[entry.username] ?? entry.twitter;
        if (handle) {
          nft.holderTwitter = handle;
          nftsWithTwitter++;
        }
      }
    }
    if (nft.mint) {
      const listing = listingsByMint[nft.mint];
      if (listing) {
        nft.listing = listing;
        nftsWithListing++;
      } else if (nft.holder) {
        const holderListing = detectListingByHolder(nft.holder, nft.mint);
        if (holderListing) {
          nft.listing = holderListing;
          nftsWithListing++;
        }
      }

      const rawSteps = provenanceByMint[nft.mint];
      // Drop escrow/PDA hops at read time too, so chains stored before this
      // filtering existed are cleaned without waiting for a provenance rebuild.
      const steps = rawSteps?.filter(
        (s) =>
          !MARKETPLACE_ADDRESSES.has(s.wallet) &&
          !isEscrowOrProgramAccount(s.wallet),
      );
      if (steps && steps.length > 0) {
        // Stored oldest-first; join Matrica identity, then collapse consecutive
        // steps owned by the same Matrica user. provenance.ts already drops
        // consecutive wallet dups, but a single user can move a chimp between
        // their own wallets — those should read as one owner, not several.
        const enriched = steps.map((step) => {
          const entry = matricaByWallet[step.wallet];
          return {
            wallet: step.wallet,
            username: entry?.username ?? null,
            pfp: entry?.pfp ?? null,
            acquiredAt: step.acquiredAt ?? null,
            userId: entry?.userId ?? null,
          };
        });

        const identityKey = (s: (typeof enriched)[number]) =>
          s.userId ?? s.username ?? s.wallet;

        const collapsed: typeof enriched = [];
        for (const step of enriched) {
          const prev = collapsed[collapsed.length - 1];
          if (prev && identityKey(prev) === identityKey(step)) {
            // Keep the earliest acquisition (prev) but adopt a resolved
            // identity/pfp if the first wallet in the run lacked one.
            if (!prev.username && step.username) {
              prev.username = step.username;
              prev.pfp = step.pfp;
            }
            continue;
          }
          collapsed.push({ ...step });
        }

        // Expose newest-first for display.
        const lastIdx = collapsed.length - 1;
        nft.provenance = collapsed
          .map((step, idx) => ({
            wallet: step.wallet,
            username: step.username,
            pfp: step.pfp,
            acquiredAt: step.acquiredAt,
            current: idx === lastIdx,
          }))
          .reverse();
        nftsWithProvenance++;
      }
    }
  }

  console.log(
    `[enrichment] applied from KV: ${nftsWithName} usernames, ${nftsWithTwitter} twitters, ${nftsWithListing} listings, ${nftsWithProvenance} provenance`,
  );
}

/**
 * Resolve Matrica identities by scraping each chimp's matrica.io page, then
 * overlay the result on the stored table. Pages that fail to load contribute
 * nothing, so a blocked or flaky run leaves existing identities untouched.
 * Returns the merged table (stored + fresh) so callers can report coverage.
 */
async function resolveMatricaFromPages(
  mints: string[],
  currentHolders: Set<string>,
): Promise<Record<string, MatricaEntry>> {
  const existing = await getAllMatricaByWallet();
  const scrape = await scrapeMatricaOwners(mints, { concurrency: 4 });

  if (scrape.failed > 0) {
    console.warn(
      `[enrichment] matrica: ${scrape.failed}/${mints.length} page fetches failed (first: ${scrape.firstError})`,
    );
  }
  if (scrape.resolved === 0) {
    console.warn(
      "[enrichment] matrica: no owners resolved this run; keeping stored identities",
    );
    return existing;
  }

  await setMatricaByWallet(scrape.entries);
  const merged = mergeMatricaEntries(existing, scrape.entries);

  const holdersResolved = [...currentHolders].filter(
    (w) => merged[w]?.username,
  ).length;
  console.log(
    `[enrichment] matrica: ${scrape.resolved} pages with owner, ${scrape.noOwner} without, ${scrape.notFound} unknown mints; ${holdersResolved}/${currentHolders.size} current holders have a username → KV`,
  );
  return merged;
}

/**
 * Fetch on-chain provenance for every chimp, store it, then refresh Matrica
 * identities from each chimp's matrica.io page. Mints whose history could not
 * be read keep their stored chain, and past owners keep whatever identity was
 * stored for them previously. Returns the stored maps so callers can compute
 * counts. Shared by the full enrichment job and the provenance-only refresh.
 */
async function refreshProvenanceAndOwners(nfts: ChimpionMetadata[]): Promise<{
  provenanceByMint: Record<string, ProvenanceStep[]>;
  matricaEntries: Record<string, MatricaEntry>;
}> {
  // Reconstruct ownership history from on-chain transfers before resolving
  // Matrica, so every past owner (not just current holders) gets a username.
  const mints = nfts.map((n) => n.mint).filter((m): m is string => !!m);
  const [existingProvenance, batch] = await Promise.all([
    getAllProvenanceByMint(),
    fetchProvenanceBatch(mints),
  ]);
  if (batch.failed.length > 0) {
    console.warn(
      `[enrichment] provenance: ${batch.failed.length}/${mints.length} lookups failed; keeping their stored chains`,
    );
  }
  const provenanceByMint = mergeProvenance(existingProvenance, batch.chains);
  await setProvenanceByMint(provenanceByMint);
  const provenanceCount = Object.values(provenanceByMint).filter(
    (steps) => steps.length > 0,
  ).length;
  console.log(
    `[enrichment] provenance: ${Object.keys(batch.chains).length} fetched, ${provenanceCount}/${mints.length} chains stored → KV`,
  );

  const currentHolders = new Set<string>();
  for (const n of nfts) {
    if (n.holder && n.holder !== "Unknown") currentHolders.add(n.holder);
  }

  const matricaEntries = await resolveMatricaFromPages(mints, currentHolders);

  return { provenanceByMint, matricaEntries };
}

/**
 * Provenance-focused refresh: ownership history + Matrica identities only
 * (skips marketplace listings). Used by the manual /api/provenance trigger.
 */
export async function runProvenanceEnrichment(): Promise<{
  matricaCount: number;
  provenanceCount: number;
}> {
  const t0 = Date.now();
  console.log("[enrichment] runProvenanceEnrichment: starting");

  const nfts = await cachedAssemble();
  if (nfts.length === 0) {
    console.warn("[enrichment] no NFTs in cache, abort");
    return { matricaCount: 0, provenanceCount: 0 };
  }

  const { provenanceByMint, matricaEntries } =
    await refreshProvenanceAndOwners(nfts);

  console.log(
    `[enrichment] runProvenanceEnrichment done in ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );

  return {
    matricaCount: Object.values(matricaEntries).filter((e) => e.username).length,
    provenanceCount: Object.values(provenanceByMint).filter((s) => s.length > 0)
      .length,
  };
}

export async function runFullEnrichment(): Promise<{
  matricaCount: number;
  listingsCount: number;
  provenanceCount: number;
}> {
  const t0 = Date.now();
  console.log("[enrichment] runFullEnrichment: starting");

  const nfts = await cachedAssemble();
  if (nfts.length === 0) {
    console.warn("[enrichment] no NFTs in cache, abort");
    return { matricaCount: 0, listingsCount: 0, provenanceCount: 0 };
  }

  const { provenanceByMint, matricaEntries } =
    await refreshProvenanceAndOwners(nfts);
  const provenanceCount = Object.values(provenanceByMint).filter(
    (steps) => steps.length > 0,
  ).length;
  const matricaCount = Object.values(matricaEntries).filter(
    (e) => e.username !== null,
  ).length;

  const [existingListings, meListings] = await Promise.all([
    getAllListingsByMint(),
    fetchActiveListings(),
  ]);
  if (!meListings) {
    console.warn(
      "[enrichment] listings: Magic Eden fetch failed; keeping stored Magic Eden listings",
    );
  }

  const tensorCandidates = nfts
    .filter((n) => n.mint && !meListings?.has(n.mint))
    .map((n) => n.mint!);
  const tensor = await fetchTensorListingsBatch(tensorCandidates);
  if (!tensor) {
    console.warn(
      "[enrichment] listings: Tensor unavailable; keeping stored Tensor listings",
    );
  } else if (tensor.failed.length > 0) {
    console.warn(
      `[enrichment] listings: ${tensor.failed.length} Tensor lookups failed; keeping their stored listings`,
    );
  }

  const listings = mergeListings(existingListings, {
    magicEden: meListings,
    tensor,
  });
  await setListingsByMint(listings);
  const listingsCount = Object.keys(listings).length;
  console.log(
    `[enrichment] listings: ${listingsCount} → KV`,
  );

  console.log(
    `[enrichment] runFullEnrichment done in ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );

  return { matricaCount, listingsCount, provenanceCount };
}

