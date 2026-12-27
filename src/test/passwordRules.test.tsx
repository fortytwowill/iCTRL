import { describe, expect, it } from "vitest";
import { PasswordRules } from "@/components/auth/PasswordRules";
import { render } from "@/test/render";

describe("PasswordRules", () => {
  it("ticks off the rules the value already meets", () => {
    const { container } = render(<PasswordRules value="abcdefghij" />);
    expect(container).toHaveTextContent("Not met: An uppercase letter");
    expect(container).toHaveTextContent("Met: 10 or more characters");
  });
});
