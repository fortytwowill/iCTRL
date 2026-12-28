import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, render } from "./render";
import { ErrorReportingBridge } from "@/components/ErrorReportingBridge";

/** Nothing tells an open tab that the master admin changed the address, so it has to ask. */
const setErrorReportingDsn = vi.fn((_dsn: string) => Promise.resolve());
let stored = "https://publickey@o0.ingest.sentry.io/1";

vi.mock("@/lib/errorReporting", () => ({ setErrorReportingDsn: (dsn: string) => setErrorReportingDsn(dsn) }));
vi.mock("@/lib/api", () => ({ request: async () => ({ dsn: stored }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentOrg: { id: "org-1" } }) }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("stops reporting in an open tab within minutes of the address being removed", async () => {
  render(<ErrorReportingBridge />);
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(setErrorReportingDsn).toHaveBeenLastCalledWith(stored);

  stored = "";
  await act(() => vi.advanceTimersByTimeAsync(5 * 60_000 + 100));
  expect(setErrorReportingDsn).toHaveBeenLastCalledWith("");
});
