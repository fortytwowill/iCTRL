import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { render, screen, waitFor } from "./render";
import Scanner from "@/pages/Scanner";
import type { ScannerPrefill } from "@/components/scanner/checkoutCart";
import type { Item, Project } from "@/types/inventory";
import "@/i18n";

const mocks = vi.hoisted(() => ({
  items: [] as Item[],
  projects: [] as Project[],
  allocations: [] as { project_id: string; project_name: string; allocated_quantity: number }[],
  allocationsDeferred: false,
  checkoutMutate: vi.fn(),
  returnMutate: vi.fn(),
  notifyError: vi.fn(),
}));

vi.mock("html5-qrcode", () => ({
  Html5Qrcode: class {
    start() {
      return Promise.reject(new Error("NotAllowedError"));
    }
    stop() {
      return Promise.resolve();
    }
    clear() {}
  },
  Html5QrcodeSupportedFormats: {
    QR_CODE: 0,
    CODE_128: 1,
    CODE_39: 2,
    EAN_13: 3,
    EAN_8: 4,
    UPC_A: 5,
    UPC_E: 6,
  },
}));

vi.mock("@/hooks/useInventory", async () => {
  const { useEffect, useState } = await import("react");
  return {
    useItems: () => ({ data: mocks.items }),
    useProjects: () => ({
      data: mocks.projects,
      isSuccess: true,
      isError: false,
      refetch: vi.fn(),
    }),
    useItemReturnAllocations: (code?: string) => {
      const [ready, setReady] = useState(!mocks.allocationsDeferred);
      useEffect(() => {
        if (!code || ready) return;
        const timer = setTimeout(() => setReady(true), 0);
        return () => clearTimeout(timer);
      }, [code, ready]);
      return {
        data: code && ready ? mocks.allocations : undefined,
        isLoading: Boolean(code) && !ready,
        isError: false,
        refetch: vi.fn(),
      };
    },
    useLookupItemByCode: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useCheckoutItemsBatch: () => ({ mutateAsync: mocks.checkoutMutate, isPending: false }),
    useReturnItem: () => ({ mutateAsync: mocks.returnMutate, isPending: false }),
  };
});

vi.mock("@/hooks/useOrgSettings", () => ({
  useProjectLabel: () => ({ data: "Project" }),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ canWrite: true }),
}));
vi.mock("@/lib/notify", () => ({
  notifyError: (...args: unknown[]) => mocks.notifyError(...args),
  notifySuccess: vi.fn(),
}));
vi.mock("@/lib/beep", () => ({ playErrorBeep: vi.fn(), playSuccessBeep: vi.fn() }));

const item = (overrides: Partial<Item> = {}): Item => ({
  item_code: "A-1",
  vendor_code: null,
  vendor_id: null,
  category: "Hardware",
  description: "Bolt",
  amount: 5,
  initial_quantity: 5,
  restock_level: 1,
  abc_curve: "C",
  optimal_inventory: 10,
  unit_value: 2,
  created_at: "2026-01-01T00:00:00Z",
  reorder_point: null,
  location_id: null,
  updated_at: "2026-01-01T00:00:00Z",
  ...overrides,
});

const project = (overrides: Partial<Project> = {}): Project => ({
  project_id: "p1",
  project_name: "Site A",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  ...overrides,
});

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="scanner-state">{JSON.stringify(location.state)}</div>;
}

function renderScanner(aiDraft: ScannerPrefill) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: "/scanner", state: { aiDraft } }]}>
      <Routes>
        <Route
          path="/scanner"
          element={
            <>
              <Scanner />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Scanner assistant prefill", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.items = [item(), item({ item_code: "B-2", description: "Nut", amount: 2 })];
    mocks.projects = [project(), project({ project_id: "p2", project_name: "Retired", is_active: false })];
    mocks.allocations = [{ project_id: "p1", project_name: "Site A", allocated_quantity: 4 }];
    mocks.allocationsDeferred = false;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("prefills the checkout cart and project without sending anything", async () => {
    renderScanner({
      kind: "checkout",
      projectId: "p1",
      items: [
        { itemCode: "a-1", quantity: 3 },
        { itemCode: "B-2", quantity: 9 },
      ],
    });

    expect(await screen.findByText("Bolt")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Project" })).toHaveValue("Site A");
    expect(screen.getByRole("button", { name: "Complete checkout (5 items)" })).toBeEnabled();
    await waitFor(() => expect(screen.getByTestId("scanner-state")).toHaveTextContent("null"));
    expect(mocks.notifyError).not.toHaveBeenCalled();
    expect(mocks.checkoutMutate).not.toHaveBeenCalled();
  });

  it("prefills a return item, project and quantity without sending anything", async () => {
    renderScanner({ kind: "return", projectId: "p1", itemCode: "a-1", quantity: 3 });

    expect(await screen.findByText("Return details")).toBeInTheDocument();
    expect(screen.getByText("Bolt")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Project *" })).toHaveValue("Site A (4 allocated)");
    expect(screen.getByLabelText("Return quantity")).toHaveValue(3);
    await waitFor(() => expect(screen.getByTestId("scanner-state")).toHaveTextContent("null"));
    expect(mocks.notifyError).not.toHaveBeenCalled();
    expect(mocks.returnMutate).not.toHaveBeenCalled();
  });

  it("keeps a return draft project and quantity while allocations are still loading", async () => {
    mocks.allocationsDeferred = true;
    renderScanner({ kind: "return", projectId: "p1", itemCode: "a-1", quantity: 3 });

    expect(await screen.findByText("Return details")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Project *" })).toHaveValue("Site A (4 allocated)"));
    expect(screen.getByLabelText("Return quantity")).toHaveValue(3);
    expect(mocks.notifyError).not.toHaveBeenCalled();
  });

  it("reports stale draft details and clears the route state", async () => {
    renderScanner({
      kind: "checkout",
      projectId: "gone",
      items: [{ itemCode: "A-1", quantity: 1 }],
    });

    await waitFor(() =>
      expect(mocks.notifyError).toHaveBeenCalledWith(
        "Some draft details could not be prefilled. Review the form before confirming.",
      ),
    );
    expect(await screen.findByTestId("scanner-state")).toHaveTextContent("null");
    expect(mocks.checkoutMutate).not.toHaveBeenCalled();
  });
});
