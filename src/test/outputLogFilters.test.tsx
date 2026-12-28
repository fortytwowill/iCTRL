import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "./render";
import OutputLogs from "@/pages/OutputLogs";

/** A category may have any name, so no name may collide with the "no filter" choice. */
const useTransactionLogs = vi.fn((_filters: { category?: string }) => ({ data: [], isLoading: false }));

vi.mock("@/hooks/useInventory", () => ({
  useTransactionLogs: (filters: { category?: string }) => useTransactionLogs(filters),
  useTransactionLogDateBounds: () => ({ data: null, isLoading: false, error: null }),
  useCategories: () => ({ data: [{ id: "cat-1", name: "all" }] }),
  useProjects: () => ({ data: [] }),
}));
vi.mock("@/hooks/useOrgSettings", () => ({ useProjectLabel: () => ({ data: "Projects" }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true }) }));

beforeEach(() => useTransactionLogs.mockClear());

it("lists and filters by a category that is named all", async () => {
  render(<OutputLogs />);
  expect(useTransactionLogs.mock.lastCall![0].category).toBeUndefined();

  const select = screen.getByRole("combobox", { name: "Category" });
  expect(select).toHaveValue("All Categories");
  fireEvent.mouseDown(select);
  fireEvent.click(await screen.findByRole("option", { name: "all", hidden: true }));
  await waitFor(() => expect(useTransactionLogs.mock.lastCall![0].category).toBe("all"));

  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  await waitFor(() => expect(useTransactionLogs.mock.lastCall![0].category).toBeUndefined());
  expect(select).toHaveValue("All Categories");
});
