// Checks the links in README.md and docs/**/*.md. Run with Bun: it provides the
// Markdown parser and HTMLRewriter, so no parser packages are needed.
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";

const TIMEOUT_MS = 15_000;
const markdownOptions = { autolinks: true };

const ignored = [
  /^(?!https?:)[a-z][a-z0-9+.-]+:/i, // mailto:, tel:, data: and other non-web schemes
  /^https?:\/\/<.*>$/,
  /^http:\/\/localhost(:\d+)?(\/.*)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?\/.*$/,
  /^\/.*$/, // App routes such as /terms, not files
];

// GitHub's heading anchor. Bun's own heading ids drop accented letters.
const slug = (text) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replaceAll(" ", "-");

const decode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

function parse(markdown) {
  const links = new Set();
  const anchors = new Set();
  const seen = new Map();

  Bun.markdown.render(
    markdown,
    {
      heading: (text) => {
        const base = slug(text);
        const count = seen.get(base) ?? 0;
        seen.set(base, count + 1);
        anchors.add(count ? `${base}-${count}` : base);
        return "";
      },
    },
    markdownOptions,
  );

  // Reading the rendered HTML covers Markdown and raw HTML links alike, and
  // skips code blocks and comments.
  const collect = (attribute) => ({
    element: (element) => {
      links.add(element.getAttribute(attribute).replaceAll("&amp;", "&"));
    },
  });
  // Given a string, transform() runs the handlers before it returns; its result is not needed.
  new HTMLRewriter()
    .on("[href]", collect("href"))
    .on("[src]", collect("src"))
    .on("[id]", { element: (element) => void anchors.add(element.getAttribute("id")) })
    .on("a[name]", { element: (element) => void anchors.add(element.getAttribute("name")) })
    .transform(Bun.markdown.html(markdown, markdownOptions));

  return { links, anchors };
}

async function reachable(url) {
  let status = "no response";
  // Some servers refuse HEAD, so a failure is retried with GET.
  for (const method of ["HEAD", "GET"]) {
    try {
      const response = await fetch(url, { method, signal: AbortSignal.timeout(TIMEOUT_MS) });
      await response.body?.cancel();
      if (response.ok) return null;
      status = response.status;
    } catch {
      status = "no response";
    }
  }
  return status;
}

/** Returns why a link is dead, or null when it is fine. */
async function deadReason(link, directory, anchors) {
  if (link === "#" || ignored.some((pattern) => pattern.test(link))) return null;
  if (link.startsWith("#")) return anchors.has(decode(link.slice(1))) ? null : "no such heading";
  if (/^https?:\/\//i.test(link)) return reachable(link);
  const file = decode(link.split(/[?#]/)[0]);
  return existsSync(path.resolve(directory, file)) ? null : "no such file";
}

async function collectMarkdownFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectMarkdownFiles(fullPath)));
    } else if (
      entry.isFile() &&
      entry.name.toLowerCase().endsWith(".md") &&
      !entry.name.startsWith("._") // macOS metadata files on non-Apple volumes
    ) {
      files.push(fullPath);
    }
  }
  return files;
}

const root = process.cwd();
const targets = [
  path.join(root, "README.md"),
  ...(await collectMarkdownFiles(path.join(root, "docs"))),
];
const failures = [];

for (const filePath of targets) {
  const { links, anchors } = parse(await fs.readFile(filePath, "utf8"));
  const results = await Promise.all(
    [...links].map(async (link) => ({
      link,
      reason: await deadReason(link, path.dirname(filePath), anchors),
    })),
  );
  for (const { link, reason } of results) {
    if (reason !== null) failures.push(`- ${path.relative(root, filePath)} -> ${link} (${reason})`);
  }
}

if (failures.length > 0) {
  console.error(`Dead links found:\n${failures.join("\n")}`);
  process.exit(1);
}
console.log(`Checked links in ${targets.length} markdown files. No dead links found.`);
