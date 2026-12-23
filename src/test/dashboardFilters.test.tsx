import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { render, screen, fireEvent, waitFor } from "./render";
import Dashboard, {
  FILTER_SELECT_WIDTHS,
  MIN_CLEARABLE_SELECT_WIDTH,
  hasActiveItemFilters,
} from "@/pages/Dashboard";
import { DEFAULT_ABC_THRESHOLDS, type Item } from "@/types/inventory";

/**
 * The dashboard filter bar. Each test here pins one bug the audit found:
 *
 *  - the low-stock banner's "View items" link had nowhere to land, so the
 *    stock filter is now readable from the URL;
 *  - the ABC select was 100px wide with a clear button at its centre, so a
 *    click meant to open it cleared the filter instead;
 *  - the Location filter neither reset pagination nor changed the empty-state
 *    wording, unlike the other four filters;
 *  - the Locations button was a plain anchor, which reloaded the document;
 *  - a retired location (`is_active` false) was offered in the Location
 *    filter like any other, which was the only effect that flag had anywhere
 *    outside the Locations page's own badge: none.
 */

const WAREHOUSE_ID = "loc-warehouse";
const EMPTY_LOCATION_ID = "loc-empty";
const RETIRED_LOCATION_ID = "loc-retired";
const PAGE_SIZE = 20;
const ITEM_COUNT = 26;

function makeItem(index: number, overrides: Partial<Item> = {}): Item {
  return {
    item_code: `ITEM-${String(index).padStart(4, "0")}`,
    vendor_code: null,
    vendor_id: null,
    category: "Hardware",
    description: `Item ${index}`,
    amount: 100,
    initial_quantity: 100,
    restock_level: 10,
    abc_curve: "A",
    optimal_inventory: 100,
    unit_value: 5,
    created_at: "2026-01-01T00:00:00Z",
    reorder_point: null,
    location_id: WAREHOUSE_ID,
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

// One item is deliberately low on stock: 2 of an optimal 100 is under the
// 10% A-class threshold, so the stock filter and the banner both catch it.
const LOW_STOCK_CODE = "LOW-0001";
const items: Item[] = [
  ...Array.from({ length: ITEM_COUNT - 1 }, (_, i) => makeItem(i + 1)),
  makeItem(999, { item_code: LOW_STOCK_CODE, amount: 2, description: "Low item" }),
];

let itemsFailed = false;
const refetchItems = vi.fn();

vi.mock("@/hooks/useInventory", () => ({
  useItems: () =>
    itemsFailed
      ? { isError: true, isLoading: false, refetch: refetchItems }
      : { data: items, isLoading: false },
  useABCThresholds: () => ({ data: DEFAULT_ABC_THRESHOLDS, isLoading: false }),
  useCategories: () => ({ data: [{ id: "cat-1", name: "Hardware" }] }),
  useLocations: () => ({
    data: [
      { id: WAREHOUSE_ID, name: "Warehouse", is_active: true },
      { id: EMPTY_LOCATION_ID, name: "Empty Shelf", is_active: true },
      { id: RETIRED_LOCATION_ID, name: "Old Annex", is_active: false },
    ],
  }),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ profile: null, user: { id: "u-1" }, isLoading: false }),
}));

// Both of these reach outside the component tree (the AI endpoint); neither
// is under test.
vi.mock("@/components/AIAssistant", () => ({
  AIAssistant: () => null,
}));
vi.mock("@/components/dashboard/AskAICard", () => ({
  AskAICard: () => null,
}));

const LOCATIONS_PAGE_MARKER = "locations page reached";
const SEARCH_PROBE_PREFIX = "search:";

/** MemoryRouter keeps no window.location, so expose the router's URL instead. */
function SearchProbe() {
  const { search } = useLocation();
  return <div data-testid="search-probe">{`${SEARCH_PROBE_PREFIX}${search}`}</div>;
}

function renderDashboard(initialPath = "/") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <SearchProbe />
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/locations" element={<div>{LOCATIONS_PAGE_MARKER}</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Mantine renders the Select's `style` prop onto its wrapper element. */
function inlineWidthOf(placeholder: string) {
  const input = screen.getByPlaceholderText(placeholder);
  const styled = input.closest<HTMLElement>('div[style*="width"]');
  expect(styled, `no inline width found for the ${placeholder} select`).not.toBeNull();
  return Number.parseInt(styled!.style.width, 10);
}

// Mantine renders the dropdown into a portal that jsdom reports as hidden,
// so every option query here has to opt into hidden elements. The combobox
// opens on pointer down, which is what a browser sends before its click.
async function openSelect(placeholder: string) {
  fireEvent.mouseDown(screen.getByPlaceholderText(placeholder));
  await waitFor(() => {
    expect(screen.getAllByRole("option", { hidden: true }).length).toBeGreaterThan(0);
  });
}

async function chooseOption(placeholder: string, label: string) {
  await openSelect(placeholder);
  fireEvent.click(screen.getByRole("option", { name: label, hidden: true }));
  await waitFor(() => {
    expect(screen.getByPlaceholderText(placeholder)).toHaveValue(label);
  });
}

