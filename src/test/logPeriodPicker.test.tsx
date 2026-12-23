import { describe, expect, it, vi, beforeEach } from "vitest";
import i18n from "i18next";
import { render, screen, fireEvent, waitFor } from "./render";
import { LogPeriodPicker } from "../components/common/LogPeriodPicker";
import { LogDateBounds, LogPeriod } from "../lib/logPeriod";

// Mock useMediaQuery to control responsive layout
const mockUseMediaQuery = vi.fn();
vi.mock("../hooks/useMediaQuery", () => ({
  useMediaQuery: (query: string) => mockUseMediaQuery(query),
}));

describe("LogPeriodPicker", () => {
  const mockOnChange = vi.fn();
  const mockOnRetry = vi.fn();
  const defaultProps = {
    value: undefined as LogPeriod | undefined,
    onChange: mockOnChange,
    bounds: { earliest: "2025-01-01T00:00:00Z", latest: "2026-12-31T23:59:59Z" } as LogDateBounds,
    isLoading: false,
    error: null,
    onRetry: mockOnRetry,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseMediaQuery.mockReturnValue(true); // Default to wide/desktop
  });

  it('renders trigger with "All dates" when no value', () => {
    render(<LogPeriodPicker {...defaultProps} />);
    expect(screen.getByText("Period: All dates")).toBeInTheDocument();
  });

  it("renders trigger with formatted range when value provided", () => {
    const value: LogPeriod = { startDate: "2026-03-15", endDate: "2026-03-20" };
    render(<LogPeriodPicker {...defaultProps} value={value} />);
    expect(screen.getByText(/Period: Mar 15, 2026 – Mar 20, 2026/)).toBeInTheDocument();
  });

  it("renders a single-day period once", () => {
    const value: LogPeriod = { startDate: "2026-12-12", endDate: "2026-12-12" };
    render(<LogPeriodPicker {...defaultProps} value={value} />);
    expect(screen.getByText("Period: Dec 12, 2026")).toBeInTheDocument();
  });

  it("opens dialog and shows availability banner", async () => {
    render(<LogPeriodPicker {...defaultProps} />);
    fireEvent.click(screen.getByText("Period: All dates"));
    await waitFor(() => {
      expect(screen.getByText("Choose period")).toBeInTheDocument();
      expect(screen.getByText(/Available records:/)).toBeInTheDocument();
    });
  });

  it("shows loading state and disables date inputs", async () => {
    render(<LogPeriodPicker {...defaultProps} isLoading={true} />);
    fireEvent.click(screen.getByText("Period: All dates"));
    await waitFor(() => {
      expect(screen.getByText("Loading available dates…")).toBeInTheDocument();
      expect(screen.getByLabelText("Start date")).toBeDisabled();
      expect(screen.getByLabelText("End date")).toBeDisabled();
    });
  });

  it("shows error state with Retry button", async () => {
    const error = new Error("Failed to fetch");
    render(<LogPeriodPicker {...defaultProps} error={error} />);
    fireEvent.click(screen.getByText("Period: All dates"));
    await waitFor(() => {
      expect(screen.getByText("Couldn't load available dates.")).toBeInTheDocument();
      expect(screen.getByText("Retry")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("Retry"));
    expect(mockOnRetry).toHaveBeenCalled();
  });

  it("shows empty state when no bounds", async () => {
    render(<LogPeriodPicker {...defaultProps} bounds={null} />);
    fireEvent.click(screen.getByText("Period: All dates"));
    await waitFor(() => {
      expect(screen.getByText("No logs available for the current filters.")).toBeInTheDocument();
    });
  });

  it("draft selection does not commit until Apply is clicked", async () => {
    render(<LogPeriodPicker {...defaultProps} />);
    fireEvent.click(screen.getByText("Period: All dates"));

    // The dialog is a Mantine Modal: it portals and transitions in, so its
    // contents are not in the document on the tick the trigger is clicked.
    const startInput = await screen.findByLabelText("Start date");
    const endInput = screen.getByLabelText("End date");
    fireEvent.change(startInput, { target: { value: "2026-01-01" } });
    fireEvent.change(endInput, { target: { value: "2026-01-31" } });

    // Click Cancel
    fireEvent.click(screen.getByText("Cancel"));

    // Trigger should still say All dates
    expect(screen.getByText("Period: All dates")).toBeInTheDocument();
    expect(mockOnChange).not.toHaveBeenCalled();
  });

  it("Apply commits both complete dates", async () => {
    render(<LogPeriodPicker {...defaultProps} />);
    fireEvent.click(screen.getByText("Period: All dates"));

    const startInput = await screen.findByLabelText("Start date");
    const endInput = screen.getByLabelText("End date");
    fireEvent.change(startInput, { target: { value: "2026-01-01" } });
    fireEvent.change(endInput, { target: { value: "2026-01-31" } });

    fireEvent.click(screen.getByText("Apply period"));

    expect(mockOnChange).toHaveBeenCalledWith({ startDate: "2026-01-01", endDate: "2026-01-31" });
  });

  it("shows a single-day period once in the calendar button", async () => {
    render(<LogPeriodPicker {...defaultProps} />);
    fireEvent.click(screen.getByText("Period: All dates"));

    const startInput = await screen.findByLabelText("Start date");
    const endInput = screen.getByLabelText("End date");
    fireEvent.change(startInput, { target: { value: "2026-12-13" } });
    fireEvent.change(endInput, { target: { value: "2026-12-13" } });

    // Mantine's default range label repeats the day ("December 13, 2026 –
    // December 13, 2026"); the calendar button must show it once instead.
    const calendarButton = screen.getByRole("button", { name: /Calendar/ });
    expect(calendarButton.textContent).toBe("Dec 13, 2026");

    // A multi-day range uses the same short style.
    fireEvent.change(endInput, { target: { value: "2026-12-20" } });
    await waitFor(() => {
      expect(calendarButton.textContent).toBe("Dec 13, 2026 – Dec 20, 2026");
    });
  });

  it.each([
    ["fr", "15 mars 2026 – 20 mars 2026", "13 déc. 2026 – 20 déc. 2026"],
    ["es", "15 mar 2026 – 20 mar 2026", "13 dic 2026 – 20 dic 2026"],
  ])("writes dates day-first in %s", async (language, triggerRange, fieldRange) => {
    await i18n.changeLanguage(language);
    try {
      render(<LogPeriodPicker {...defaultProps} value={{ startDate: "2026-03-15", endDate: "2026-03-20" }} />);
      const trigger = screen.getByText(i18n.t("logs.periodRange", { range: triggerRange }));
      fireEvent.click(trigger);
      fireEvent.change(await screen.findByLabelText(i18n.t("logs.startDate")), { target: { value: "2026-12-13" } });
      fireEvent.change(screen.getByLabelText(i18n.t("logs.endDate")), { target: { value: "2026-12-20" } });
      const field = screen.getByRole("button", { name: new RegExp(i18n.t("logs.calendar")) });
      await waitFor(() => expect(field.textContent).toBe(fieldRange));
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("same-day Apply works", async () => {
    render(<LogPeriodPicker {...defaultProps} />);
    fireEvent.click(screen.getByText("Period: All dates"));

    const startInput = await screen.findByLabelText("Start date");
    const endInput = screen.getByLabelText("End date");
    fireEvent.change(startInput, { target: { value: "2026-06-15" } });
    fireEvent.change(endInput, { target: { value: "2026-06-15" } });

    fireEvent.click(screen.getByText("Apply period"));

    expect(mockOnChange).toHaveBeenCalledWith({ startDate: "2026-06-15", endDate: "2026-06-15" });
  });

  it("reversed dates disable Apply with labelled error", async () => {
    render(<LogPeriodPicker {...defaultProps} />);
    fireEvent.click(screen.getByText("Period: All dates"));

    const startInput = await screen.findByLabelText("Start date");
    const endInput = screen.getByLabelText("End date");
    fireEvent.change(startInput, { target: { value: "2026-01-31" } });
    fireEvent.change(endInput, { target: { value: "2026-01-01" } });

    // Wait for live validation effect to update applyError
    await waitFor(() => {
      expect(screen.getByText("End date must be on or after start date.")).toBeInTheDocument();
    });
    // Query the button, not its label: jest-dom's toBeDisabled only walks up
    // through form elements, so a Mantine Button's inner <span> reports itself
    // as enabled no matter what the surrounding <button> is doing.
    expect(screen.getByRole("button", { name: "Apply period" })).toBeDisabled();
  });

  it("missing dates disable Apply", async () => {
    render(<LogPeriodPicker {...defaultProps} />);
    fireEvent.click(screen.getByText("Period: All dates"));

    expect(await screen.findByRole("button", { name: "Apply period" })).toBeDisabled();
  });

  it("All dates clears only the period", async () => {
    const value: LogPeriod = { startDate: "2026-01-01", endDate: "2026-01-31" };
    render(<LogPeriodPicker {...defaultProps} value={value} />);
    fireEvent.click(screen.getByText(/Period: Jan 1, 2026/));

    fireEvent.click(await screen.findByText("All dates"));

    expect(mockOnChange).toHaveBeenCalledWith(undefined);
  });

  it("jump controls are present and enabled when draft month exists", async () => {
    render(<LogPeriodPicker {...defaultProps} />);
    fireEvent.click(screen.getByText("Period: All dates"));

    // Set a date to initialize draftMonth
    const startInput = await screen.findByLabelText("Start date");
    fireEvent.change(startInput, { target: { value: "2026-01-01" } });

    // Verify jump controls are present
    expect(screen.getByText("Jump to month")).toBeInTheDocument();
    expect(screen.getByText("Jump to year")).toBeInTheDocument();

    // Dialog should still be open, no onChange called yet
    expect(screen.getByText("Choose period")).toBeInTheDocument();
    expect(mockOnChange).not.toHaveBeenCalled();
  });
});
describe("LogPeriodPicker jump controls and bounds", () => {
  const mockOnChange = vi.fn();
  const mockOnRetry = vi.fn();
  // A single day of logs: the narrowest possible data bounds, which is what
  // used to collapse the year jump to one option.
  const singleDayProps = {
    value: undefined as LogPeriod | undefined,
    onChange: mockOnChange,
    bounds: { earliest: "2026-06-15T12:00:00Z", latest: "2026-06-15T18:00:00Z" } as LogDateBounds,
    isLoading: false,
    error: null,
    onRetry: mockOnRetry,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseMediaQuery.mockReturnValue(true);
  });

  async function openPicker(props = singleDayProps) {
    render(<LogPeriodPicker {...props} />);
    fireEvent.click(screen.getByText("Period: All dates"));
    return await screen.findByLabelText("Start date");
  }

  // Mantine keeps a Select's options mounted inside a Popover whose dropdown
  // stays `display: none` in jsdom, so role queries hide them and clicking the
  // combobox never reveals them. The option's own click handler submits the
  // value regardless, so drive it directly.
  function jumpOptions(selectLabel: string) {
    const listbox = screen.getByRole("listbox", { name: selectLabel, hidden: true });
    return Array.from(listbox.querySelectorAll('[role="option"]')) as HTMLElement[];
  }

  function chooseOption(selectLabel: string, optionLabel: string) {
    const option = jumpOptions(selectLabel).find((o) => o.textContent === optionLabel);
    if (!option) throw new Error(`No "${optionLabel}" option in "${selectLabel}".`);
    fireEvent.click(option);
  }

  it("jumping to a shorter month clamps the day instead of overflowing", async () => {
    const startInput = await openPicker();
    fireEvent.change(startInput, { target: { value: "2026-01-31" } });

    chooseOption("Jump to month", "February");

    // Date.setMonth normalised 31 February to 3 March, so the select read March.
    expect(screen.getByRole("combobox", { name: "Jump to month" })).toHaveValue("February");
    expect(screen.getByRole("combobox", { name: "Jump to year" })).toHaveValue("2026");
  });

  it("follows a corrected start date instead of staying on the rejected one", async () => {
    const startInput = await openPicker();
    fireEvent.change(startInput, { target: { value: "0001-01-01" } });
    fireEvent.change(startInput, { target: { value: "2026-05-20" } });

    await waitFor(() => {
      expect(screen.getByRole("combobox", { name: "Jump to month" })).toHaveValue("May");
      expect(screen.getByRole("combobox", { name: "Jump to year" })).toHaveValue("2026");
    });
  });

  it("rejects an out-of-range typed date with an alert and disables Apply", async () => {
    const startInput = await openPicker();
    const endInput = screen.getByLabelText("End date");
    fireEvent.change(startInput, { target: { value: "0001-01-01" } });
    fireEvent.change(endInput, { target: { value: "2026-06-15" } });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/must be between/i);
    });
    expect(screen.getByRole("button", { name: "Apply period" })).toBeDisabled();
  });

  it("accepts an in-range date once the out-of-range one is corrected", async () => {
    const startInput = await openPicker();
    const endInput = screen.getByLabelText("End date");
    fireEvent.change(startInput, { target: { value: "0001-01-01" } });
    fireEvent.change(endInput, { target: { value: "2026-06-15" } });
    fireEvent.change(startInput, { target: { value: "2026-06-01" } });

    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply period" }));
    expect(mockOnChange).toHaveBeenCalledWith({ startDate: "2026-06-01", endDate: "2026-06-15" });
  });

  it("offers years on both sides of the data bounds in the year jump", async () => {
    const startInput = await openPicker();
    fireEvent.change(startInput, { target: { value: "2026-06-15" } });

    // With one day of logs the list used to be exactly ["2026"], so an earlier
    // year could not be reached from the jump at all.
    const offered = jumpOptions("Jump to year").map((o) => o.textContent);
    expect(offered).toContain("2021");
    expect(offered).toContain("2031");
  });

  it("jumps to an earlier year that the data bounds do not contain", async () => {
    const startInput = await openPicker();
    fireEvent.change(startInput, { target: { value: "2026-06-15" } });

    chooseOption("Jump to year", "2024");

    expect(screen.getByRole("combobox", { name: "Jump to year" })).toHaveValue("2024");
    expect(screen.getByRole("combobox", { name: "Jump to month" })).toHaveValue("June");
  });
});
