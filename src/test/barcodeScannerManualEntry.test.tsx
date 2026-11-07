import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "./render";
import { BarcodeScanner } from "@/components/scanner/BarcodeScanner";

/**
 * A device whose camera is denied, missing or already in use used to leave the
 * operator with nothing to type into: the manual-entry form rendered only when
 * `useCamera` was false, and the camera-error panel's "Use Manual Entry" button
 * was the only thing that set it. On a kiosk or a shared tablet where the
 * permission prompt had been dismissed once, the scanner page was a dead panel.
 *
 * The form now renders alongside the error panel, which keeps saying why the
 * camera is not running.
 */

const START_FAILURE = new Error("NotAllowedError: Permission denied");

vi.mock("html5-qrcode", () => ({
  Html5Qrcode: class {
    start() {
      return Promise.reject(START_FAILURE);
    }
    stop() {
      return Promise.resolve();
    }
    clear() {}
  },
  // Only the identity of each entry matters here; the component passes them
  // straight through to the constructor it never gets to use.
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

// Mutable so one test can hand the component a catalogue to suggest from.
const items: { item_code: string; vendor_code: string | null; description: string }[] = [];

vi.mock("@/hooks/useInventory", () => ({
  useItems: () => ({ data: items, isLoading: false }),
}));

describe("BarcodeScanner with no usable camera", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The component logs the rejection; it is expected here and would
    // otherwise be noise in the run.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("offers manual entry as soon as the camera fails", async () => {
    const onScan = vi.fn();
    render(<BarcodeScanner onScan={onScan} isActive />);

    await waitFor(() => {
      expect(screen.getByText("Camera access denied or unavailable")).toBeInTheDocument();
    });

    // No click on "Use Manual Entry" first: that button was the only way in.
    const input = screen.getByPlaceholderText("Scan or enter code...");
    fireEvent.change(input, { target: { value: "FST-0041" } });
    fireEvent.submit(input.closest("form")!);

    expect(onScan).toHaveBeenCalledWith("FST-0041");
  });

  it("still lets the error panel switch the mode over explicitly", async () => {
    render(<BarcodeScanner onScan={vi.fn()} isActive />);

    const button = await screen.findByRole("button", { name: "Use Manual Entry" });
    fireEvent.click(button);

    await waitFor(() => {
      expect(
        screen.queryByText("Camera access denied or unavailable"),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByPlaceholderText("Scan or enter code...")).toBeInTheDocument();
  });

  /**
   * The suggestion list used to be a hand-rolled absolutely positioned <ul>
   * inside the card, and Mantine's Card sets `overflow: hidden`, so every
   * suggestion past the card's bottom edge was clipped away. A portalled
   * dropdown cannot be clipped by any ancestor, so assert it leaves the
   * component's own container.
   */
  it("renders the suggestions outside the component's container, where no card can clip them", async () => {
    items.push({ item_code: "FST-0041", vendor_code: "ACME-9", description: "Hex bolt M10x60" });
    try {
      const { container } = render(<BarcodeScanner onScan={vi.fn()} isActive />);

      const input = await screen.findByPlaceholderText("Scan or enter code...");
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: "FST" } });

      // `hidden: true` because floating-ui cannot measure anything in jsdom, so
      // Mantine leaves the positioned dropdown `display: none` and the default
      // query, which walks the accessibility tree, would never see it.
      const option = await screen.findByRole("option", { name: /FST-0041/, hidden: true });
      expect(container).not.toContainElement(option);
    } finally {
      items.length = 0;
    }
  });
});