function nextPageButton() {
  const pageLabel = screen.getByText(/^Page \d+ of \d+$/);
  const buttons = pageLabel.parentElement!.querySelectorAll("button");
  return buttons[buttons.length - 1];
}

describe("Dashboard filters", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    itemsFailed = false;
  });

  it("applies the stock filter named in the URL", async () => {
    renderDashboard("/?stock=low");

    await waitFor(() => {
      expect(screen.getByText(LOW_STOCK_CODE)).toBeInTheDocument();
    });
    expect(screen.queryByText("ITEM-0001")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Stock")).toHaveValue("Low Stock");
  });

  it("ignores a stock filter value the filter does not implement", async () => {
    renderDashboard("/?stock=not-a-filter");

    await waitFor(() => {
      expect(screen.getByText("ITEM-0001")).toBeInTheDocument();
    });
    // Nothing filtered out, so the full inventory is still paginated.
    expect(screen.getByText(`Showing 1-${PAGE_SIZE} of ${ITEM_COUNT} items`)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Stock")).toHaveValue("");
  });

  it("writes the stock filter to the URL so a filtered view can be shared", async () => {
    renderDashboard("/");

    await chooseOption("Stock", "Low Stock");

    await waitFor(() => {
      expect(screen.getByTestId("search-probe")).toHaveTextContent(`${SEARCH_PROBE_PREFIX}?stock=low`);
    });
    expect(screen.queryByText("ITEM-0001")).not.toBeInTheDocument();
  });

  it("treats the Location filter as an active filter for the empty state", () => {
    const noFilters = {
      search: "",
      categoryFilter: "",
      abcFilter: "",
      stockFilter: "",
      locationFilter: "",
    };

    expect(hasActiveItemFilters(noFilters)).toBe(false);
    // Filtering to a location with no items used to report "No items in
    // inventory", which told the user their stocked inventory was empty.
    expect(hasActiveItemFilters({ ...noFilters, locationFilter: EMPTY_LOCATION_ID })).toBe(true);
    expect(hasActiveItemFilters({ ...noFilters, search: "bolt" })).toBe(true);
    expect(hasActiveItemFilters({ ...noFilters, categoryFilter: "Hardware" })).toBe(true);
    expect(hasActiveItemFilters({ ...noFilters, abcFilter: "A" })).toBe(true);
    expect(hasActiveItemFilters({ ...noFilters, stockFilter: "low" })).toBe(true);
  });

  it("gives every clearable filter select room for its clear button", () => {
    renderDashboard("/");

    // At 100px the 22px clear button sat at the horizontal centre of the ABC
    // input, so a click aimed at the control cleared the filter.
    for (const placeholder of ["Category", "ABC", "Stock", "Location"]) {
      expect(inlineWidthOf(placeholder)).toBeGreaterThanOrEqual(MIN_CLEARABLE_SELECT_WIDTH);
    }
    expect(FILTER_SELECT_WIDTHS.abc).toBeGreaterThanOrEqual(MIN_CLEARABLE_SELECT_WIDTH);
  });

  it("returns to page 1 when the Location filter changes", async () => {
    renderDashboard("/");

    await waitFor(() => {
      expect(screen.getByText(`Page 1 of 2`)).toBeInTheDocument();
    });
    fireEvent.click(nextPageButton());
    await waitFor(() => {
      expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    });

    await chooseOption("Location", "Warehouse");

    await waitFor(() => {
      expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    });
    expect(screen.getByText(`Showing 1-${PAGE_SIZE} of ${ITEM_COUNT} items`)).toBeInTheDocument();
  });

  it("calls a location with no items a no-match state, not an empty inventory", async () => {
    renderDashboard("/");

    await chooseOption("Location", "Empty Shelf");

    await waitFor(() => {
      expect(screen.getByText("No items match your filters")).toBeInTheDocument();
    });
    expect(screen.queryByText("No items in inventory")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    await waitFor(() => {
      expect(screen.getByText("ITEM-0001")).toBeInTheDocument();
    });
    expect(screen.queryByText("No items match your filters")).not.toBeInTheDocument();
  });

  it("keeps a retired location out of the Location filter", async () => {
    renderDashboard("/");

    await openSelect("Location");

    expect(screen.getByRole("option", { name: "Warehouse", hidden: true })).toBeInTheDocument();
    // Retired means kept for history, not offered for new work.
    expect(screen.queryByRole("option", { name: "Old Annex", hidden: true })).not.toBeInTheDocument();
  });

  it("navigates to Locations through the router instead of reloading", async () => {
    renderDashboard("/");

    fireEvent.click(screen.getByText("Locations"));

    await waitFor(() => {
      expect(screen.getByText(LOCATIONS_PAGE_MARKER)).toBeInTheDocument();
    });
  });

  it("says the inventory failed to load instead of showing it as empty", () => {
    itemsFailed = true;
    renderDashboard("/");

    expect(screen.getByText("Couldn't load your inventory. Please try again.")).toBeInTheDocument();
    expect(screen.queryByText("No items in inventory")).not.toBeInTheDocument();
    expect(screen.queryByText("Total Items")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetchItems).toHaveBeenCalledTimes(1);
  });
});
