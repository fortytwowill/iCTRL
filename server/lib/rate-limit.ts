/**
 * How often one member, and one organisation, may do something that costs money or
 * sends mail.
 */
import { normalizeIP } from "@better-auth/core/utils/ip";

interface Limit {
  windowMs: number;
  perWindow: number;
  /** How many may run at the same time; unlimited when absent. */
  atOnce?: number;
}

interface Taker {
  key: string;
  limit: Limit;
  /** Opens the refusal message: "You have", "Your organization has". */
  who: string;
}

// ponytail: counted in this process's memory, so a restart resets the counts and several
// API processes would each allow the full limit. Move to the database if either matters.
const usage = new Map<string, { windowMs: number; started: number[]; running: number }>();

const SWEEP_MS = 60_000;
let nextSweep = 0;

/** Drops whoever has nothing running or recent, so the map does not keep every past caller. */
function sweep(now: number): void {
  if (now < nextSweep) return;
  nextSweep = now + SWEEP_MS;
  for (const [key, { windowMs, started, running }] of usage) {
    if (running === 0 && started.every((at) => now - at >= windowMs)) usage.delete(key);
  }
}

export interface Refusal {
  refusal: string;
  retryAfter: number;
}
export type Slot = { release: () => void } | Refusal;

const wait = (seconds: number) =>
  seconds < 120 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`;

/**
 * Takes one slot from every taker, or from none and says why. A refusal is not counted.
 * The caller calls `release` once when the work is finished.
 */
function takeSlot(takers: Taker[], what: string, now: number): Slot {
  sweep(now);
  const entries = takers.map((taker) => {
    const entry = usage.get(taker.key) ?? { windowMs: taker.limit.windowMs, started: [], running: 0 };
    entry.started = entry.started.filter((at) => now - at < entry.windowMs);
    usage.set(taker.key, entry);
    return { ...taker, entry };
  });

  for (const { entry, limit, who } of entries) {
    if (limit.atOnce !== undefined && entry.running >= limit.atOnce) {
      return { refusal: `${who} too many ${what} in progress. Wait for one to finish.`, retryAfter: 5 };
    }
    if (entry.started.length >= limit.perWindow) {
      const retryAfter = Math.ceil(((entry.started[0] ?? now) + limit.windowMs - now) / 1000);
      return { refusal: `${who} too many recent ${what}. Try again in ${wait(retryAfter)}.`, retryAfter };
    }
  }

  for (const { entry } of entries) {
    entry.started.push(now);
    entry.running++;
  }
  return {
    release: () => {
      for (const { entry } of entries) entry.running--;
    },
  };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Every answer costs a snapshot of the inventory and a paid call on the organisation's key. */
export function takeChatSlot(userId: string, organizationId: string, now = Date.now()): Slot {
  return takeSlot(
    [
      { key: `chat:user:${userId}`, limit: { windowMs: MINUTE, perWindow: 10, atOnce: 2 }, who: "You have" },
      {
        key: `chat:organization:${organizationId}`,
        limit: { windowMs: MINUTE, perWindow: 60, atOnce: 6 },
        who: "Your organization has",
      },
    ],
    "questions",
    now,
  );
}

/** For limits with nothing to cap in progress: the slot is free again at once. */
function countSlot(takers: Taker[], what: string, now: number): Slot {
  const slot = takeSlot(takers, what, now);
  if ("release" in slot) slot.release();
  return slot;
}

/**
 * Every invitation mails an address the caller chose. Counted per send, so cancelling
 * and inviting again does not reset it, and per member across organisations, because
 * anyone can create more of those.
 */
export function takeInvitationSlot(userId: string, organizationId: string, now = Date.now()): Slot {
  return countSlot(
    [
      { key: `invite:user:${userId}`, limit: { windowMs: HOUR, perWindow: 30 }, who: "You have sent" },
      {
        key: `invite:organization:${organizationId}`,
        limit: { windowMs: 24 * HOUR, perWindow: 100 },
        who: "Your organization has sent",
      },
    ],
    "invitations",
    now,
  );
}

/** Any signed-in account may create an organisation, and each one is rows that stay. */
export function takeOrganizationSlot(userId: string, now = Date.now()): Slot {
  return countSlot(
    [{ key: `organization:user:${userId}`, limit: { windowMs: 24 * HOUR, perWindow: 10 }, who: "You have made" }],
    "organization requests",
    now,
  );
}

/**
 * Alerts follow any member's stock writes, and each message costs the organisation
 * money. Counted per message, each channel apart, so one cannot silence the other.
 * One member gets three quarters, so that nobody can silence the alerts of everybody else.
 */
export function takeStockAlertSlot(
  organizationId: string,
  userId: string,
  channel: "email" | "SMS",
  now = Date.now(),
): Slot {
  const who = "Your organization has sent";
  const member = `${organizationId}:${userId}`;
  return countSlot(
    [
      { key: `alert:hour:${channel}:${member}`, limit: { windowMs: HOUR, perWindow: 45 }, who: "You have sent" },
      { key: `alert:day:${channel}:${member}`, limit: { windowMs: 24 * HOUR, perWindow: 150 }, who: "You have sent" },
      { key: `alert:hour:${channel}:${organizationId}`, limit: { windowMs: HOUR, perWindow: 60 }, who },
      { key: `alert:day:${channel}:${organizationId}`, limit: { windowMs: 24 * HOUR, perWindow: 200 }, who },
    ],
    `${channel} alerts`,
    now,
  );
}

/**
 * Anyone can ask for account mail to any address, so there are three counts: what one
 * caller may have sent to a mailbox, the higher total that mailbox receives from all
 * callers, and what one caller may have sent to all mailboxes. The first two count each kind
 * apart, so that asking for resets does not use up somebody's sign-in links. The third leaves
 * room for an office behind one address. `callerAddress` is the network address; IPv6 counts by /64.
 */
export function takeAccountMailSlot(
  kind: "reset" | "verification" | "magic-link",
  email: string,
  callerAddress: string,
  now = Date.now(),
): Slot {
  const mailbox = `${kind}:${email.trim().toLowerCase()}`;
  const caller = normalizeIP(callerAddress);
  const who = "This address has received";
  const callerWho = "This caller has sent";
  return countSlot(
    [
      { key: `account-mail:caller:${caller}:${mailbox}`, limit: { windowMs: HOUR, perWindow: 5 }, who: callerWho },
      { key: `account-mail:caller-hour:${caller}`, limit: { windowMs: HOUR, perWindow: 60 }, who: callerWho },
      { key: `account-mail:caller-day:${caller}`, limit: { windowMs: 24 * HOUR, perWindow: 200 }, who: callerWho },
      { key: `account-mail:${mailbox}`, limit: { windowMs: HOUR, perWindow: 15 }, who },
    ],
    "messages",
    now,
  );
}

/**
 * For a browser that has signed in to the account before: its messages have a count of their
 * own, so that strangers who use up the mailbox's total cannot keep the owner out.
 */
export function takeKnownBrowserMailSlot(
  kind: Parameters<typeof takeAccountMailSlot>[0],
  email: string,
  now = Date.now(),
): Slot {
  const key = `account-mail:known:${kind}:${email.trim().toLowerCase()}`;
  return countSlot([{ key, limit: { windowMs: HOUR, perWindow: 5 }, who: "This address has received" }], "messages", now);
}

/**
 * Better Auth limits the guesses of one network address; this limits the guesses at one
 * account, whether or not it exists. A browser that has signed in to it before counts apart,
 * so that guessing cannot lock the owner out. Right passwords count too: that keeps the count
 * ahead of attempts sent at the same moment.
 */
export function takePasswordAttemptSlot(email: string, isKnownBrowser: boolean, now = Date.now()): Slot {
  const key = `password:${isKnownBrowser ? "known" : "anybody"}:${email.trim().toLowerCase()}`;
  return countSlot(
    [{ key, limit: { windowMs: HOUR, perWindow: 30 }, who: "This address has had" }],
    "sign-in attempts",
    now,
  );
}

const DEFAULT_ORGANIZATION_MAIL_PER_DAY = 500;
const NEW_OWNER_MS = 7 * 24 * HOUR;

/** `registeredAt` is null for an organisation without an owner, which counts as new. */
export interface MailOwner {
  id: string;
  registeredAt: Date | null;
}

function dailyLimit(variable: string, fallback: number): number {
  const configured = process.env[variable]?.trim() ?? "";
  return /^\d+$/.test(configured) ? Number(configured) : fallback;
}

/**
 * Invitations and stock alerts of every organisation without its own mail key leave on
 * the deployment's account, so they share one daily allowance, and one owner gets only
 * part of it across all their organisations. Accounts are free to make, so everyone in
 * their first week shares one owner's part. Account mail is not counted: organisations
 * must not be able to use up the sign-in links. Any member's stock writes send alerts, so
 * those get only half of an owner's part, and invitations can still go out.
 */
export function takeDeploymentMailSlot(owner: MailOwner, isAlert: boolean, now = Date.now()): Slot {
  const total = dailyLimit("ORGANIZATION_MAIL_DAILY_LIMIT", DEFAULT_ORGANIZATION_MAIL_PER_DAY);
  const share = dailyLimit("ORGANIZATION_MAIL_OWNER_DAILY_LIMIT", Math.ceil(total / 5));
  const isNew = owner.registeredAt === null || now - owner.registeredAt.getTime() < NEW_OWNER_MS;
  const ownerPart = { windowMs: 24 * HOUR, perWindow: share };
  return countSlot(
    [
      { key: `organization-mail:owner:${owner.id}`, limit: ownerPart, who: "Your organizations have sent" },
      ...(isAlert
        ? [
            {
              key: `organization-mail:owner-alerts:${owner.id}`,
              limit: { windowMs: 24 * HOUR, perWindow: Math.ceil(share / 2) },
              who: "Your organizations have sent",
            },
          ]
        : []),
      ...(isNew ? [{ key: "organization-mail:new-owners", limit: ownerPart, who: "New accounts have sent" }] : []),
      { key: "organization-mail", limit: { windowMs: 24 * HOUR, perWindow: total }, who: "This server has sent" },
    ],
    "messages for organizations",
    now,
  );
}

/** Each report is a stored row, with a screenshot of up to 5 MB. */
export function takeBugReportSlot(userId: string, now = Date.now()): Slot {
  return countSlot(
    [{ key: `bug-report:user:${userId}`, limit: { windowMs: HOUR, perWindow: 10 }, who: "You have sent" }],
    "bug reports",
    now,
  );
}
