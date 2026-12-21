/** The Chimpions snapshot mirror (chimp-snap): a Cloudflare Worker in front of R2. */
export const SNAPSHOT_MIRROR_ORIGIN = "https://snapshots.chimpions.art";
export const SNAPSHOT_CLUSTER = "mainnet-beta";
/** `/mainnet` is the mirror's alias for `/mainnet-beta`; arise uses it too. */
export const SNAPSHOT_MIRROR_URL = `${SNAPSHOT_MIRROR_ORIGIN}/mainnet`;
export const SNAPSHOT_STATUS_URL = `${SNAPSHOT_MIRROR_ORIGIN}/status.json`;

export type SnapshotState = "fresh" | "stale" | "none";

export interface SnapshotStatus {
  state: SnapshotState;
  /** Null when the mirror holds no snapshot for the cluster. */
  snapshot: {
    name: string;
    slot: number;
    hash: string;
    /** Null when the mirror has no size on record for it. */
    size: number | null;
    sha256: string | null;
  } | null;
  /** Seconds since the upload, as the mirror reported it; null when unknown. */
  ageSeconds: number | null;
}

const STATES: readonly string[] = ["fresh", "stale", "none"];
const SNAPSHOT_NAME = /^snapshot-\d+-[1-9A-HJ-NP-Za-km-z]+\.tar\.(zst|bz2)$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

/**
 * Picks one cluster out of the mirror's `/status.json` and checks its shape.
 * The body comes from another origin and is rendered on the page, so anything
 * that is not exactly what the mirror documents is refused, not passed through.
 */
export function parseSnapshotStatus(
  body: unknown,
  cluster: string = SNAPSHOT_CLUSTER,
): SnapshotStatus {
  if (!isRecord(body) || !Array.isArray(body.clusters)) {
    throw new Error("Snapshot status: no cluster list");
  }

  const entry = body.clusters.find(
    (candidate) => isRecord(candidate) && candidate.cluster === cluster,
  );
  if (!isRecord(entry)) {
    throw new Error(`Snapshot status: ${cluster} is not listed`);
  }

  const { state, full, age_seconds: ageSeconds } = entry;
  if (typeof state !== "string" || !STATES.includes(state)) {
    throw new Error("Snapshot status: unknown state");
  }

  if (state === "none") {
    return { state, snapshot: null, ageSeconds: null };
  }

  if (
    !isRecord(full) ||
    typeof full.name !== "string" ||
    !SNAPSHOT_NAME.test(full.name) ||
    !isCount(full.slot) ||
    typeof full.hash !== "string" ||
    !(full.size === undefined || isCount(full.size)) ||
    !(full.sha256 === undefined || isSha256(full.sha256)) ||
    !(ageSeconds === null || isCount(ageSeconds))
  ) {
    throw new Error("Snapshot status: malformed snapshot");
  }

  return {
    state: state as SnapshotState,
    snapshot: {
      name: full.name,
      slot: full.slot,
      hash: full.hash,
      size: full.size ?? null,
      sha256: full.sha256 ?? null,
    },
    ageSeconds,
  };
}

export async function fetchSnapshotStatus(): Promise<SnapshotStatus> {
  const response = await fetch(SNAPSHOT_STATUS_URL);
  if (!response.ok) {
    throw new Error(`Snapshot status: HTTP ${response.status}`);
  }
  return parseSnapshotStatus(await response.json());
}

/** 126765029079 -> "126.8 GB". Decimal units, as the mirror's own page shows. */
export function formatSnapshotSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${bytes} bytes`;
}

/** 37553 -> "10h 25m ago". */
export function formatSnapshotAge(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ${minutes % 60}m ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
