// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SmsModule from "./sms.js";

const settings: Record<string, Record<string, unknown>> = {};
const sendEmail =
  vi.fn<(message: { to: string; subject: string; text: string }, organizationId: string, config?: unknown) => Promise<void>>();
const sendSms = vi.fn<(config: unknown, to: string, body: string) => Promise<void>>();
let emailConfig: Record<string, unknown> = {};
const savedLanguages = new Map<string, "en" | "fr" | "es">();
/** Runs between the choice of recipients and the send. */
let duringLookup = () => {};
let adminLanguage: "en" | "fr" | "es" = "en";

/** The organisation's members, as the lower-cased addresses the recipient lookup returns. */
let members: string[] = [];

vi.mock("./account-language.js", () => ({
  memberLanguages: async () => {
    duringLookup();
    return savedLanguages;
  },
  organizationLanguage: async () => adminLanguage,
}));
vi.mock("../db/index.js", () => {
  const query: Record<string, unknown> = {};
  for (const step of ["select", "from", "innerJoin"]) query[step] = () => query;
  query.where = async () => members.map((email) => ({ email }));
  return {
    get accountDb() {
      return (this as { db?: unknown }).db;
    },
    db: query };
});

// The readers go through org-settings, which opens the database; here they read this map.
vi.mock("./org-settings.js", () => ({
  readSettingObject: async (_org: string, key: string) => settings[key] ?? {},
  asRecord: (v: unknown) => v,
}));
vi.mock("./email.js", () => ({
  readEmailConfig: async () => emailConfig,
  sendEmail: (...args: Parameters<typeof sendEmail>) => sendEmail(...args),
}));
vi.mock("./sms.js", async (importActual) => ({
  ...(await importActual<typeof SmsModule>()),
  sendSms: (config: unknown, to: string, body: string) => sendSms(config, to, body),
}));

import { sealSettingSecret } from "./setting-secrets.js";
import { deliverStockAlerts } from "./stock-alerts.js";

const SMS = {
  enabled: true,
  accountSid: "AC0123456789abcdef0123456789abcdef",
  authToken: "tok",
  fromNumber: "+15005550006",
  alertRecipients: ["+15551230001", "+15551230002"],
};

// An item going from 5 on hand to 0: one checkout line and one out-of-stock line.
const CHECKOUT = [
  {
    itemCode: "X-1",
    description: "Widget",
    before: { amount: 5, optimalInventory: 10, abcCurve: "C" },
    after: { amount: 0, optimalInventory: 10, abcCurve: "C" },
    movement: { kind: "checkout_recorded" as const, quantity: 5 },
  },
];

