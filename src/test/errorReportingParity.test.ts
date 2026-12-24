import { describe, expect, it } from "vitest";
import * as server from "../../server/lib/error-reporting-rules";
import * as client from "@/lib/errorReportingRules";

/**
 * The browser copy src/lib/errorReportingRules.ts is a byte-for-byte mirror of
 * server/lib/error-reporting-rules.ts (production src/ code never imports from server/).
 * These cases fail the moment either copy drifts from the other.
 */

const SCRUBBED: [string, string][] = [
  [
    'Failed query: insert into "settings" ("value") values ($1)\nparams: {"resendApiKey":"re_abc"},+15551234567',
    'Failed query: insert into "settings" ("value") values ($1)',
  ],
  ["mail to jane.doe@example.com bounced", "mail to [email] bounced"],
  ["sign-in link for sam@localhost", "sign-in link for [email]"],
  ["no route to +1 (403) 555-0101", "no route to [number]"],
  ["token AbCdEfGhIjKlMnOpQrStUvWxYz012345 expired", "token [token] expired"],
  [
    'duplicate key value violates unique constraint "transaction_logs_organization_id_idx"',
    'duplicate key value violates unique constraint "transaction_logs_organization_id_idx"',
  ],
];

const DSNS: [string, boolean][] = [
  ["https://publickey@o0.ingest.sentry.io/1", true],
  ["http://key@sentry.internal:9000/prefix/2", true],
  ["not a dsn", false],
  ["ftp://publickey@sentry.example/1", false],
  ["https://sentry.example/1", false],
  ["https://publickey:secret@sentry.example/1", false],
  ["https://public-key@sentry.example/1", false],
  ["https://publickey@sentry.example/project", false],
  ["https://publickey@sentry.example/1?x=1", false],
  ["https://publickey@sentry.example/../1", false],
  ["https://publickey@sentry.example/prefix/./1", false],
  ["https://publickey@sentry.example/..prefix/my.proxy/1", true],
  [`https://publickey@sentry.example/${"1".repeat(300)}`, false],
];

describe("error reporting rules shared by the server and the browser", () => {
  it.each(SCRUBBED)("scrubs %j the same way on both sides", (input, expected) => {
    expect(server.scrubText(input)).toBe(expected);
    expect(client.scrubText(input)).toBe(expected);
  });

  it.each(DSNS)("judges the DSN %j the same way on both sides", (dsn, usable) => {
    expect(server.isUsableSentryDsn(dsn)).toBe(usable);
    expect(client.isUsableSentryDsn(dsn)).toBe(usable);
  });

  it("words the rule the same way on both sides", () => {
    expect(client.SENTRY_DSN_RULE).toBe(server.SENTRY_DSN_RULE);
  });
});

describe("what a server log line keeps of a failed query", () => {
  const failed = Object.assign(new Error("Failed query: select 1\nparams: someone@example.com"), {
    cause: Object.assign(new Error('duplicate key "someone@example.com"'), { code: "23505" }),
  });

  it.each([server, client])("drops bound values and keeps the database code", (rules) => {
    const line = rules.describeError(failed);
    expect(line).toContain("Failed query: select 1");
    expect(line).toContain("cause: 23505 duplicate key");
    expect(line).not.toContain("someone@example.com");
  });

  it("keeps the stack frames that follow the bound values", () => {
    const line = server.describeError(failed);
    expect(line).toMatch(/\n\s+at /);
    expect(line).not.toContain("someone@example.com");
  });

  it("does not print the fields of a cause that has no message", () => {
    const error = Object.assign(new Error("boom"), { cause: { detail: "secret" } });
    expect(server.describeError(error)).toContain("cause: (no message)");
  });

  it("scrubs a value that is not an Error", () => {
    expect(server.describeError("to jane@example.com")).toBe("to [email]");
  });
});
