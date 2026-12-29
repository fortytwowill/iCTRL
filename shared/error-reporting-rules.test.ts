import { describe, expect, it } from "vitest";
import { describeError, isUsableSentryDsn, scrubText } from "./error-reporting-rules.js";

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

describe("error reporting rules", () => {
  it.each(SCRUBBED)("scrubs %j", (input, expected) => {
    expect(scrubText(input)).toBe(expected);
  });

  it.each(DSNS)("judges the DSN %j", (dsn, usable) => {
    expect(isUsableSentryDsn(dsn)).toBe(usable);
  });
});

describe("what a server log line keeps of a failed query", () => {
  const failed = Object.assign(new Error("Failed query: select 1\nparams: someone@example.com"), {
    cause: Object.assign(new Error('duplicate key "someone@example.com"'), { code: "23505" }),
  });

  it("drops bound values and keeps the database code", () => {
    const line = describeError(failed);
    expect(line).toContain("Failed query: select 1");
    expect(line).toContain("cause: 23505 duplicate key");
    expect(line).not.toContain("someone@example.com");
  });

  it("keeps the stack frames that follow the bound values", () => {
    const line = describeError(failed);
    expect(line).toMatch(/\n\s+at /);
    expect(line).not.toContain("someone@example.com");
  });

  it("does not print the fields of a cause that has no message", () => {
    const error = Object.assign(new Error("boom"), { cause: { detail: "secret" } });
    expect(describeError(error)).toContain("cause: (no message)");
  });

  it("scrubs a value that is not an Error", () => {
    expect(describeError("to jane@example.com")).toBe("to [email]");
  });
});

describe("a very long error text", () => {
  // The apostrophe is valid in an address, but ends what the address pattern can match.
  it("is scrubbed in a moment, not in time that grows with its square", () => {
    const started = performance.now();
    scrubText(`No recipients: ${"a".repeat(200_000)}'b@example.com`);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it("keeps no part of an address that the cut goes through", () => {
    expect(scrubText(`${"A1".repeat(4_990)} jane.doe.of.the.long.name@example.com`)).toBe("[token] ");
  });
});