describe("deliverStockAlerts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(settings)) delete settings[key];
    settings.alerts = {
      out_of_stock: { email: true, sms: true },
      checkout_recorded: { email: false, sms: true },
    };
    settings.sms = { ...SMS };
    emailConfig = { enabled: true, alertRecipients: ["a@example.test", "b@example.test"] };
    members = ["a@example.test", "b@example.test"];
    sendEmail.mockResolvedValue();
    sendSms.mockResolvedValue();
  });

  it("sends each recipient their own message on each enabled channel", async () => {
    await deliverStockAlerts("org-1", "member-1", CHECKOUT);

    expect(sendEmail.mock.calls.map(([m]) => m.to)).toEqual(["a@example.test", "b@example.test"]);
    expect(sendEmail.mock.calls[0][0].subject).toBe("iCTRL alert: Out of stock: X-1 Widget");
    expect(sendSms.mock.calls.map(([, to]) => to)).toEqual(["+15551230001", "+15551230002"]);
    expect(sendSms.mock.calls[0][2]).toBe(
      "iCTRL alert\nCheckout: 5 x X-1 Widget (0 left)\nOut of stock: X-1 Widget",
    );
  });

  it("sends no email while email alerts are switched off, whatever recipients are stored", async () => {
    emailConfig = { enabled: false, alertRecipients: ["a@example.test"] };

    await deliverStockAlerts("org-1", "member-1", CHECKOUT);

    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendSms).toHaveBeenCalledTimes(2);
  });

  it("mails only the organization's members through the deployment's transport", async () => {
    emailConfig = { enabled: true, alertRecipients: ["A@example.test", "outside@example.test"] };

    await deliverStockAlerts("org-1", "member-1", CHECKOUT);

    expect(sendEmail.mock.calls.map(([m]) => m.to)).toEqual(["A@example.test"]);
  });

  it("mails every recipient when the organization sends with its own key", async () => {
    emailConfig = {
      enabled: true,
      resendApiKey: "re_own",
      alertRecipients: ["a@example.test", "outside@example.test"],
    };

    await deliverStockAlerts("org-1", "member-1", CHECKOUT);

    expect(sendEmail.mock.calls.map(([m]) => m.to)).toEqual(["a@example.test", "outside@example.test"]);
  });

  // Read again at the send, a removed key would move an outsider's mail to the deployment's account.
  it("sends with the key that allowed the recipients, even when it is removed meanwhile", async () => {
    emailConfig = { enabled: true, resendApiKey: "re_own", alertRecipients: ["outside@example.test"] };
    duringLookup = () => {
      emailConfig = { enabled: true, alertRecipients: ["outside@example.test"] };
    };
    try {
      await deliverStockAlerts("org-1", "member-1", CHECKOUT);
    } finally {
      duringLookup = () => {};
    }
    expect(sendEmail.mock.calls.map(([, , config]) => config)).toEqual([
      expect.objectContaining({ resendApiKey: "re_own" }),
    ]);
  });

  it("sends no SMS while Twilio is switched off", async () => {
    settings.sms = { ...SMS, enabled: false };

    await deliverStockAlerts("org-1", "member-1", CHECKOUT);

    expect(sendSms).not.toHaveBeenCalled();
    expect(sendEmail).toHaveBeenCalledTimes(2);
  });

  it("writes each email in the recipient's language, else the master admin's, and keeps SMS English", async () => {
    savedLanguages.set("a@example.test", "fr");
    adminLanguage = "es";
    try {
      await deliverStockAlerts("org-1", "member-1", CHECKOUT);
    } finally {
      savedLanguages.clear();
      adminLanguage = "en";
    }

    const sent = new Map(sendEmail.mock.calls.map(([m]) => [m.to, m.text]));
    expect(sent.get("a@example.test")).toContain("Rupture de stock : ");
    expect(sent.get("b@example.test")).toContain("Agotado: ");
    expect(sendSms.mock.calls[0][2]).toContain("Out of stock: ");
  });

  it("opens a sealed Twilio token to send, and still sends email when it cannot", async () => {
    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    settings.sms = { ...SMS, authToken: sealSettingSecret("org-1", "sms", "tw-sealed") };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await deliverStockAlerts("org-1", "member-1", CHECKOUT);
      expect(sendSms.mock.calls[0][0]).toMatchObject({ authToken: "tw-sealed" });

      vi.stubEnv("SETTINGS_ENCRYPTION_KEY", "");
      sendSms.mockClear();
      sendEmail.mockClear();
      await deliverStockAlerts("org-1", "member-1", CHECKOUT);
      expect(sendSms).not.toHaveBeenCalled();
      expect(sendEmail).toHaveBeenCalledTimes(2);
      expect(log).toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      log.mockRestore();
    }
  });

  it("keeps sending to the other recipients when one fails", async () => {
    sendEmail.mockRejectedValueOnce(new Error("mailbox full"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await deliverStockAlerts("org-1", "member-1", CHECKOUT);

    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(sendSms).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
});

// Any member's stock writes send alerts, and each message costs the organisation money.
describe("deliverStockAlerts limit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(settings)) delete settings[key];
    settings.alerts = { out_of_stock: { email: true, sms: true } };
    settings.sms = { ...SMS };
    emailConfig = { enabled: true, alertRecipients: ["a@example.test"] };
    sendEmail.mockResolvedValue();
    sendSms.mockResolvedValue();
  });

  it("leaves a quarter of the hour's messages to the other members", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < 70; i++) await deliverStockAlerts("one-noisy-member", "noisy", CHECKOUT);
    expect(sendEmail).toHaveBeenCalledTimes(45);
    await deliverStockAlerts("one-noisy-member", "quiet", CHECKOUT);
    expect(sendEmail).toHaveBeenCalledTimes(46);
    log.mockRestore();
  });

  it("stops at sixty messages an hour on each channel", async () => {
    for (let i = 0; i < 70; i++) await deliverStockAlerts("flooded-org", `member-${i % 2}`, CHECKOUT);

    expect(sendEmail).toHaveBeenCalledTimes(60);
    // Two numbers per alert, counted per message.
    expect(sendSms).toHaveBeenCalledTimes(60);

    await deliverStockAlerts("quiet-org", "member-1", CHECKOUT);
    expect(sendEmail).toHaveBeenCalledTimes(61);
  });
});
