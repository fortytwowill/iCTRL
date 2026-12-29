// Renders the brand artwork from the mark in src/components/common/BrandMark.tsx: the SVG and
// PNG favicons, the apple-touch icon, the README logo (light and dark) and the social preview
// banner. The component is the only drawing; every file written here is a render of it. Run
// from anywhere:
//
//   bun scripts/generate-brand-assets.mjs
//
// It needs the Playwright browser (`bun --bun playwright install chromium`). The banner's
// typeface is the app's own, read from node_modules, so the render needs no network.

import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { BRAND_NAVY, BRAND_ORANGE, BrandMark } from "../src/components/common/BrandMark.tsx";

// Wordmark gradient: the two stops of BRAND_GRADIENT in src/theme.ts as hex. The dark README
// variant lifts the blue so it keeps contrast on a dark background.
const WORD_BLUE = "#168CF3";
const WORD_BLUE_DARK = "#5AADF6";
const WORD_ORANGE = "#F6821E";
const XMLNS = 'xmlns="http://www.w3.org/2000/svg"';

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = join(root, "public");
const assetsDir = join(root, ".github/assets");
mkdirSync(assetsDir, { recursive: true });

const markup = renderToStaticMarkup(BrandMark({ size: 512 }));
if (!markup.includes('viewBox="0 0 512 512"')) {
  throw new Error("BrandMark is no longer drawn on the 512 grid; the lockup and the banner assume it.");
}
// The tile and its drawing, without the wrapper the app needs.
const art = markup.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
const tile = `<svg ${XMLNS} viewBox="0 0 512 512" role="img" aria-label="iCTRL">${art}</svg>`;

// "iCTRL" in Allo Bold as outlines on the lockup grid: font size 300, baseline 362, ink from
// x 572 (a gap of 60 after the 512-wide tile) to x 1361. Outlines, because GitHub has no Allo
// font and would draw live text in a fallback face.
const WORDMARK = readFileSync(new URL("./ictrl-wordmark-path.txt", import.meta.url), "utf8").trim();

const lockupArt = (blue) =>
  `${art}<defs>` +
  `<linearGradient id="word" gradientUnits="userSpaceOnUse" x1="572" y1="236" x2="1361" y2="276">` +
  `<stop offset="0" stop-color="${blue}"/><stop offset="1" stop-color="${WORD_ORANGE}"/>` +
  `</linearGradient></defs><path d="${WORDMARK}" fill="url(#word)"/>`;
const logo = (blue) =>
  `<svg ${XMLNS} viewBox="0 0 1369 512" role="img" aria-label="iCTRL">${lockupArt(blue)}</svg>`;

// 1600 x 800 banner, the GitHub social preview: the generated scene shows on the right and a
// scrim in the page surface colour keeps the left clear for the lockup and the headline. The
// scene is .github/assets/ictrl-banner-scene.webp, made with gpt-image-2 from the prompt beside
// it. It is 3:2, so a quarter of its height is cropped: mostly from the bottom, to keep the head.
const SURFACE = "#F5F7FB";
const scene = readFileSync(join(assetsDir, "ictrl-banner-scene.webp")).toString("base64");
const allo = readFileSync(
  join(root, "node_modules/allo-font/fonts/webfonts/AlloVariableFriendly.woff2"),
).toString("base64");
const banner = `<!doctype html><html><head><meta charset="utf-8">
<style>
  @font-face { font-family: "Allo"; font-weight: 100 900; src: url(data:font/woff2;base64,${allo}) format("woff2"); }
  html, body { margin: 0; }
  body { width: 1600px; height: 800px; position: relative; overflow: hidden; }
  img, svg { position: absolute; left: 0; top: 0; width: 1600px; height: 800px; }
  img { object-fit: cover; object-position: 50% 12%; }
</style></head><body>
<img src="data:image/webp;base64,${scene}" alt="">
<svg ${XMLNS} viewBox="0 0 1600 800" font-family="Allo, sans-serif">
  <defs>
    <linearGradient id="scrim" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1600" y2="0">
      <stop offset="0.46" stop-color="${SURFACE}"/>
      <stop offset="0.62" stop-color="${SURFACE}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="1600" height="800" fill="url(#scrim)"/>
  <g transform="translate(110 150) scale(0.4)">${lockupArt(WORD_BLUE)}</g>
  <rect x="110" y="400" width="96" height="6" rx="3" fill="${BRAND_ORANGE}"/>
  <g font-size="56" font-weight="700" fill="${BRAND_NAVY}">
    <text x="110" y="484">Inventory control</text>
    <text x="110" y="550">on your own servers.</text>
  </g>
  <g font-size="26" fill="#475569">
    <text x="110" y="626">Items, locations, scanning, stock alerts</text>
    <text x="110" y="662">and a full transaction log. Open source.</text>
  </g>
</svg></body></html>`;

const written = (file) => console.log("  ✓", file);
const write = (file, text) => {
  writeFileSync(file, `${text}\n`);
  written(file);
};
write(join(publicDir, "favicon.svg"), tile);
write(join(assetsDir, "ictrl-logo.svg"), logo(WORD_BLUE));
write(join(assetsDir, "ictrl-logo-dark.svg"), logo(WORD_BLUE_DARK));

const browser = await chromium.launch();
try {
  const page = await browser.newPage();

  // The tile at `size` px. Without a background the corners stay transparent; with one the
  // picture is a full square, which is what iOS masks by itself.
  const icon = async (size, file, background) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>html,body{margin:0;background:${background ?? "transparent"}}` +
        `svg{display:block;width:${size}px;height:${size}px}</style>${tile}`,
    );
    await page.screenshot({ path: file, omitBackground: !background });
    written(file);
  };
  await icon(512, join(publicDir, "favicon.png"));
  await icon(180, join(publicDir, "apple-touch-icon.png"), BRAND_NAVY);

  await page.setViewportSize({ width: 1600, height: 800 });
  await page.setContent(banner, { waitUntil: "load" });
  const loaded = await page.evaluate(async () => {
    // fonts.check() is true for a family no stylesheet declared, so count the faces load() found.
    const faces = await Promise.all([document.fonts.load("700 56px Allo"), document.fonts.load("400 26px Allo")]);
    return faces.every((found) => found.length > 0);
  });
  if (!loaded) {
    throw new Error("Allo did not load; the banner text would use a fallback face.");
  }
  const bannerFile = join(assetsDir, "ictrl-banner.jpg");
  await page.screenshot({ path: bannerFile, type: "jpeg", quality: 90 });
  written(bannerFile);
} finally {
  await browser.close();
}
console.log("Brand assets regenerated.");
