// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { takeAccountMailSlot, takeChatSlot, takeDeploymentMailSlot, takeInvitationSlot, takeStockAlertSlot, type Slot } from "./rate-limit.js";

function release(slot: Slot): void {
  if ("refusal" in slot) throw new Error(slot.refusal);
  slot.release();
}

describe("takeChatSlot", () => {
  it("still counts an answer that has been running for longer than the window", () => {
    const first = takeChatSlot("slow", "org", 0);
    const second = takeChatSlot("slow", "org", 0);

    // Past the window, where idle entries are dropped.
    expect(takeChatSlot("slow", "org", 120_000)).toHaveProperty("refusal");

    release(first);
    release(second);
    release(takeChatSlot("slow", "org", 120_000));
  });
});

describe("takeInvitationSlot", () => {
  const HOUR = 3_600_000;

  it("allows a member thirty an hour, whichever organisation they invite to", () => {
    for (let i = 0; i < 30; i++) release(takeInvitationSlot("inviter", `org-${i}`, 0));

    expect(takeInvitationSlot("inviter", "another-org", HOUR - 1)).toHaveProperty("refusal");
    release(takeInvitationSlot("inviter", "another-org", HOUR));
  });

  it("caps an organisation at a hundred a day, however many administrators send", () => {
    const start = 10 * HOUR;
    for (let i = 0; i < 100; i++) release(takeInvitationSlot(`admin-${i % 5}`, "big-org", start));

    // Still counted after the hourly window and the sweep of idle entries.
    expect(takeInvitationSlot("newcomer", "big-org", start + 2 * HOUR)).toHaveProperty("refusal");
    release(takeInvitationSlot("newcomer", "big-org", start + 24 * HOUR));
  });
});

describe("takeStockAlertSlot", () => {
  it("caps an organisation's channel at two hundred messages a day", () => {
    const HOUR = 3_600_000;
    const start = 100 * HOUR;
    for (let i = 0; i < 200; i++) release(takeStockAlertSlot("noisy", `member-${i % 2}`, "SMS", start + Math.floor(i / 60) * HOUR));

    expect(takeStockAlertSlot("noisy", "newcomer", "SMS", start + 5 * HOUR)).toHaveProperty("refusal");
    release(takeStockAlertSlot("noisy", "newcomer", "email", start + 5 * HOUR));
    release(takeStockAlertSlot("noisy", "newcomer", "SMS", start + 24 * HOUR));
  });
});

describe("takeDeploymentMailSlot", () => {
  const DAY = 24 * 3_600_000;
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  let days = 1000;
  const established = (id: string) => ({ id, registeredAt: new Date(0) });
  /** Sends for one owner after another until the whole server is refused. */
  function taken(now: number): number {
    let sent = 0;
    for (let owner = 0; owner < 20; owner++) {
      while (sent < 5000 && "release" in takeDeploymentMailSlot(established(`owner-${owner}`), false, now)) sent++;
    }
    return sent;
  }

  it.each([
    [undefined, undefined, 100],
    ["1000", undefined, 200],
    ["1000", "40", 40],
    ["1000", "lots", 200],
    ["30", "100", 30],
  ])("with a total of %s and an owner share of %s gives one owner %i a day", (total, share, allowed) => {
    const start = (days += 10) * DAY;
    vi.stubEnv("ORGANIZATION_MAIL_DAILY_LIMIT", total);
    vi.stubEnv("ORGANIZATION_MAIL_OWNER_DAILY_LIMIT", share);

    let sent = 0;
    while (sent < 5000 && "release" in takeDeploymentMailSlot(established("one"), false, start)) sent++;

    expect(sent).toBe(allowed);
    release(takeDeploymentMailSlot(established("one"), false, start + DAY));
  });

  it.each([
    [undefined, 500],
    ["3", 3],
    ["0", 0],
    ["lots", 500],
    ["-1", 500],
  ])("with ORGANIZATION_MAIL_DAILY_LIMIT=%s allows %i messages a day in total", (value, allowed) => {
    // The count is shared by the whole process, so each case starts on a later day.
    const start = (days += 10) * DAY;
    vi.stubEnv("ORGANIZATION_MAIL_DAILY_LIMIT", value);

    expect(taken(start)).toBe(allowed);
    expect(taken(start + DAY - 1)).toBe(0);
    expect(taken(start + DAY)).toBe(allowed);
  });

  it("gives all owners in their first week one owner's share together, and leaves the rest to the others", () => {
    const start = (days += 10) * DAY;
    const newcomer = (i: number, registeredAt = start) => ({ id: `new-${i}`, registeredAt: new Date(registeredAt) });
    let sent = 0;
    for (let i = 0; i < 10; i++) {
      while (sent < 5000 && "release" in takeDeploymentMailSlot(newcomer(i), false, start)) sent++;
    }

    expect(sent).toBe(100);
    expect(takeDeploymentMailSlot({ id: "ownerless", registeredAt: null }, false, start)).toHaveProperty("refusal");
    expect(takeDeploymentMailSlot(newcomer(11, start - 7 * DAY + 1), false, start)).toHaveProperty("refusal");
    release(takeDeploymentMailSlot(newcomer(12, start - 7 * DAY), false, start));
    release(takeDeploymentMailSlot(established("tenant"), false, start));
  });

  it("does not hold a new owner below a share the operator raised", () => {
    const start = (days += 10) * DAY;
    vi.stubEnv("ORGANIZATION_MAIL_DAILY_LIMIT", "30");
    vi.stubEnv("ORGANIZATION_MAIL_OWNER_DAILY_LIMIT", "30");
    for (let i = 0; i < 30; i++) release(takeDeploymentMailSlot({ id: "team", registeredAt: new Date(start) }, false, start));
  });
});

