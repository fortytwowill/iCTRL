import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "./render";
import { TransactionLogEditDialog } from "@/components/transactions/TransactionLogEditDialog";
import type { TransactionLog } from "@/types/inventory";

/**
 * `PATCH /api/inventory/logs/:id` refuses any request carrying `quantity`,
 * `item_code` or `entry_type`, because stock on hand is derived from the
 * ledger. The dialog sent all three on every save, so every edit was refused
 * with 400 and the user saw only "Failed to update transaction log" — the
 * project and timestamp changes the endpoint does accept included.
 */

const mutateAsync = vi.fn();

vi.mock("@/hooks/useInventory", () => ({
  useProjects: () => ({
    data: [
      { project_id: "proj-1", project_name: "Harbourfront Retrofit" },
      { project_id: "proj-2", project_name: "Depot Expansion" },
    ],
  }),
  useUpdateTransactionLog: () => ({ mutateAsync, isPending: false }),
}));

const LOG = {
  id: "log-1",
  item_code: "FST-0041",
  project_id: "proj-1",
  quantity: 80,
  entry_type: "checkout",
  created_at: "2026-11-06T05:29:22.000Z",
  items: { category: "Fasteners", description: "Hex bolt M10x60, zinc plated" },
} as unknown as TransactionLog;

function renderDialog(log: TransactionLog = LOG) {
  return render(
    <TransactionLogEditDialog open log={log} onOpenChange={() => {}} projectLabel="Project" />,
  );
}

describe("the transaction log edit dialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mutateAsync.mockResolvedValue({});
  });

  it("submits only the fields the endpoint accepts", async () => {
    renderDialog();

    fireEvent.submit(screen.getByRole("button", { name: /Save Changes/i }).closest("form")!);

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));

    const payload = mutateAsync.mock.calls[0][0];
    expect(Object.keys(payload).sort()).toEqual(["id", "project_id"]);
    expect(payload).not.toHaveProperty("quantity");
    expect(payload).not.toHaveProperty("item_code");
    expect(payload).not.toHaveProperty("entry_type");
  });

  it("leaves the stored instant alone when the timestamp was not edited", async () => {
    // The input holds minutes, the row holds seconds (…:22.000Z): echoing the
    // field back rewrote created_at to :00 on every project-only edit.
    renderDialog();

    fireEvent.submit(screen.getByRole("button", { name: /Save Changes/i }).closest("form")!);

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync.mock.calls[0][0]).not.toHaveProperty("created_at");
  });

  it("shows the immutable fields as context rather than inputs", () => {
    renderDialog();

    // The values are still on screen...
    expect(screen.getByText("80")).toBeInTheDocument();
    expect(screen.getByText(/FST-0041/)).toBeInTheDocument();
    expect(screen.getByText("Fasteners")).toBeInTheDocument();

    // ...but there is no control that would let a user send them.
    expect(screen.queryByLabelText(/Quantity/i)).toBeNull();
    expect(screen.queryByLabelText(/Entry Type/i)).toBeNull();
    expect(screen.queryByLabelText(/^Item$/i)).toBeNull();
    expect(screen.getByText(/cannot be changed/i)).toBeInTheDocument();
  });

  it("keeps Created At editable, which the endpoint does accept", async () => {
    renderDialog();

    const createdAt = screen.getByLabelText(/Created At/i);
    fireEvent.change(createdAt, { target: { value: "2026-11-01T09:30" } });
    fireEvent.submit(screen.getByRole("button", { name: /Save Changes/i }).closest("form")!);

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(new Date(mutateAsync.mock.calls[0][0].created_at).getTime()).toBe(
      new Date("2026-11-01T09:30").getTime(),
    );
  });

  it("does not submit an unparseable Created At", async () => {
    renderDialog();

    fireEvent.change(screen.getByLabelText(/Created At/i), { target: { value: "" } });
    fireEvent.submit(screen.getByRole("button", { name: /Save Changes/i }).closest("form")!);

    await waitFor(() => expect(mutateAsync).not.toHaveBeenCalled());
  });
});
