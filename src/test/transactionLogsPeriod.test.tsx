import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  useTransactionLogDateBounds,
  useTransactionLogs,
} from "@/hooks/useInventory";
import type { TransactionLogFilters } from "@/hooks/useInventory";

// ─── Supabase chain mock ──────────────────────────────────────────────────────

type Row = Record<string, unknown> & { id: string; created_at: string };
type QueryResponse = { data: Row[] | null; error: { message: string } | null };

type Chain = {
  calls: Array<{ method: string; args: unknown[] }>;
  onAbort: (handler: (chain: Chain) => QueryResponse) => void;
};

let listPageIndex = 0;
const chains: Chain[] = [];

function makeChain(): Record<string, unknown> {
  const calls: Chain["calls"] = [];
  let abortHandler: ((chain: Chain) => QueryResponse) | null = null;
  const chain: Chain = {
    calls,
    onAbort(handler) {
      abortHandler = handler;
    },
  };
  const api: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "gte", "lt", "order", "limit", "or"]) {
    api[method] = vi.fn((...args: unknown[]) => {
      calls.push({ method, args });
      return api;
    });
  }
  api.abortSignal = vi.fn((...args: unknown[]) => {
    calls.push({ method: "abortSignal", args });
    const limitCall = calls.find((c) => c.method === "limit");
    const limitArg = limitCall?.args[0];
    if (limitArg !== 1 && listPages.length > 0) {
      const response = listPages[listPageIndex++] ?? { data: [], error: null };
      return Promise.resolve(response);
    }
    const orderCall = calls.find((c) => c.method === "order");
    const orderOpts = orderCall?.args[1] as { ascending?: boolean } | boolean | undefined;
    const isAsc = typeof orderOpts === "object" ? orderOpts?.ascending === true : orderOpts === true;
    if (isAsc) return Promise.resolve(ascResponse);
    return Promise.resolve(descResponse);
  });
  chains.push(chain);
  return api;
}

const fromMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
  },
}));

const useAuthMock = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => useAuthMock(),
}));

// ─── Response programming ─────────────────────────────────────────────────────

let listPages: QueryResponse[];
let ascResponse: QueryResponse;
let descResponse: QueryResponse;

beforeEach(() => {
  listPageIndex = 0;
  chains.length = 0;
  listPages = [];
  ascResponse = { data: [], error: null };
  descResponse = { data: [], error: null };
  fromMock.mockImplementation(() => makeChain());
});

function programList(pages: QueryResponse[]) {
  listPages = pages;
}

function listCursor(pageIndex: number): { created_at: string; id: string } | null {
  if (pageIndex === 0) return null;
  const previous = listPages[pageIndex - 1].data ?? [];
  const last = previous[previous.length - 1];
  return last ? { created_at: last.created_at, id: last.id } : null;
}

function row(id: string, created_at: string): Row {
  return { id, created_at };
}

function descendingRows(prefix: string, count: number, startMillis: number): Row[] {
  return Array.from({ length: count }, (_, index) =>
    row(
      `${prefix}-${String(index).padStart(4, "0")}`,
      new Date(startMillis - index * 1000).toISOString()
    )
  );
}

// ─── Harness ──────────────────────────────────────────────────────────────────

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

function authUser(userId: string, organizationId: string) {
  useAuthMock.mockReturnValue({
    user: { id: userId },
    profile: { organization_id: organizationId },
  });
}

function listChains() {
  return chains.filter((chain) => {
    const limit = chain.calls.find((c) => c.method === "limit")?.args[0];
    return limit !== 1;
  });
}