describe("takeAccountMailSlot", () => {
  const HOUR = 3_600_000;

  it("allows one caller five messages of each kind an hour to an address, however it is spelled", () => {
    for (let i = 0; i < 5; i++) release(takeAccountMailSlot("reset", "Owner@Example.test", "192.0.2.1", 0));

    expect(takeAccountMailSlot("reset", " owner@example.test", "192.0.2.1", HOUR - 1)).toHaveProperty("refusal");
    // Another kind, address and caller have their own count.
    release(takeAccountMailSlot("magic-link", "owner@example.test", "192.0.2.1", HOUR - 1));
    release(takeAccountMailSlot("reset", "else@example.test", "192.0.2.1", HOUR - 1));
    release(takeAccountMailSlot("reset", "owner@example.test", "192.0.2.2", HOUR - 1));
    release(takeAccountMailSlot("reset", "owner@example.test", "192.0.2.1", HOUR));
  });

  it("counts the addresses of one IPv6 /64 as one caller", () => {
    for (let i = 0; i < 5; i++) release(takeAccountMailSlot("reset", "six@example.test", `2001:db8::${i}`, 0));

    expect(takeAccountMailSlot("reset", "six@example.test", "2001:DB8::ffff", 0)).toHaveProperty("refusal");
    release(takeAccountMailSlot("reset", "six@example.test", "2001:db8:0:1::1", 0));
  });

  it("caps what a mailbox receives at fifteen an hour from all callers, not counting refusals", () => {
    const take = (caller: number) => takeAccountMailSlot("reset", "many@example.test", `192.0.2.${caller}`, 0);
    for (let caller = 1; caller <= 3; caller++) {
      for (let i = 0; i < 5; i++) release(take(caller));
      expect(take(caller)).toHaveProperty("refusal");
    }

    expect(take(4)).toHaveProperty("refusal");
  });

  it("caps one caller at sixty messages an hour and two hundred a day, whatever the addresses", () => {
    const start = 1000 * HOUR;
    const kinds = ["reset", "verification", "magic-link"] as const;
    let sent = 0;
    const take = (now: number, caller = "203.0.113.1") =>
      takeAccountMailSlot(kinds[sent % 3]!, `person-${sent++}@example.test`, caller, now);

    for (const [hour, allowed] of [[0, 60], [1, 60], [2, 60], [3, 20]] as const) {
      for (let i = 0; i < allowed; i++) release(take(start + hour * HOUR));
      expect(take(start + hour * HOUR)).toHaveProperty("refusal");
    }

    expect(take(start + 24 * HOUR - 1)).toHaveProperty("refusal");
    release(take(start + 3 * HOUR, "203.0.113.2"));
    release(take(start + 24 * HOUR));
  });
});
