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

vi.mock("../db/index.js", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            const value = storedConfig();
            return value === null ? [] : [{ value }];
          },
        }),
      }),
    }),
  },
}));

vi.mock("../db/schema.js", () => ({ settings: {} }));

const MESSAGE = { to: "operator@example.com", subject: "Your link", text: "https://example/x" };

describe("sendEmail", () => {
  beforeEach(() => {
    vi.resetModules();
    sendMail.mockReset();
    createTransport.mockClear();
    storedConfig.mockReturnValue(null);
    delete process.env.SMTP_URL;
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    delete process.env.SMTP_URL;
  });

  it("throws when no transport is configured, rather than reporting success", async () => {
    const { sendEmail } = await import("./email.js");
    await expect(sendEmail(MESSAGE, "org-1")).rejects.toThrow(/not configured/i);
    expect(sendMail).not.toHaveBeenCalled();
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
