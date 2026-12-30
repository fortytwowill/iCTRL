import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "./render";
import Locations from "@/pages/Locations";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ currentOrg: { id: "org-1" }, canWrite: true }),
}));

const depot = { id: "loc-1", name: "Depot", address: "1 Main St", is_active: true };

afterEach(() => vi.unstubAllGlobals());

describe("locations that failed to load", () => {
  it("says so instead of showing an empty list, and retries", async () => {
    let down = true;
    vi.stubGlobal("fetch", () =>
      Promise.resolve(down ? Response.json({ error: "db down" }, { status: 500 }) : Response.json([depot])),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Locations />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Couldn't load locations. Please try again.")).toBeInTheDocument();
    expect(screen.queryByText("No locations yet. Add one to get started.")).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("db down");

    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Depot")).toBeInTheDocument();
  });
});
