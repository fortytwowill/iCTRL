/**
 * How often one member, and one organisation, may ask the AI assistant. Every answer
 * costs a snapshot of the inventory and a paid call on the organisation's key.
 */

const WINDOW_MS = 60_000;
const USER_LIMIT = { perWindow: 10, atOnce: 2 };
const ORGANIZATION_LIMIT = { perWindow: 60, atOnce: 6 };

// ponytail: counted in this process's memory, so a restart resets the counts and several
// API processes would each allow the full limit. Move to the database if either matters.
const usage = new Map<string, { started: number[]; running: number }>();

let nextSweep = 0;

/** Drops whoever has nothing running or recent, so the map does not keep every past asker. */
function sweep(now: number): void {
  if (now < nextSweep) return;
  nextSweep = now + WINDOW_MS;
  for (const [key, { started, running }] of usage) {
    if (running === 0 && started.every((at) => now - at >= WINDOW_MS)) usage.delete(key);
  }
}

export type ChatSlot = { release: () => void } | { refusal: string; retryAfter: number };

/**
 * Takes a slot for one answer, or says why not. A refusal is not counted. The caller
 * calls `release` once when the answer is finished.
 */
export function takeChatSlot(userId: string, organizationId: string, now = Date.now()): ChatSlot {
  sweep(now);
  const takers = [
    { key: `user:${userId}`, limit: USER_LIMIT, who: "You have" },
    { key: `organization:${organizationId}`, limit: ORGANIZATION_LIMIT, who: "Your organization has" },
  ].map((taker) => {
    const entry = usage.get(taker.key) ?? { started: [], running: 0 };
    entry.started = entry.started.filter((at) => now - at < WINDOW_MS);
    usage.set(taker.key, entry);
    return { ...taker, entry };
  });

  for (const { entry, limit, who } of takers) {
    if (entry.running >= limit.atOnce) {
      return { refusal: `${who} too many questions being answered. Wait for one to finish.`, retryAfter: 5 };
    }
    if (entry.started.length >= limit.perWindow) {
      const retryAfter = Math.ceil((entry.started[0] + WINDOW_MS - now) / 1000);
      return { refusal: `${who} asked too many questions. Try again in ${retryAfter} seconds.`, retryAfter };
    }
  }

  for (const { entry } of takers) {
    entry.started.push(now);
    entry.running++;
  }
  return {
    release: () => {
      for (const { entry } of takers) entry.running--;
    },
  };
}
