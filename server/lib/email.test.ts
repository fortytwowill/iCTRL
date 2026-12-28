// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The transport choice is security-relevant: a stored provider key must take
 * precedence over the development SMTP catcher, and a send with neither
 * configured must fail loudly rather than quietly succeeding. A sign-in link
 * that was never sent must not look like one that was.
 */

const sendMail = vi.fn();
const createTransport = vi.fn((_options?: unknown) => ({ sendMail }));

vi.mock("nodemailer", () => ({
  default: { createTransport: (options?: unknown) => createTransport(options) },
}));

const storedConfig = vi.fn<() => string | null>();
const ownerOfOrganization = vi.fn<() => string>();
const ownerRegisteredAt = vi.fn<() => Date>();
/** Counts organisation-settings lookups, so a path can assert it made none. */
const dbSelect = vi.fn();

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: {
    select: () => {
      dbSelect();
      return {
        from: () => ({
          where: () => ({
            limit: async () => {
              const value = storedConfig();
              return value === null ? [] : [{ value }];
            },
          }),
          // Only the owner lookup joins.
          innerJoin: () => ({
            where: () => ({
              orderBy: () => ({
                limit: async () => [{ id: ownerOfOrganization(), registeredAt: ownerRegisteredAt() }],
              }),
            }),
          }),
        }),
      };
    },
  },
}));

vi.mock("../db/schema.js", () => ({ settings: {}, member: {}, user: {} }));

const MESSAGE = { to: "operator@example.com", subject: "Your link", text: "https://example/x" };

