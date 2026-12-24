import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "./render";
import Settings, { describeThresholdProblem } from "@/pages/Settings";
import { EmailSettingsCard, isUsableFromAddress } from "@/components/settings/EmailSettingsCard";
import { DEFAULT_ABC_THRESHOLDS } from "@/types/inventory";

/**
 * Two findings on the Management page.
 *
 *  - The ABC threshold inputs declared `min={1} max={100}` and nothing else, so
 *    `A=90, B=50, C=5` saved happily although the three numbers are the
 *    percentage of optimal inventory at which `isLowStock` flags an item: a
 *    higher percentage flags sooner, so an inverted order made every A-class
 *    item read as low below 90% of optimal.
 *  - The From address was never validated, so `this is not an address <<>>` was
 *    stored and outbound mail only failed later, the next time a sign-in link
 *    was sent.
 *
 * Both rules are enforced on the server as well — see
 * server/routes/settings.validation.test.ts — because a disabled button is not
 * a validation.
 */

const updateThresholds = { mutate: vi.fn(), isPending: false };
const updateProjectLabel = { mutate: vi.fn(), isPending: false };
const updateEmail = { mutate: vi.fn(), isPending: false };
const emailConfig = {
  hasResendApiKey: true,
  from: "",
  enabled: false,
  alertRecipients: [] as string[],
};

vi.mock("@/hooks/useInventory", () => ({
  useABCThresholds: () => ({ data: DEFAULT_ABC_THRESHOLDS, isLoading: false }),
  useUpdateABCThresholds: () => updateThresholds,
  useProjectLabel: () => ({ data: "Projects", isLoading: false }),
  useUpdateProjectLabel: () => updateProjectLabel,
  useEmailSettings: () => ({ data: emailConfig, isLoading: false }),
  useUpdateEmailSettings: () => updateEmail,
}));

vi.mock("@/hooks/useCanWrite", () => ({
  useCanAdministerOrg: () => ({ canAdminister: true }),
}));

// Reaches for the organisation's member list; not under test here.
vi.mock("@/components/UserManagement", () => ({ default: () => null }));

vi.mock("@mantine/notifications", () => ({
  notifications: { show: vi.fn() },
}));

/** The three threshold inputs, in A, B, C order (the Projects label is also a textbox). */
function thresholdInputs() {
  return screen.getAllByLabelText("Low Stock Threshold (%)");
}

function saveThresholdsButton() {
  return screen.getByRole("button", { name: /Save Thresholds/ });
}

describe("describeThresholdProblem", () => {
  it("accepts the shipped defaults", () => {
    expect(describeThresholdProblem(DEFAULT_ABC_THRESHOLDS)).toBeNull();
  });

  it("accepts three equal percentages as one deliberate policy", () => {
    expect(describeThresholdProblem({ A: 12, B: 12, C: 12 })).toBeNull();
  });

  it("names the ordering rule when A sits above B", () => {
    const problem = describeThresholdProblem({ A: 90, B: 50, C: 5 });
    expect(problem).toMatch(/A/);
    expect(problem).toMatch(/B/);
  });

  it("names the ordering rule when B sits above C", () => {
    expect(describeThresholdProblem({ A: 10, B: 40, C: 20 })).toMatch(/C/);
  });

  it.each([
    [{ A: 500, B: -20, C: 0 }],
    [{ A: 0, B: 15, C: 20 }],
    [{ A: 10, B: 15, C: 101 }],
    [{ A: Number.NaN, B: 15, C: 20 }],
  ])("rejects out-of-range thresholds %j", (thresholds) => {
    expect(describeThresholdProblem(thresholds)).toMatch(/between 1% and 100%/);
  });
});

describe("ABC thresholds on the Management page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuses to save an inverted ordering and says so", async () => {
    render(<Settings />);
    const [a, b, c] = thresholdInputs();

    fireEvent.change(a, { target: { value: "90" } });
    fireEvent.change(b, { target: { value: "50" } });
    fireEvent.change(c, { target: { value: "5" } });

    await waitFor(() => {
      expect(saveThresholdsButton()).toBeDisabled();
    });
    expect(screen.getByText(/must not be higher than/)).toBeInTheDocument();

    fireEvent.click(saveThresholdsButton());
    expect(updateThresholds.mutate).not.toHaveBeenCalled();
  });

  it("still saves a valid ordering", async () => {
    render(<Settings />);
    const [a] = thresholdInputs();

    fireEvent.change(a, { target: { value: "8" } });
    fireEvent.click(saveThresholdsButton());

    await waitFor(() => expect(updateThresholds.mutate).toHaveBeenCalledTimes(1));
    expect(updateThresholds.mutate).toHaveBeenCalledWith({ A: 8, B: 15, C: 20 });
  });
});

