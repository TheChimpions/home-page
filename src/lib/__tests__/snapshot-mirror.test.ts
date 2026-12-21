import { describe, expect, it } from "vitest";
import {
  formatSnapshotAge,
  formatSnapshotSize,
  parseSnapshotStatus,
} from "../snapshot-mirror";

const NAME =
  "snapshot-484198446-3iQZKt6MHT2EkF8EVxLrXMWuec9h1mfPpu1bJgQ5MKYB.tar.zst";
const SHA256 =
  "95a48a20cd9d8e9aad3c81fc496e039d99330c005d25c1ae9f43c1921f39db73";

/** A cluster entry as the mirror's /status.json gives it. */
function entry(overrides: Record<string, unknown> = {}) {
  return {
    cluster: "mainnet-beta",
    state: "fresh",
    full: {
      name: NAME,
      slot: 484198446,
      hash: "3iQZKt6MHT2EkF8EVxLrXMWuec9h1mfPpu1bJgQ5MKYB",
      size: 126765029079,
      sha256: SHA256,
    },
    uploaded_at: 1797857804,
    age_seconds: 37553,
    ...overrides,
  };
}

function body(...clusters: unknown[]) {
  return { max_age_hours: 16, clusters };
}

describe("parseSnapshotStatus", () => {
  it("reads the mainnet-beta entry of a real response", () => {
    expect(parseSnapshotStatus(body(entry()))).toEqual({
      state: "fresh",
      snapshot: {
        name: NAME,
        slot: 484198446,
        hash: "3iQZKt6MHT2EkF8EVxLrXMWuec9h1mfPpu1bJgQ5MKYB",
        size: 126765029079,
        sha256: SHA256,
      },
      ageSeconds: 37553,
    });
  });

  it("picks the asked cluster out of several", () => {
    const testnet = entry({ cluster: "testnet", state: "stale" });
    expect(parseSnapshotStatus(body(testnet, entry())).state).toBe("fresh");
    expect(parseSnapshotStatus(body(testnet, entry()), "testnet").state).toBe(
      "stale",
    );
  });

  it("reports a cluster with no snapshot without one", () => {
    const none = { cluster: "mainnet-beta", state: "none" };
    expect(parseSnapshotStatus(body(none))).toEqual({
      state: "none",
      snapshot: null,
      ageSeconds: null,
    });
  });

  // The mirror leaves size and sha256 out, and gives a null age, when its
  // pointer has no valid value for them: that is a snapshot, not an error.
  it("accepts a snapshot whose size, sha256 and age are unknown", () => {
    const full = { name: NAME, slot: 484198446, hash: "3iQZ" };
    const parsed = parseSnapshotStatus(
      body(entry({ state: "stale", full, age_seconds: null })),
    );
    expect(parsed.snapshot).toMatchObject({ size: null, sha256: null });
    expect(parsed.ageSeconds).toBeNull();
  });

  it("refuses a body that does not list the cluster", () => {
    expect(() => parseSnapshotStatus(body())).toThrow("not listed");
    expect(() => parseSnapshotStatus({})).toThrow("no cluster list");
    expect(() => parseSnapshotStatus("<html>")).toThrow("no cluster list");
    expect(() => parseSnapshotStatus(null)).toThrow("no cluster list");
  });

  it("refuses a state it does not know", () => {
    expect(() => parseSnapshotStatus(body(entry({ state: "ok" })))).toThrow(
      "unknown state",
    );
  });

  it("refuses a snapshot that is not shaped like one", () => {
    const withFull = (full: unknown) => body(entry({ full }));
    const good = entry().full;

    for (const full of [
      undefined,
      { ...good, name: "<script>alert(1)</script>" },
      { ...good, name: "../../etc/passwd" },
      { ...good, slot: "484198446" },
      { ...good, slot: -1 },
      { ...good, size: Number.NaN },
      { ...good, sha256: "not-a-digest" },
    ]) {
      expect(() => parseSnapshotStatus(withFull(full))).toThrow("malformed");
    }

    expect(() =>
      parseSnapshotStatus(body(entry({ age_seconds: "soon" }))),
    ).toThrow("malformed");
  });
});

describe("formatSnapshotSize", () => {
  it("shows gigabytes to one decimal, in decimal units", () => {
    expect(formatSnapshotSize(126765029079)).toBe("126.8 GB");
    expect(formatSnapshotSize(1e9)).toBe("1.0 GB");
  });

  it("falls back to smaller units", () => {
    expect(formatSnapshotSize(52_400_000)).toBe("52.4 MB");
    expect(formatSnapshotSize(512)).toBe("512 bytes");
  });
});

describe("formatSnapshotAge", () => {
  it("covers a minute to days", () => {
    expect(formatSnapshotAge(0)).toBe("just now");
    expect(formatSnapshotAge(59)).toBe("just now");
    expect(formatSnapshotAge(60)).toBe("1m ago");
    expect(formatSnapshotAge(3599)).toBe("59m ago");
    expect(formatSnapshotAge(37553)).toBe("10h 25m ago");
    expect(formatSnapshotAge(47 * 3600 + 59 * 60)).toBe("47h 59m ago");
    expect(formatSnapshotAge(48 * 3600)).toBe("2d ago");
  });
});