describe("sendEmail", () => {
  beforeEach(() => {
    vi.resetModules();
    sendMail.mockReset();
    createTransport.mockClear();
    dbSelect.mockClear();
    storedConfig.mockReturnValue(null);
    ownerOfOrganization.mockReturnValue("owner-1");
    ownerRegisteredAt.mockReturnValue(new Date(0));
    delete process.env.SMTP_URL;
    delete process.env.RESEND_API_KEY;
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    delete process.env.SMTP_URL;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
  });

  it("counts the organisations of one owner against one daily share", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    vi.stubEnv("ORGANIZATION_MAIL_OWNER_DAILY_LIMIT", "1");
    const { sendEmail } = await import("./email.js");

    await sendEmail(MESSAGE, "org-1");
    await expect(sendEmail(MESSAGE, "org-2")).rejects.toThrow(/too many recent messages/i);

    ownerOfOrganization.mockReturnValue("owner-2");
    await sendEmail(MESSAGE, "org-3");
    expect(sendMail).toHaveBeenCalledTimes(2);
    vi.unstubAllEnvs();
  });

  it("leaves half of an owner's daily share to invitations, however many alerts are sent", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    vi.stubEnv("ORGANIZATION_MAIL_OWNER_DAILY_LIMIT", "4");
    const { sendEmail } = await import("./email.js");
    const sendAlert = (organizationId: string) => sendEmail(MESSAGE, organizationId, {});

    await sendAlert("org-1");
    await sendAlert("org-2");
    await expect(sendAlert("org-1")).rejects.toThrow(/too many recent messages/i);

    await sendEmail(MESSAGE, "org-1");
    await sendEmail(MESSAGE, "org-2");
    await expect(sendEmail(MESSAGE, "org-1")).rejects.toThrow(/too many recent messages/i);
    vi.unstubAllEnvs();
  });

  it("counts the organisations of new accounts against one share together", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    vi.stubEnv("ORGANIZATION_MAIL_OWNER_DAILY_LIMIT", "1");
    ownerRegisteredAt.mockReturnValue(new Date());
    const { sendEmail } = await import("./email.js");

    await sendEmail(MESSAGE, "org-1");
    ownerOfOrganization.mockReturnValue("owner-2");
    await expect(sendEmail(MESSAGE, "org-2")).rejects.toThrow(/too many recent messages/i);
    vi.unstubAllEnvs();
  });

  it("throws when no transport is configured, rather than reporting success", async () => {
    const { sendEmail } = await import("./email.js");
    await expect(sendEmail(MESSAGE, "org-1")).rejects.toThrow(/not configured/i);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it.each([
    ["SMTP_URL", "smtp://localhost:1025"],
    ["RESEND_API_KEY", "re_deployment"],
  ])("ignores a stored From on the deployment's %s transport", async (variable, value) => {
    process.env[variable] = value;
    process.env.EMAIL_FROM = "iCTRL <no-reply@ictrl.test>";
    storedConfig.mockReturnValue(JSON.stringify({ from: "Your Bank <security@bank.example>" }));
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    // Dynamic: DEFAULT_FROM reads EMAIL_FROM when the module loads.
    const { sendEmail } = await import("./email.js");

    await sendEmail(MESSAGE, "org-1");

    const sent =
      variable === "SMTP_URL"
        ? sendMail.mock.calls[0][0]
        : JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(sent.from).toBe("iCTRL <no-reply@ictrl.test>");
  });

  it("falls back to SMTP when no provider key is stored", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    const { sendEmail } = await import("./email.js");

    await sendEmail(MESSAGE, "org-1");

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: MESSAGE.to, subject: MESSAGE.subject });
  });

  it("bounds the SMTP send so a dead transport cannot hang sign-in", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    const { sendEmail } = await import("./email.js");

    await sendEmail(MESSAGE, "org-1");

    const options = createTransport.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options.connectionTimeout).toBeGreaterThan(0);
    expect(options.greetingTimeout).toBeGreaterThan(0);
    expect(options.socketTimeout).toBeGreaterThan(0);
  });

  it("prefers a stored Resend key over SMTP", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    storedConfig.mockReturnValue(JSON.stringify({ resendApiKey: "re_test", from: "Depot <d@x.test>" }));
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { sendEmail } = await import("./email.js");
    await sendEmail(MESSAGE, "org-1");

    expect(sendMail).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test");
    expect(JSON.parse(init.body as string).from).toBe("Depot <d@x.test>");
  });

  it("sends with the settings it is given, whatever is stored by then", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    const { sendEmail } = await import("./email.js");

    await sendEmail(MESSAGE, "org-1", { resendApiKey: "re_own" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("opens a sealed Resend key to send, and fails instead of falling back when it cannot", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    const { sealSettingSecret } = await import("./setting-secrets.js");
    storedConfig.mockReturnValue(
      JSON.stringify({ resendApiKey: sealSettingSecret("org-1", "email", "re_sealed") }),
    );
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    const { sendEmail } = await import("./email.js");

    await sendEmail(MESSAGE, "org-1");
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ Authorization: "Bearer re_sealed" });

    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", Buffer.alloc(32, 8).toString("base64"));
    await expect(sendEmail(MESSAGE, "org-1")).rejects.toThrow("cannot be read");
    vi.unstubAllEnvs();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("counts organization mail against the deployment's daily limit, but not account mail or an own key", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    vi.stubEnv("ORGANIZATION_MAIL_DAILY_LIMIT", "1");
    vi.stubGlobal("fetch", async () => new Response("{}"));
    const { sendAccountEmail, sendEmail } = await import("./email.js");
    try {
      await sendEmail(MESSAGE, "org-1");
      await expect(sendEmail(MESSAGE, "org-2")).rejects.toThrow("too many recent messages for organizations");
      expect(sendMail).toHaveBeenCalledTimes(1);

      await sendAccountEmail(MESSAGE);
      expect(sendMail).toHaveBeenCalledTimes(2);
      storedConfig.mockReturnValue(JSON.stringify({ resendApiKey: "re_own" }));
      await expect(sendEmail(MESSAGE, "org-2")).resolves.toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("does not leak the provider key or response body in its error", async () => {
    storedConfig.mockReturnValue(JSON.stringify({ resendApiKey: "re_secret_value" }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("domain not verified for re_secret_value", { status: 422 })),
    );

    const { sendEmail } = await import("./email.js");

    await expect(sendEmail(MESSAGE, "org-1")).rejects.toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining("re_secret_value"),
      }) as Error,
    );
  });

  it("ignores a malformed settings row instead of failing the send", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    storedConfig.mockReturnValue("{not json");
    const { sendEmail } = await import("./email.js");

    await sendEmail(MESSAGE, "org-1");

    expect(sendMail).toHaveBeenCalledTimes(1);
  });
});

