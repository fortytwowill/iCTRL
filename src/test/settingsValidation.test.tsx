import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "./render";
import Settings from "@/pages/Settings";
import { EmailSettingsCard } from "@/components/settings/EmailSettingsCard";
import { isUsableFromAddress } from "@shared/contact";
import { DEFAULT_ABC_THRESHOLDS } from "@shared/stock";

/**
 * A threshold is the percentage of optimal inventory at which an item counts as low, so a
 * higher one flags sooner. The server enforces these rules too: see
 * server/routes/settings.validation.test.ts.
 */

const thresholdsQuery = {
  data: DEFAULT_ABC_THRESHOLDS as typeof DEFAULT_ABC_THRESHOLDS | undefined,
  isError: false,
  refetch: vi.fn(),
};
const updateThresholds = { mutate: vi.fn(), isPending: false };
const projectLabel = { data: "Projects", isLoading: false };
const updateProjectLabel = { mutate: vi.fn(), isPending: false };
const updateEmail = { mutate: vi.fn(), isPending: false };
const emailConfig = {
  hasResendApiKey: true,
  from: "",
  enabled: false,
  alertRecipients: [] as string[],
};

vi.mock("@/hooks/useOrgSettings", () => ({
  useABCThresholds: () => thresholdsQuery,
  useUpdateABCThresholds: () => updateThresholds,
  useProjectLabel: () => projectLabel,
  useUpdateProjectLabel: () => updateProjectLabel,
  useEmailSettings: () => ({ data: emailConfig, isLoading: false }),
  useUpdateEmailSettings: () => updateEmail,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ isAdmin: true }),
}));

// Reaches for the organisation's member list; not under test here.
vi.mock("@/components/UserManagement", () => ({ default: () => null }));

vi.mock("@mantine/notifications", () => ({
  notifications: { show: vi.fn() },
}));

/** The three threshold inputs, in A, B, C order (the Projects label is also a textbox). */
function thresholdInputs() {
  return screen.getAllByLabelText("Low stock threshold (%)");
}

function saveThresholdsButton() {
  return screen.getByRole("button", { name: /Save thresholds/ });
}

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
    expect(updateThresholds.mutate.mock.calls[0][0]).toEqual({ A: 8, B: 15, C: 20 });
  });

  it("shows what the server stored once a save is done", async () => {
    const { rerender } = render(<Settings />);
    fireEvent.change(thresholdInputs()[0], { target: { value: "8" } });
    fireEvent.click(saveThresholdsButton());

    Object.assign(thresholdsQuery, { data: { A: 9, B: 15, C: 20 } });
    try {
      act(() => updateThresholds.mutate.mock.calls[0][1].onSuccess());
      rerender(<Settings />);
      expect(thresholdInputs()[0]).toHaveValue("9%");
    } finally {
      Object.assign(thresholdsQuery, { data: DEFAULT_ABC_THRESHOLDS });
    }
  });

  it("offers a retry, not the default percentages, when they could not be loaded", () => {
    Object.assign(thresholdsQuery, { data: undefined, isError: true });
    try {
      render(<Settings />);
      expect(screen.queryAllByLabelText("Low stock threshold (%)")).toEqual([]);
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(thresholdsQuery.refetch).toHaveBeenCalledTimes(1);
    } finally {
      Object.assign(thresholdsQuery, { data: DEFAULT_ABC_THRESHOLDS, isError: false });
    }
  });
});

describe("the project label on the Management page", () => {
  it("follows the stored label until it is edited, so an untouched one cannot be saved", () => {
    const { rerender } = render(<Settings />);
    projectLabel.data = "Projets";
    try {
      rerender(<Settings />);
      expect(screen.getByDisplayValue("Projets")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    } finally {
      projectLabel.data = "Projects";
    }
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

  it("keeps what is being typed when the stored settings are fetched again", () => {
    const { rerender } = render(<EmailSettingsCard />);
    fireEvent.change(screen.getByLabelText("From address"), { target: { value: "new@example.test" } });

    Object.assign(emailConfig, { from: "stored@example.test", alertRecipients: ["ops@example.test"] });
    rerender(<EmailSettingsCard />);

    expect(screen.getByLabelText("From address")).toHaveValue("new@example.test");
    expect(screen.getByRole("button", { name: "Remove ops@example.test" })).toBeInTheDocument();
  });
});
