import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "./render";
import ProfileSettings from "@/pages/ProfileSettings";
import type { LabelFormat } from "@shared/label-format";

const updateLabelFormat = vi.fn(async (_format: LabelFormat) => ({ error: null }));
const updateProfileName = vi.fn(async () => ({ error: null }));
const changePassword = vi.fn(async () => ({ error: null }));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    profile: { id: "p-1", displayName: "Ada", labelFormat: null },
    organizationName: "Acme",
    isLoading: false,
    updateProfileName,
    changePassword,
    updateLabelFormat,
  }),
}));

vi.mock("@mantine/notifications", () => ({
  notifications: { show: vi.fn() },
}));

function openCustomFormat() {
  render(<ProfileSettings />);
  fireEvent.click(screen.getByText("Custom"));
  return screen.getByLabelText("Sheet width");
}

function setField(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function save() {
  fireEvent.click(screen.getByRole("button", { name: /Save label settings/ }));
}

describe("custom label geometry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends the geometry as numbers, not as the strings the inputs hold", async () => {
    openCustomFormat();
    setField("Sheet width", "10");
    setField("Columns", "14");
    setField("Rows", "15");

    save();

    await waitFor(() => expect(updateLabelFormat).toHaveBeenCalledTimes(1));
    const sent = updateLabelFormat.mock.calls[0][0];
    expect(sent.sheet.width).toBe(10);
    expect(sent.grid).toEqual({ columns: 14, rows: 15 });
  });

  it.each([
    ["Sheet width", "-5"],
    ["Sheet height", "0"],
    ["Label width", "0"],
    ["Columns", "0"],
    ["Rows", "-1"],
  ])("refuses to save %s of %s", async (label, value) => {
    openCustomFormat();
    setField(label, value);

    save();

    await waitFor(() => {
      expect(screen.getByText("Must be a number greater than 0")).toBeInTheDocument();
    });
    expect(updateLabelFormat).not.toHaveBeenCalled();
  });

  it.each([
    ["Top margin", "-0.5"],
    ["Horizontal gap", "-1"],
  ])("refuses to save %s of %s", async (label, value) => {
    openCustomFormat();
    setField(label, value);

    save();

    await waitFor(() => {
      expect(screen.getByText("Must be a number, 0 or more")).toBeInTheDocument();
    });
    expect(updateLabelFormat).not.toHaveBeenCalled();
  });

  it("still allows a zero margin and a zero gap, which are ordinary", async () => {
    openCustomFormat();
    setField("Top margin", "0");
    setField("Vertical gap", "0");

    save();

    await waitFor(() => expect(updateLabelFormat).toHaveBeenCalledTimes(1));
  });

  it("refuses a blank geometry field rather than reading it as zero", async () => {
    openCustomFormat();
    setField("Left margin", "");

    save();

    await waitFor(() => {
      expect(screen.getByText("Must be a number, 0 or more")).toBeInTheDocument();
    });
    expect(updateLabelFormat).not.toHaveBeenCalled();
  });
});