describe("isUsableFromAddress", () => {
  it.each(["no-reply@example.test", "iCTRL <no-reply@example.test>", "  no-reply@example.test  "])(
    "accepts %j",
    (value) => {
      expect(isUsableFromAddress(value)).toBe(true);
    },
  );

  it.each([
    "this is not an address <<>>",
    "no-reply",
    "iCTRL <no-reply@>",
    "<a@b.test> trailing",
    "a@b.test, c@d.test",
    "iCTRL\r\nBcc: x@evil.test <a@b.test>",
    "iCTRL\n<a@b.test>",
    "iCTRL\u2028 <a@b.test>",
  ])("rejects %j", (value) => {
    expect(isUsableFromAddress(value)).toBe(false);
  });
});

describe("the From address field", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(emailConfig, { from: "", enabled: false, alertRecipients: [] });
  });

  function fromInput() {
    return screen.getByLabelText("From address");
  }

  function saveButton() {
    return screen.getByRole("button", { name: /Save/ });
  }

  it("refuses to save an address no provider would accept", async () => {
    render(<EmailSettingsCard />);

    fireEvent.change(fromInput(), { target: { value: "this is not an address <<>>" } });

    await waitFor(() => expect(saveButton()).toBeDisabled());
    expect(screen.getByText(/must be an email address/i)).toBeInTheDocument();

    fireEvent.click(saveButton());
    expect(updateEmail.mutate).not.toHaveBeenCalled();
  });

  it("saves a display name with an address in angle brackets", async () => {
    render(<EmailSettingsCard />);

    fireEvent.change(fromInput(), { target: { value: "iCTRL <no-reply@example.test>" } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateEmail.mutate).toHaveBeenCalledTimes(1));
    expect(updateEmail.mutate.mock.calls[0][0]).toEqual({
      from: "iCTRL <no-reply@example.test>",
    });
  });
});

describe("email alerts: the switch and the recipient list", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(emailConfig, { from: "", enabled: false, alertRecipients: [] });
  });

  const saveButton = () => screen.getByRole("button", { name: /Save/ });
  const alertsSwitch = () => screen.getByRole("switch", { name: /Send email alerts/ });
  const recipientInput = () => screen.getByLabelText("Alert email recipients");
  const addRecipient = (address: string) => {
    fireEvent.change(recipientInput(), { target: { value: address } });
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));
  };

  it("will not turn alerts on while the list is empty, and says why", async () => {
    render(<EmailSettingsCard />);

    fireEvent.click(alertsSwitch());

    await waitFor(() => expect(saveButton()).toBeDisabled());
    expect(screen.getByText(/Add at least one alert recipient/)).toBeInTheDocument();
  });

  it("saves the switch together with every address added to the list", async () => {
    render(<EmailSettingsCard />);

    addRecipient("ops@example.test");
    addRecipient("dev@example.test");
    fireEvent.click(alertsSwitch());
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateEmail.mutate).toHaveBeenCalledTimes(1));
    expect(updateEmail.mutate.mock.calls[0][0]).toEqual({
      enabled: true,
      alertRecipients: ["ops@example.test", "dev@example.test"],
    });
  });

  it("holds Save while an address is typed but not yet added", async () => {
    render(<EmailSettingsCard />);

    fireEvent.change(recipientInput(), { target: { value: "ops@example.test" } });

    await waitFor(() => expect(saveButton()).toBeDisabled());
  });

  it("saves the list without the address that was removed", async () => {
    emailConfig.alertRecipients = ["ops@example.test", "dev@example.test"];
    render(<EmailSettingsCard />);

    fireEvent.click(screen.getByRole("button", { name: "Remove ops@example.test" }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateEmail.mutate).toHaveBeenCalledTimes(1));
    expect(updateEmail.mutate.mock.calls[0][0]).toEqual({ alertRecipients: ["dev@example.test"] });
  });
});
