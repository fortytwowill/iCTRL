// @vitest-environment node
import { expect, it } from "vitest";
import { isEmailAddress, isUsableFromAddress } from "./contact.js";

it.each(["a@example.com", "first.last+tag@sub.example.ca"])("accepts the address %j", (value) => {
  expect(isEmailAddress(value)).toBe(true);
});

it.each(["", "a@example", "a b@example.com", "a@example.com, b@example.com", "A <a@example.com>"])(
  "refuses the address %j",
  (value) => {
    expect(isEmailAddress(value)).toBe(false);
  },
);

it.each(["a@example.com", "iCTRL <no-reply@example.com>"])("accepts the sender %j", (value) => {
  expect(isUsableFromAddress(value)).toBe(true);
});

it.each(["iCTRL", "iCTRL <nobody>", "A\r\nBcc: x@example.com <a@example.com>"])("refuses the sender %j", (value) => {
  expect(isUsableFromAddress(value)).toBe(false);
});

// Longer than any mail server accepts, RFC 5321.
it("refuses an address of more than 254 characters", () => {
  const address = (length: number) => `${"a".repeat(length - "@example.com".length)}@example.com`;
  expect(isEmailAddress(address(254))).toBe(true);
  expect(isEmailAddress(address(255))).toBe(false);
});
