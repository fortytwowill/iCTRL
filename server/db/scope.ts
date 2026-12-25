import { AsyncLocalStorage } from "node:async_hooks";

/** The organisation whose rows the current request may see. See ./scoped.ts. */
const storage = new AsyncLocalStorage<{ orgId: string; userId?: string }>();

export const currentOrg = () => storage.getStore();

/**
 * `userId` is recorded as the author of ledger changes. For middleware only: `fn` calls next(), and everything it starts runs in the organisation.
 * A query is scoped when it is awaited, not when it is built, so do not return one from `fn`.
 */
export const runInOrg = <T>(orgId: string, fn: () => T, userId?: string): T => storage.run({ orgId, userId }, fn);
