import { describe, expect, it } from "vitest";
import { computeUptime, type CreditedVoteAccount } from "../validator-uptime";

const CURRENT_EPOCH = 1121;

/**
 * A vote account that earned `ratePerEpoch` credits per lamport of stake in
 * each of epochs 1117-1120 (one rate, or one per epoch), and a quarter of an
 * epoch's worth so far in 1121. Credits scale with stake, as they do on
 * mainnet under Alpenglow.
 */
function account(
  stake: number,
  ratePerEpoch: number | number[] = 0.000148,
): CreditedVoteAccount {
  const rates = Array.isArray(ratePerEpoch)
    ? ratePerEpoch
    : [ratePerEpoch, ratePerEpoch, ratePerEpoch, ratePerEpoch];
  const epochCredits: [number, number, number][] = [];
  let credits = 1_000_000;
  rates.forEach((rate, index) => {
    const earned = Math.round(rate * stake);
    epochCredits.push([CURRENT_EPOCH - rates.length + index, credits + earned, credits]);
    credits += earned;
  });
  const partial = Math.round(rates[rates.length - 1] * stake * 0.25);
  epochCredits.push([CURRENT_EPOCH, credits + partial, credits]);
  return { activatedStake: stake, epochCredits };
}

const SOL = 1_000_000_000;
const cluster = [
  account(16_700_000 * SOL),
  account(11_000_000 * SOL),
  account(900_000 * SOL),
  account(60_000 * SOL),
  account(5_000 * SOL),
];

describe("computeUptime", () => {
  // The failure this replaced: credits were compared with the best validator's,
  // which under stake-weighted credits is the largest one, and a 112k SOL
  // validator that had missed nothing read 0.66%.
  it("reads 100 for a small validator earning the cluster's rate", () => {
    const validator = account(112_202 * SOL);
    expect(computeUptime(validator, [...cluster, validator])).toBeCloseTo(100, 3);
  });

  it("reads the shortfall of a validator that earned less per stake", () => {
    const validator = account(112_202 * SOL, 0.000148 * 0.9);
    expect(computeUptime(validator, [...cluster, validator])).toBeCloseTo(90, 3);
  });

  it("sums over the completed epochs, so one bad epoch is a quarter of it", () => {
    const rate = 0.000148;
    const validator = account(112_202 * SOL, [rate, rate, rate * 0.6, rate]);
    expect(computeUptime(validator, [...cluster, validator])).toBeCloseTo(90, 3);
  });

  it("is capped at 100 for a validator earning above the median", () => {
    const validator = account(112_202 * SOL, 0.000148 * 1.08);
    expect(computeUptime(validator, [...cluster, validator])).toBe(100);
  });

  it("leaves the epoch in progress out", () => {
    const validator = account(112_202 * SOL);
    // Nothing earned yet this epoch: its leader slots have not come round.
    const last = validator.epochCredits![validator.epochCredits!.length - 1];
    last[1] = last[2];
    expect(computeUptime(validator, [...cluster, validator])).toBeCloseTo(100, 3);
  });

  it("is not moved by one validator with an outsized rate", () => {
    const validator = account(112_202 * SOL);
    const outlier = account(1_000 * SOL, 0.001);
    expect(
      computeUptime(validator, [...cluster, validator, outlier]),
    ).toBeCloseTo(100, 3);
  });

  it("uses only the last four completed epochs", () => {
    const rate = 0.000148;
    const validator = account(112_202 * SOL, [0, rate, rate, rate, rate]);
    const peers = cluster.map((peer) =>
      account(peer.activatedStake, [rate, rate, rate, rate, rate]),
    );
    expect(computeUptime(validator, [...peers, validator])).toBeCloseTo(100, 3);
  });

  it("has no answer without completed epochs, credits or stake", () => {
    const validator = account(112_202 * SOL);
    expect(computeUptime({ activatedStake: 112_202 * SOL }, cluster)).toBeNull();
    expect(computeUptime(validator, [])).toBeNull();
    expect(
      computeUptime({ ...validator, activatedStake: 0 }, cluster),
    ).toBeNull();

    const onlyCurrent: CreditedVoteAccount = {
      activatedStake: SOL,
      epochCredits: [[CURRENT_EPOCH, 200, 100]],
    };
    expect(computeUptime(onlyCurrent, [onlyCurrent])).toBeNull();
  });
});
