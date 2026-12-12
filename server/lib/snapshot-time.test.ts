import { describe, expect, it } from "vitest";
import { resolveSnapshotTimeZone, snapshotTimestamp } from "./snapshot-time.js";

describe("resolveSnapshotTimeZone", () => {
  it("keeps a valid IANA zone", () => {
    expect(resolveSnapshotTimeZone("America/Chicago")).toBe("America/Chicago");
  });

  it("falls back to UTC for a missing or unusable zone", () => {
    expect(resolveSnapshotTimeZone()).toBe("UTC");
    expect(resolveSnapshotTimeZone("")).toBe("UTC");
    expect(resolveSnapshotTimeZone("Not/AZone")).toBe("UTC");
  });
});

describe("snapshotTimestamp", () => {
  // The exact case the log date filter had: a movement at 18:30 local on 11
  // December is stored as 00:30Z on the 12th, so a UTC snapshot files it under
  // the wrong day for the person asking.
  const movement = new Date("2026-12-12T00:30:00.000Z");

  it("writes the viewer's local day and time", () => {
    expect(snapshotTimestamp("America/Chicago")(movement)).toBe("2026-12-11 18:30");
  });

  it("writes UTC when that is the resolved zone", () => {
    expect(snapshotTimestamp("UTC")(movement)).toBe("2026-12-12 00:30");
  });
});
