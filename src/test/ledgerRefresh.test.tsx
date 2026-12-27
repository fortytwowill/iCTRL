import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCheckoutItemsBatch, useLookupItemByCode, useUpdateTransactionLog } from "@/hooks/useInventory";
import { queryKeys } from "@/lib/queryKeys";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentOrg: { id: "org-1" } }) }));

const setup = <T,>(hook: () => T) => {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...renderHook(hook, { wrapper }) };
};

afterEach(() => vi.unstubAllGlobals());

/** What a project still holds and which days have logs both follow from the ledger. */
describe("a write to the ledger", () => {
  const seeded = [queryKeys.returnAllocations, queryKeys.transactionLogDateBounds, queryKeys.transactionLogs];
  const isStale = (client: QueryClient) =>
    seeded.map((key) => client.getQueryState(key.for("org-1"))?.isInvalidated);

  it.each([
    ["a checkout", useCheckoutItemsBatch, { project_id: "p1", items: [] }],
    ["an edited log", useUpdateTransactionLog, { id: "log-1", project_id: "p2" }],
  ])("%s refreshes allocations, dates and logs", async (_name, hook, variables) => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({})));
    const { client, result } = setup(hook as () => { mutateAsync: (v: unknown) => Promise<unknown> });
    for (const key of seeded) client.setQueryData(key.for("org-1"), []);
    expect(isStale(client)).toEqual([false, false, false]);

    await act(() => result.current.mutateAsync(variables));
    expect(isStale(client)).toEqual([true, true, true]);
  });
});

describe("looking up a scanned code", () => {
  it.each([404, 500])("reports status %d, so an outage does not read as an unknown code", async (status) => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ error: "no" }, { status })));
    const { result } = setup(useLookupItemByCode);
    await expect(act(() => result.current.mutateAsync("X"))).rejects.toMatchObject({ status, message: "no" });
  });
});
