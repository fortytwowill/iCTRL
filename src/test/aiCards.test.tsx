import { describe, expect, it } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { fireEvent, render, screen } from "./render";
import { AiDraftCard, AiRecordCards } from "@/components/assistant/AiMessageParts";
import type { AiCard, AiDraft } from "@shared/ai";
import "@/i18n";

const itemCard: AiCard = {
  kind: "item",
  id: "i1",
  code: "A-1",
  title: "Bolt",
  status: "low",
  amount: 1,
  optimal: 10,
  category: "Fasteners",
  location: "Depot",
  vendor: "Acme",
  unitValue: 2,
};

const locationCard: AiCard = {
  kind: "location",
  id: "l1",
  title: "Warehouse A",
  address: "1 Main St",
  isActive: true,
  itemCount: 3,
};

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-state">{JSON.stringify(location.state)}</div>;
}

describe("AiRecordCards", () => {
  it("links item and location cards to filtered pages", () => {
    render(
      <MemoryRouter>
        <AiRecordCards cards={[itemCard, locationCard]} total={2} />
      </MemoryRouter>,
    );

    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/?q=A-1");
    expect(links[1]).toHaveAttribute("href", "/locations?q=Warehouse%20A");
  });

  it("shows the shown and total count when more cards exist", () => {
    render(
      <MemoryRouter>
        <AiRecordCards cards={[itemCard, locationCard]} total={5} />
      </MemoryRouter>,
    );

    expect(screen.getByText("Showing 2 of 5 results.")).toBeInTheDocument();
  });
});

describe("AiDraftCard navigation", () => {
  const checkoutDraft: AiDraft = {
    kind: "checkout",
    project: { id: "p1", name: "Site" },
    items: [{ itemCode: "A-1", description: "Bolt", quantity: 2, available: 5 }],
  };
  const returnDraft: AiDraft = {
    kind: "return",
    project: { id: "p2", name: "Depot" },
    item: { itemCode: "B-2", description: "Nut" },
    quantity: 1,
    allocated: 4,
  };

  function renderDraft(draft: AiDraft) {
    return render(
      <MemoryRouter initialEntries={["/assistant"]}>
        <Routes>
          <Route path="/assistant" element={<AiDraftCard draft={draft} />} />
          <Route path="/scanner" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("opens Scanner with the checkout draft state", () => {
    renderDraft(checkoutDraft);
    fireEvent.click(screen.getByRole("button", { name: "Review in Scanner" }));

    expect(screen.getByTestId("location-state")).toHaveTextContent(
      JSON.stringify({
        aiDraft: { kind: "checkout", projectId: "p1", items: [{ itemCode: "A-1", quantity: 2 }] },
      }),
    );
  });

  it("opens Scanner with the return draft state", () => {
    renderDraft(returnDraft);
    fireEvent.click(screen.getByRole("button", { name: "Review in Scanner" }));

    expect(screen.getByTestId("location-state")).toHaveTextContent(
      JSON.stringify({
        aiDraft: { kind: "return", projectId: "p2", itemCode: "B-2", quantity: 1 },
      }),
    );
  });
});
