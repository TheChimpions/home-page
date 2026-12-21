/** The fields of a `getVoteAccounts` entry that uptime is worked out from. */
export interface CreditedVoteAccount {
  activatedStake: number;
  /** [epoch, credits, previousCredits] for the last few epochs. */
  epochCredits?: [number, number, number][];
}

/** Completed epochs of vote credits to measure uptime over. */
export const UPTIME_EPOCHS = 4;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Credits earned in each epoch per lamport of stake, by epoch. */
function creditRates(account: CreditedVoteAccount): Map<number, number> {
  const rates = new Map<number, number>();
  if (!(account.activatedStake > 0)) return rates;
  for (const [epoch, credits, previous] of account.epochCredits ?? []) {
    rates.set(epoch, (credits - previous) / account.activatedStake);
  }
  return rates;
}

/**
 * How much of what a healthy validator earns this one earned, as a percent.
 *
 * Under Alpenglow vote credits are proportional to stake, so the validator
 * with the most credits is only the one with the most stake: comparing against
 * it read 0.7% for a validator that had not missed a vote. Credits are compared
 * per unit of stake instead, against the cluster's median validator, and summed
 * over the last completed epochs. The epoch in progress is left out: part of
 * what is earned comes in a lump per leader slot, and early in an epoch it
 * depends on whether those slots have come round yet.
 *
 * Stake is the stake today, the only one `getVoteAccounts` gives. A validator
 * whose stake changed since those epochs reads off by about that change until
 * they age out, and the lumps move a single epoch by several percent either
 * way, so this is an estimate. It is capped at 100.
 */
export function computeUptime(
  validator: CreditedVoteAccount,
  cluster: CreditedVoteAccount[],
): number | null {
  const clusterRates = new Map<number, number[]>();
  for (const account of cluster) {
    for (const [epoch, rate] of creditRates(account)) {
      const rates = clusterRates.get(epoch);
      if (rates) rates.push(rate);
      else clusterRates.set(epoch, [rate]);
    }
  }
  if (clusterRates.size === 0) return null;

  const currentEpoch = Math.max(...clusterRates.keys());
  const own = creditRates(validator);
  const epochs = [...own.keys()]
    .filter((epoch) => epoch < currentEpoch)
    .sort((a, b) => a - b)
    .slice(-UPTIME_EPOCHS);

  let earned = 0;
  let expected = 0;
  for (const epoch of epochs) {
    earned += own.get(epoch) ?? 0;
    expected += median(clusterRates.get(epoch) ?? []);
  }
  if (expected <= 0) return null;
  return Math.min(100, (earned / expected) * 100);
}
