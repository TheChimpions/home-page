"use client";

import { useQuery } from "@tanstack/react-query";
import {
  SNAPSHOT_MIRROR_ORIGIN,
  fetchSnapshotStatus,
  formatSnapshotAge,
  formatSnapshotSize,
  type SnapshotState,
} from "@/lib/snapshot-mirror";

const stateLabel: Record<SnapshotState, string> = {
  fresh: "Fresh",
  stale: "Stale",
  none: "No snapshot",
};

const stateDot: Record<SnapshotState, string> = {
  fresh: "bg-aqua-marine-500",
  stale: "bg-gold-500",
  none: "bg-gray-modern-500",
};

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 bg-gray-modern-900 px-4 py-3">
      <dt className="text-gray-modern-500 font-sans text-base leading-4 uppercase">
        {label}
      </dt>
      <dd className="text-white font-sans text-xl leading-6 tabular-nums">
        {children}
      </dd>
    </div>
  );
}

/** The mirror's current mainnet snapshot, read from its public status.json. */
export default function SnapshotStatus() {
  const { data, isPending, isError } = useQuery({
    queryKey: ["snapshot-mirror-status"],
    queryFn: fetchSnapshotStatus,
    refetchInterval: 60_000,
  });

  if (isError) {
    return (
      <p className="rounded-sm border border-gray-modern-800 bg-gray-modern-900 px-4 py-3 text-gray-modern-400 font-sans text-lg leading-5">
        Could not read the mirror&apos;s status from here. See it at{" "}
        <a
          href={SNAPSHOT_MIRROR_ORIGIN}
          target="_blank"
          rel="noopener noreferrer"
          className="text-gray-modern-50 underline underline-offset-2 decoration-gray-modern-400 transition-colors hover:text-gold-500 hover:decoration-gold-500"
        >
          snapshots.chimpions.art
        </a>
        .
      </p>
    );
  }

  const snapshot = data?.snapshot ?? null;
  const blank = isPending ? "…" : "—";

  return (
    <dl
      aria-live="polite"
      aria-busy={isPending}
      className="grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-gray-modern-800 bg-gray-modern-800 sm:grid-cols-4"
    >
      <Cell label="Mainnet">
        {data ? (
          <span className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`size-2.5 shrink-0 [image-rendering:pixelated] ${stateDot[data.state]}`}
            />
            {stateLabel[data.state]}
          </span>
        ) : (
          blank
        )}
      </Cell>
      <Cell label="Slot">
        {snapshot ? snapshot.slot.toLocaleString("en-US") : blank}
      </Cell>
      <Cell label="Size">
        {snapshot?.size ? formatSnapshotSize(snapshot.size) : blank}
      </Cell>
      <Cell label="Uploaded">
        {data && data.ageSeconds !== null
          ? formatSnapshotAge(data.ageSeconds)
          : blank}
      </Cell>
    </dl>
  );
}
