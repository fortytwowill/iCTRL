import { AsyncLocalStorage } from "node:async_hooks";

/** The organisation whose rows the current request may see. See ./scoped.ts. */
const storage = new AsyncLocalStorage<string>();

export const currentOrgId = () => storage.getStore();

/**
 * For middleware only: `fn` calls next(), and everything it starts runs in the organisation.
 * A query is scoped when it is awaited, not when it is built, so do not return one from `fn`.
 */
export const runInOrg = <T>(orgId: string, fn: () => T): T => storage.run(orgId, fn);
