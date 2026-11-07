import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "./render";
import ProfileSettings from "@/pages/ProfileSettings";
import type { LabelFormatConfig } from "@/contexts/AuthContext";

/**
 * Two findings on the Profile Settings page.
 *
 *  - The "Notification Preferences" card held two switches with no handler and
 *    no request: they flipped, and the old value came back on reload. Nothing in
 *    the product stores a notification preference, and there is no scheduler or
 *    consumer for low-stock alerts or scheduled reports, so the controls were
 *    removed rather than left advertising a feature that does not exist.
 *  - The twelve custom label-geometry inputs are text inputs, so each one handed
 *    the form a string and the form passed it straight to the server:
 *    `{"sheet":{"width":"10","height":11},"grid":{"columns":"14","rows":"15"}}`,
 *    with `-5` and `0` accepted as readily. The rules asserted here are the ones
 *    `labelFormatSchema` in src/contexts/AuthContext.tsx and
 *    `PATCH /api/auth/profile` apply, so all three agree.
 */

const updateLabelFormat = vi.fn(async (_format: LabelFormatConfig) => ({ error: null }));
const updateProfileName = vi.fn(async () => ({ error: null }));
const changePassword = vi.fn(async () => ({ error: null }));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    profile: { id: "p-1", userId: "u-1", displayName: "Ada", labelFormat: null, isPlatformAdmin: false },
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

/** Opens the custom-format panel, which is where the geometry inputs live. */
function openCustomFormat() {
  render(<ProfileSettings />);
  fireEvent.click(screen.getByText("Custom"));
  return screen.getByLabelText("Sheet Width");
}

function setField(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function save() {
  fireEvent.click(screen.getByRole("button", { name: /Save Label Settings/ }));
}

describe("Profile Settings notification preferences", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("no longer advertises alerts the product cannot send", () => {
    render(<ProfileSettings />);

    expect(screen.queryByText("Low Stock Alerts")).toBeNull();
    expect(screen.queryByText("Scheduled Reports")).toBeNull();
    expect(screen.queryByText("Notification Preferences")).toBeNull();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
  });
});

describe("custom label geometry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends the geometry as numbers, not as the strings the inputs hold", async () => {
    openCustomFormat();
    setField("Sheet Width", "10");
    setField("Columns", "14");
    setField("Rows", "15");

    save();

    await waitFor(() => expect(updateLabelFormat).toHaveBeenCalledTimes(1));
    const sent = updateLabelFormat.mock.calls[0][0];
    expect(sent.sheet.width).toBe(10);
    expect(sent.grid).toEqual({ columns: 14, rows: 15 });
    expect(typeof sent.sheet.width).toBe("number");
    expect(typeof sent.grid.columns).toBe("number");
  });

  it.each([
    ["Sheet Width", "-5"],
    ["Sheet Height", "0"],
    ["Label Width", "0"],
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
    ["Top Margin", "-0.5"],
    ["Horizontal Gap", "-1"],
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
    setField("Top Margin", "0");
    setField("Vertical Gap", "0");

    save();

    await waitFor(() => expect(updateLabelFormat).toHaveBeenCalledTimes(1));
  });

  it("refuses a blank geometry field rather than reading it as zero", async () => {
    openCustomFormat();
    setField("Left Margin", "");

    save();

    await waitFor(() => {
      expect(screen.getByText("Must be a number, 0 or more")).toBeInTheDocument();
    });
    expect(updateLabelFormat).not.toHaveBeenCalled();
  });
});
