import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, fireEvent, waitFor } from "./render";
import { LowStockBanner } from "@/components/common/LowStockBanner";
import Dashboard from "@/pages/Dashboard";
import { DEFAULT_ABC_THRESHOLDS, type Item } from "@/types/inventory";

/**
 * The banner's "View items" link pointed at /manage?filter=low_stock, a route
 * that renders organisation settings and reads no such parameter, so the only
 * call to action on the banner led away from every item list in the app. It
 * now lands on the dashboard with its stock filter applied.
 */

const LOW_STOCK_CODE = "LOW-0001";
const HEALTHY_CODE = "OK-0001";

function makeItem(overrides: Partial<Item>): Item {
  return {
    item_code: HEALTHY_CODE,
    vendor_code: null,
    vendor_id: null,
    category: "Hardware",
    description: "Healthy item",
    amount: 100,
    initial_quantity: 100,
    restock_level: 10,
    abc_curve: "A",
    optimal_inventory: 100,
    unit_value: 5,
    created_at: "2026-01-01T00:00:00Z",
    reorder_point: null,
    location_id: "loc-warehouse",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

const items: Item[] = [
  makeItem({}),
  makeItem({
    item_code: LOW_STOCK_CODE,
    description: "Low item",
    amount: 2,
    restock_level: 20,
  }),
];

vi.mock("@/hooks/useInventory", () => ({
  useItems: () => ({ data: items, isLoading: false }),
  useABCThresholds: () => ({ data: DEFAULT_ABC_THRESHOLDS, isLoading: false }),
  useCategories: () => ({ data: [{ id: "cat-1", name: "Hardware" }] }),
  useLocations: () => ({ data: [{ id: "loc-warehouse", name: "Warehouse" }] }),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ profile: null, user: { id: "u-1" }, isLoading: false }),
}));

vi.mock("@/components/PuterAIAssistant", () => ({
  PuterAIAssistant: () => null,
}));
vi.mock("@/components/dashboard/AskAICard", () => ({
  AskAICard: () => null,
}));

describe("LowStockBanner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
  });

  it("counts the items that are low but not out of stock", () => {
    render(
      <MemoryRouter>
        <LowStockBanner />
      </MemoryRouter>,
    );

    expect(screen.getByText("1 item low on stock")).toBeInTheDocument();
  });

  it("links View items at a route that can show the low stock items", () => {
    render(
      <MemoryRouter>
        <LowStockBanner />
      </MemoryRouter>,
    );

    const link = screen.getByRole("link", { name: "View items" });
    expect(link).toHaveAttribute("href", "/?stock=low");
    expect(link.getAttribute("href")).not.toContain("/manage");
  });

  it("keeps a dismissal across a reload of the same tab", () => {
    const first = render(
      <MemoryRouter>
        <LowStockBanner />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByLabelText("Dismiss low stock warning"));
    expect(screen.queryByText("1 item low on stock")).not.toBeInTheDocument();

    // A remount stands in for the reload that used to bring the banner back,
    // even though the file called the dismissal per-session.
    first.unmount();
    render(
      <MemoryRouter>
        <LowStockBanner />
      </MemoryRouter>,
    );

    expect(screen.queryByText("1 item low on stock")).not.toBeInTheDocument();
  });

  it("lands on a dashboard filtered to the low stock items", async () => {
    render(
      <MemoryRouter initialEntries={["/locations"]}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route
            path="/locations"
            element={
              <div>
                <LowStockBanner />
              </div>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("link", { name: "View items" }));

    await waitFor(() => {
      expect(screen.getByText(LOW_STOCK_CODE)).toBeInTheDocument();
    });
    expect(screen.queryByText(HEALTHY_CODE)).not.toBeInTheDocument();
  });
});
