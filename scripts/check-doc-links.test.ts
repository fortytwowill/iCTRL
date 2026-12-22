// @vitest-environment node
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const script = path.resolve("scripts/check-doc-links.mjs");

it("reports dead links and accepts live ones", async () => {
  // IPv6 loopback, because the checker ignores localhost and 127.0.0.1.
  const server = createServer((req, res) => {
    res.statusCode = req.url === "/ok" || (req.url === "/get-only" && req.method === "GET") ? 200 : 404;
    res.end();
  });
  await new Promise<void>((done) => server.listen(0, "::1", done));
  const web = `http://[::1]:${(server.address() as { port: number }).port}`;
  const root = await mkdtemp(path.join(tmpdir(), "doc-links-"));
  try {
    await mkdir(path.join(root, "docs", "deep"), { recursive: true });
    await writeFile(path.join(root, "docs", "there.md"), "# There\n");
    await writeFile(
      path.join(root, "README.md"),
      [
        "# Héllo, World! `x` (a) & b",
        "## Dup",
        "## Dup",
        "[ok](#héllo-world-x-a--b) [ok](#dup-1) [ok](docs/there.md#any) [ok](/terms) [ok](mailto:a@b.c) [ok](#) [ok](tel:123) [ok](ftp://example.invalid/x)",
        `<a href="${web}/ok">ok</a> <a href="${web}/get-only">ok</a> <a href="http://localhost:1/x">ok</a>`,
        "`[code](no-code.md)`",
        "<!-- [comment](no-comment.md) -->",
        "[bad](#no-anchor) [bad](no-file.md) ![bad](no-image.png) [bad][ref]",
        `<img src="no-html.png"> <a href="${web}/gone">bad</a> https://nothing.invalid/bare`,
        "",
        "[ref]: no-ref.md",
      ].join("\n\n"),
    );
    await writeFile(path.join(root, "docs", "deep", "a.md"), "[ok](../there.md) [bad](there.md)\n");

    const child = spawn("bun", [script], { cwd: root });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const code = await new Promise((done) => child.on("close", done));

    const dead = [...output.matchAll(/^- (\S+) -> (\S+)/gm)].map((m) => `${m[1]} ${m[2]}`).sort();
    expect(dead).toEqual(
      [
        "README.md #no-anchor",
        "README.md no-file.md",
        "README.md no-image.png",
        "README.md no-ref.md",
        "README.md no-html.png",
        `README.md ${web}/gone`,
        "README.md https://nothing.invalid/bare",
        `docs/deep/a.md there.md`,
      ].sort(),
    );
    expect(code).toBe(1);
  } finally {
    server.close();
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);