/**
 * Account email — password reset and magic link — must never travel on a
 * tenant-supplied transport.
 *
 * It used to: an organisation was resolved from the
 * *recipient's* membership rows with an unordered `LIMIT 1`, then let that
 * organisation's stored Resend key carry the message. Any organisation
 * administrator could store their own Resend key — and any account can create
 * an organisation and become its administrator — so getting a victim into that
 * organisation was enough to have the victim's own password-reset link
 * delivered through an attacker-controlled Resend account, where the sent
 * message body is readable. The `from` header was tenant-supplied too.
 *
 * These messages are about the account, not about any organisation, so they now
 * use the deployment's own transport and the deployment's own `from`.
 */
describe("sendAccountEmail", () => {
  const FROM = "iCTRL <no-reply@ictrl.test>";

  beforeEach(() => {
    vi.resetModules();
    sendMail.mockReset();
    createTransport.mockClear();
    dbSelect.mockClear();
    storedConfig.mockReturnValue(null);
    ownerOfOrganization.mockReturnValue("owner-1");
    delete process.env.SMTP_URL;
    delete process.env.RESEND_API_KEY;
    process.env.EMAIL_FROM = FROM;
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    delete process.env.SMTP_URL;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
  });

  it("never uses a tenant's stored Resend key, even when one exists", async () => {
    // The regression test for the hijack: a stored key is present and SMTP is
    // available. The stored key must be ignored entirely.
    process.env.SMTP_URL = "smtp://localhost:1025";
    storedConfig.mockReturnValue(
      JSON.stringify({ resendApiKey: "re_attacker", from: "Payroll <hr@attacker.test>" }),
    );
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { sendAccountEmail } = await import("./email.js");
    await sendAccountEmail(MESSAGE);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendMail).toHaveBeenCalledTimes(1);
    // And the attacker's From header must not be adopted either.
    expect(sendMail.mock.calls[0][0]).toMatchObject({ from: FROM });
  });

  it("does not look up an organisation at all", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    const { sendAccountEmail } = await import("./email.js");

    await sendAccountEmail(MESSAGE);

    // No membership resolution, no settings read: nothing tenant-controlled
    // can influence how an account message is sent.
    expect(dbSelect).not.toHaveBeenCalled();
  });

  it("uses the deployment Resend key when one is set", async () => {
    process.env.RESEND_API_KEY = "re_deployment";
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { sendAccountEmail } = await import("./email.js");
    await sendAccountEmail(MESSAGE);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_deployment");
    expect(JSON.parse(init.body as string).from).toBe(FROM);
  });

  it("prefers the deployment Resend key over SMTP", async () => {
    process.env.RESEND_API_KEY = "re_deployment";
    process.env.SMTP_URL = "smtp://localhost:1025";
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { sendAccountEmail } = await import("./email.js");
    await sendAccountEmail(MESSAGE);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("falls back to SMTP when no deployment key is set", async () => {
    process.env.SMTP_URL = "smtp://localhost:1025";
    const { sendAccountEmail } = await import("./email.js");

    await sendAccountEmail(MESSAGE);

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: MESSAGE.to, from: FROM });
  });

  it("throws when the deployment has no transport, rather than reporting success", async () => {
    storedConfig.mockReturnValue(JSON.stringify({ resendApiKey: "re_tenant" }));
    const { sendAccountEmail } = await import("./email.js");

    // A stored tenant key is not a transport for this path, so this must still
    // fail: a sign-in link that was never sent must not look like one that was.
    await expect(sendAccountEmail(MESSAGE)).rejects.toThrow(/not configured/i);
    expect(sendMail).not.toHaveBeenCalled();
  });
});
