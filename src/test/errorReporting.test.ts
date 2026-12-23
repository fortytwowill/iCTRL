import { describe, expect, it, vi } from "vitest";
import { reportCaughtError, setErrorReportingDsn } from "@/lib/errorReporting";

const captured: unknown[] = [];

vi.mock("@sentry/browser", () => ({
  BrowserClient: class {
    init() {}
  },
  Scope: class {
    setClient() {}
    captureException(error: unknown) {
      captured.push(error);
    }
  },
  defaultStackParser: [],
  makeFetchTransport: () => ({}),
}));

const fail = (error: unknown) => window.dispatchEvent(new ErrorEvent("error", { error }));

describe("the browser error reporter", () => {
  it("reports only while the organisation has a DSN", async () => {
    // The listener exists only once a DSN has started: an error before that has nowhere to go.
    await setErrorReportingDsn("https://publickey@o0.ingest.sentry.io/1");
    const reported = new Error("with a DSN");
    fail(reported);
    fail("a thrown string");
    expect(captured).toEqual([reported]);

    await setErrorReportingDsn("");
    fail(new Error("after the DSN was cleared"));
    expect(captured).toEqual([reported]);
  });

  it("reports an error a boundary hands over", async () => {
    await setErrorReportingDsn("https://publickey@o0.ingest.sentry.io/1");
    const caught = new Error("caught by the boundary");
    reportCaughtError(caught);
    expect(captured[captured.length - 1]).toBe(caught);

    const before = captured.length;
    reportCaughtError("a string");
    expect(captured).toHaveLength(before);
  });
});
