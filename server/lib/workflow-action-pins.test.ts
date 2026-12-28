// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// A third party can move a tag to new code; a commit SHA cannot be moved.
describe("GitHub workflows", () => {
  it("pin every third-party action to a commit", () => {
    const unpinned = readdirSync(".github/workflows")
      .flatMap((file) => [...readFileSync(`.github/workflows/${file}`, "utf8").matchAll(/^\s*(?:- )?uses:\s*(\S+)/gm)])
      .map((match) => match[1])
      .filter((use) => !/^(actions\/|\.\/)/.test(use) && !/@[0-9a-f]{40}$/.test(use));
    expect(unpinned).toEqual([]);
  });

  // Dependency code runs in these jobs, and the default token may be able to write.
  it.each(readdirSync(".github/workflows"))("gives the jobs of %s a read-only token and keeps it off the disk", (file) => {
    const workflow = readFileSync(`.github/workflows/${file}`, "utf8");

    expect(workflow).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    expect(workflow).not.toMatch(/^ *[\w-]+: write$/m);
    expect(workflow.match(/persist-credentials: false/g)).toHaveLength(workflow.match(/actions\/checkout@/g)!.length);
  });
});
