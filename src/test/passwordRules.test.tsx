import { describe, expect, it } from "vitest";
import { meetsPasswordPolicy, PASSWORD_RULES } from "@/lib/passwordPolicy";
import { PasswordRules } from "@/components/auth/PasswordRules";
import { render, screen } from "@/test/render";

/** Only the rule rows carry this text, so a count finds the rendered rows. */
const rowCount = (text: string) =>
  screen.queryAllByText((_, element) => element?.tagName === "SPAN" && element.textContent === text)
    .length;

describe("PASSWORD_RULES", () => {
  it("agrees with the policy it displays", () => {
    for (const value of ["", "short1A", "alllowercase1", "ALLUPPERCASE1", "NoDigitsHere", "Valid1Password"]) {
      expect(PASSWORD_RULES.every((rule) => rule.met(value))).toBe(meetsPasswordPolicy(value));
    }
  });
});

describe("PasswordRules", () => {
  it("ticks off the rules the value already meets", () => {
    render(<PasswordRules value="abcdefghij" />);
    expect(rowCount("Not met: An uppercase letter")).toBe(1);
    expect(rowCount("Met: 10 or more characters")).toBe(1);
  });

  it("shows the length rule alone for sign-up", () => {
    render(<PasswordRules value="" lengthOnly />);
    expect(rowCount("Not met: 10 or more characters")).toBe(1);
    expect(rowCount("Not met: A number")).toBe(0);
  });
});
