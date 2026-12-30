// @vitest-environment node
import { expect, it } from "vitest";
import { passwordProblem } from "./password.js";

it.each([
  ["", "required"],
  ["Short1", "too_short"],
  ["alllowercase1", "too_simple"],
  ["ALLUPPERCASE1", "too_simple"],
  ["NoDigitsHere", "too_simple"],
  ["Tenchars12", null],
])("reads %j as %s", (password, problem) => {
  expect(passwordProblem(password)).toBe(problem);
});