function boundsChain(direction: "asc" | "desc") {
  return chains.filter((chain) => {
    const limit = chain.calls.find((c) => c.method === "limit")?.args[0];
    if (limit !== 1) return false;
    const orders = chain.calls.filter((c) => c.method === "order");
    const ascending = orders.some((c) => (c.args[1] as { ascending: boolean }).ascending);
    return direction === "asc" ? ascending : !ascending;
  });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("useTransactionLogs cursor pagination", () => {
  it("fetches 1,005 records across pages without skipping or repeating ids", async () => {
    authUser("user-1", "org-1");
    // Page 0: 500 rows; its final two share a created_at with distinct ids.
    const tieMillis = Date.UTC(2026, 0, 2, 10, 0, 0);
    const page0 = descendingRows("r0", 500, Date.UTC(2026, 0, 5, 12, 0, 0));
    page0[498] = row("r0-tie-a", new Date(tieMillis).toISOString());
    page0[499] = row("r0-tie-b", new Date(tieMillis).toISOString());
    // Page 1 is a short intermediate response; page 2 continues below it.
    const page1 = descendingRows("r1", 300, Date.UTC(2026, 0, 2, 9, 59, 59));
    const page2 = descendingRows("r2", 205, Date.UTC(2025, 11, 20, 0, 0, 0));
    programList([
      { data: page0, error: null },
      { data: page1, error: null },
      { data: page2, error: null },
      { data: [], error: null },
    ]);

    const { wrapper } = createWrapper();
    const { result } = renderHook(
      () => useTransactionLogs({ type: "restock" }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.data).toHaveLength(1005));

    const ids = result.current.data!.map((log) => log.id);
    expect(new Set(ids).size).toBe(1005);
    expect(ids).toEqual([...page0, ...page1, ...page2].map((r) => r.id));

    const pages = listChains();
    expect(pages).toHaveLength(4);

    // Ordering contract: created_at DESC, id DESC on every page.
    for (const page of pages) {
      const orders = page.calls.filter((c) => c.method === "order");
      expect(orders.map((c) => c.args[0])).toEqual(["created_at", "id"]);
      expect(orders.map((c) => (c.args[1] as { ascending: boolean }).ascending)).toEqual([
        false,
        false,
      ]);
      expect(page.calls.find((c) => c.method === "limit")?.args[0]).toBe(500);
      expect(page.calls.find((c) => c.method === "abortSignal")?.args[0]).toBeInstanceOf(
        AbortSignal
      );
    }

    // Keyset continuation below the previous page's last (created_at, id) pair,
    // using raw PostgreSQL strings (microsecond precision preserved).
    for (const [index, page] of pages.entries()) {
      const cursor = listCursor(index);
      const orCall = page.calls.find((c) => c.method === "or");
      if (!cursor) {
        expect(orCall).toBeUndefined();
      } else {
        expect(orCall?.args[0]).toBe(
          `created_at.lt."${cursor.created_at}",and(created_at.eq."${cursor.created_at}",id.lt."${cursor.id}")`
        );
      }
    }
  });

  it("surfaces a later-page failure instead of a partial result", async () => {
    authUser("user-1", "org-1");
    programList([
      { data: descendingRows("r0", 500, Date.UTC(2026, 0, 5)), error: null },
      { data: null, error: { message: "boom" } },
    ]);

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useTransactionLogs(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it("applies the period as gte(start-of-day) and lt(next-day)", async () => {
    authUser("user-1", "org-1");
    programList([{ data: [], error: null }]);

    const { wrapper } = createWrapper();
    const { result } = renderHook(
      () =>
        useTransactionLogs({
          period: { startDate: "2025-12-28", endDate: "2026-01-03" },
        }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const page = listChains()[0];
    const expectedStart = new Date(2025, 11, 28).toISOString();
    const expectedEnd = new Date(2026, 0, 4).toISOString();
    expect(page.calls.find((c) => c.method === "gte")?.args).toEqual([
      "created_at",
      expectedStart,
    ]);
    expect(page.calls.find((c) => c.method === "lt")?.args).toEqual([
      "created_at",
      expectedEnd,
    ]);
    expect(JSON.stringify(page.calls)).not.toContain("23:59:59");
  });
});

describe("transaction log filter shapes", () => {
  it("pushes entry-type, project, and category filters into both row and date queries", async () => {
    authUser("user-1", "org-1");
    programList([{ data: [], error: null }]);
    ascResponse = { data: [row("a", "2024-02-01T08:15:00.000000+00:00")], error: null };
    descResponse = { data: [row("z", "2026-01-03T23:59:59.999999+00:00")], error: null };

    const filters: TransactionLogFilters = {
      entryTypes: ["checkout", "return"],
      category: "Electronics",
      projectId: "proj-1",
    };
    const { wrapper } = createWrapper();
    const { result } = renderHook(
      () => ({
        logs: useTransactionLogs({ ...filters, period: { startDate: "2024-01-01", endDate: "2026-01-03" } }),
        bounds: useTransactionLogDateBounds(filters),
      }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.logs.isSuccess).toBe(true));
    await waitFor(() => expect(result.current.bounds.data).toEqual({
      earliest: "2024-02-01T08:15:00.000000+00:00",
      latest: "2026-01-03T23:59:59.999999+00:00",
    }));

    for (const chain of chains) {
      expect(chain.calls.find((c) => c.method === "in")?.args).toEqual([
        "entry_type",
        ["checkout", "return"],
      ]);
      expect(chain.calls.find((c) => c.method === "eq")?.args).toEqual([
        "project_id",
        "proj-1",
      ]);
      const select = chain.calls.find((c) => c.method === "select")?.args[0] as string;
      expect(select).toContain("items!inner");
      const eqArgs = chain.calls
        .filter((c) => c.method === "eq")
        .map((c) => c.args);
      expect(eqArgs).toContainEqual(["items.category", "Electronics"]);
    }

    // Date projection stays minimal.
    for (const direction of ["asc", "desc"] as const) {
      const chain = boundsChain(direction)[0];
      expect(chain.calls.find((c) => c.method === "select")?.args[0]).toBe(
        "created_at, items!inner(category)"
      );
    }
  });

  it("keeps the left items embed when no category is selected", async () => {
    authUser("user-1", "org-1");
    programList([{ data: [], error: null }]);
    ascResponse = { data: [], error: null };
    descResponse = { data: [], error: null };

    const { wrapper } = createWrapper();
    const { result } = renderHook(
      () => ({
        logs: useTransactionLogs({ type: "restock" }),
        bounds: useTransactionLogDateBounds({ type: "restock" }),
      }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.logs.isSuccess).toBe(true));

    for (const chain of chains) {
      const select = chain.calls.find((c) => c.method === "select")?.args[0] as string;
      expect(select).not.toContain("items!inner");
      const eqArgs = chain.calls.filter((c) => c.method === "eq").map((c) => c.args);
      expect(eqArgs).not.toContainEqual(["items.category", expect.anything()]);
    }
    const listSelect = listChains()[0].calls.find((c) => c.method === "select")?.args[0] as string;
    expect(listSelect).toContain("items(");
  });

  it("keeps bounds independent of the selected period", async () => {
    authUser("user-1", "org-1");
    programList([{ data: [], error: null }]);
    ascResponse = { data: [row("a", "2023-01-01T00:00:00.000000+00:00")], error: null };
    descResponse = { data: [row("z", "2026-06-01T00:00:00.000000+00:00")], error: null };

    const { wrapper } = createWrapper();
    const { result } = renderHook(
      () => ({
        logs: useTransactionLogs({
          period: { startDate: "2025-12-28", endDate: "2026-01-03" },
        }),
        bounds: useTransactionLogDateBounds({}),
      }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.bounds.data).not.toBeUndefined());

    for (const direction of ["asc", "desc"] as const) {
      const chain = boundsChain(direction)[0];
      expect(chain.calls.find((c) => c.method === "gte")).toBeUndefined();
      expect(chain.calls.find((c) => c.method === "lt")).toBeUndefined();
    }
  });
});

describe("identity scoping and invalidation", () => {
  it("caches per identity, refetches on identity change, and invalidates both hooks by prefix", async () => {
    authUser("user-1", "org-1");
    programList([{ data: [], error: null }]);
    ascResponse = { data: [row("a", "2024-01-01T00:00:00.000000+00:00")], error: null };
    descResponse = { data: [row("z", "2025-01-01T00:00:00.000000+00:00")], error: null };

    const { queryClient, wrapper } = createWrapper();
    const first = renderHook(
      () => ({
        logs: useTransactionLogs({ type: "restock" }),
        bounds: useTransactionLogDateBounds({ type: "restock" }),
      }),
      { wrapper }
    );

    await waitFor(() => expect(first.result.current.logs.data).toEqual([]));

    const firstKeys = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
    expect(firstKeys).toContainEqual(
      expect.arrayContaining(["transaction_logs", "list", "user-1", "org-1"])
    );
    expect(firstKeys).toContainEqual(
      expect.arrayContaining(["transaction_logs", "date_bounds", "user-1", "org-1"])
    );

    // A different identity must not reuse the previous identity's data.
    authUser("user-2", "org-2");
    const chainCountBefore = chains.length;
    first.rerender();

    await waitFor(() => expect(chains.length).toBeGreaterThan(chainCountBefore));
    const secondKeys = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
    expect(secondKeys).toContainEqual(
      expect.arrayContaining(["transaction_logs", "list", "user-2", "org-2"])
    );

    // Prefix invalidation reaches both hooks for both identities.
    queryClient.invalidateQueries({ queryKey: ["transaction_logs"] });
    for (const query of queryClient.getQueryCache().getAll()) {
       expect(query.state.isInvalidated).toBe(true);
    }
  });

  it("stays idle without an authenticated identity", () => {
    useAuthMock.mockReturnValue({ user: null, profile: null });
    const { wrapper } = createWrapper();
    const { result } = renderHook(
      () => ({
        logs: useTransactionLogs({ type: "restock" }),
        bounds: useTransactionLogDateBounds({ type: "restock" }),
      }),
      { wrapper }
    );

    expect(result.current.logs.fetchStatus).toBe("idle");
    expect(result.current.bounds.fetchStatus).toBe("idle");
    expect(chains).toHaveLength(0);
  });
});
