# iCTRL design brief

Checked against `02c4b84` on 2026-12-23.

The theme is `src/theme.ts`. Values it does not set come from the defaults of Mantine 9.9.1, the version in `bun.lock`.

## Three words and the audience

Clear, quick, sturdy. Inferred from `src/theme.ts`, which favours readable item codes, and from the 44 px touch targets in `src/components/ui/surfaces.module.css`. The owner has not confirmed these words.

The audience is warehouse staff scanning on a phone, and managers reading tables on a desktop.

## References

- **Sibling apps:** Waycheck, SafeOps and WrenchIO share the navy tile, white and orange of the mark (`src/components/common/BrandMark.tsx`). Keep them recognizable as one family.
- **Component look:** Mantine defaults. Change them in the theme, not on single screens.
- **Apps to copy or avoid:** Not decided.

### Logo and icons

The mark is a spreadsheet with one cell selected in orange, on a navy tile. `src/components/common/BrandMark.tsx` is the only drawing; every picture file is a render of it.

After changing the mark:

1. Run `bun scripts/generate-brand-assets.mjs`. It writes the favicons in `public/`, the README logos (`.github/assets/ictrl-logo.svg` and `.github/assets/ictrl-logo-dark.svg`) and the social banner (`.github/assets/ictrl-banner.jpg`). It needs the Playwright browser and access to Google Fonts.
2. Raise the `?v=` number on the icon links in `index.html`.
3. Take the README screenshots again, as [GETTING_STARTED.md](../GETTING_STARTED.md) describes under "The visual audit".

The logo sets "iCTRL" in Outfit Bold, drawn as outlines. The banner puts drawn text over the photo `.github/assets/ictrl-banner-scene.webp`, whose prompt is saved in `.github/assets/ictrl-banner-scene.prompt.txt`.

## Colours

| Role | Light | Dark | Source |
| --- | --- | --- | --- |
| Primary: filled buttons, active items | `#228be6` | `#1971c2` | Mantine blue 6 and 8 |
| Accent: brand gradient | `hsl(208, 90%, 52%)` to `hsl(28, 92%, 54%)` at 105 degrees | Same | `BRAND_GRADIENT` in `src/theme.ts` |
| Background | `#ffffff` | `#242424` | Mantine body |
| Surface: cards and fields | `#ffffff` | `#2e2e2e` | Mantine default |
| Border | `#ced4da` | `#424242` | Mantine default border |
| Text | `#000000` | `#c9c9c9` | Mantine text |
| Secondary text | `#868e96` | `#828282` | Mantine dimmed |
| Error, out of stock, class A | `#fa5252` | `#e03131` | Mantine red 6 and 8 |
| Success, in stock | `#40c057` | `#2f9e44` | Mantine green 6 and 8 |
| Warning, low, overstock, class B | `#fd7e14` | `#e8590c` | Mantine orange 6 and 8 |
| Mark tile | `#011034` | Same | `src/components/common/BrandMark.tsx` |
| Mark selected cell | `#FE9703` | Same | `src/components/common/BrandMark.tsx` |

Rules:

- Use Mantine colour names or variables in components, not hex codes. The mark is the exception.
- The gradient is for the wordmark, the 404 number and page titles on the dashboard and logs. Do not put it on buttons.
- Class C and inactive things are grey. Teal marks active locations and quantities added.
- Colour never carries meaning alone. Every status also has a word.

## Fonts and sizes

- **Interface:** Outfit, then the system sans-serif. Weights 400 to 700.
- **Codes:** JetBrains Mono, weights 400 and 500. Use it for item codes, vendor codes and transaction IDs, which people compare by eye.
- `index.html` loads both from Google Fonts and shows a fallback font until they arrive.

| Use | Size | Weight |
| --- | --- | --- |
| Landing title | 32 to 56 px, by screen width | 600 |
| Page title with `Title order={2}` | 26 px | 600 |
| Page title on the dashboard and logs | 20 px | 700 |
| Error page title | 22 px | 600 |
| Body | 16 px | 400 |
| Labels, buttons, table text | 14 px | 400 to 600 |
| Small notes and badges | 12 px or less | 400 to 700 |

## Buttons, fields, cards and menus

- **Main button:** filled blue. One for each form or dialog.
- **Secondary button:** `default` variant, with a border.
- **Quiet action:** `subtle`, for icon buttons and small links.
- **Delete or remove:** red, after a confirmation. Removing a scanned item offers Undo instead.
- **Height:** 36 px normally, 42 px on error pages, 50 px on the landing page. Small list controls use `compact-sm`, 26 px, with the touch class described below.
- **Fields:** label above, help or error below, 36 px high. Password rules tick off while the person types.
- **Cards:** a border and 8 px corners. The `glass` variant adds a translucent background; Scanner and User Management use it.
- **Menus:** open below the button, lined up with its right edge.
- **Dialogs:** centred or near the top. Confirmations use the `sheet` variant, which sits at the bottom of a phone. Never use it for a form, because the keyboard would cover it.
- **Navigation:** a 60 px header; menus on desktop; a side panel and a 60 px bottom bar below 992 px.
- **Icons:** lucide only, 16 px in buttons and 20 px in headings.

## Corners and spacing

- **Corners:** 8 px by default (`md`). Mantine's other steps are 2, 4, 16 and 32 px. The top corners of a phone sheet are 16 px.
- **Spacing:** 8, 12, 16, 24 and 32 px (`xs` to `xl`). `src/theme.ts` changes `xs` and `lg` to fit this scale.
- **Widths:** sign-in forms 400 px, Scanner 512 px, legal pages 1,200 px. Working pages fill the window.
- **Breakpoints:** 576, 768, 992, 1,200 and 1,408 px.

## Usability

- **Touch:** controls with the `touchTarget` class are at least 44 by 44 px on touch screens and at widths up to 768 px. Use it on every small control.
- **Motion:** page entry takes 220 ms and a press 80 ms. When the system asks for less motion, decorative movement stops.
- **Theme:** light, dark or follow the system. The choice applies before the first paint, so the page does not flash.
- **Languages:** every visible text goes through i18next in English, French and Spanish.
- **Names:** icon-only buttons need an `aria-label`. Dialog close buttons get "Close" from the theme.
- **Wide tables:** the dashboard table is at least 1,100 px wide and scrolls sideways. The code column stays in place and a note says so.

Contrast, calculated from the codes above. WCAG AA asks for 4.5 to 1 for normal text.

| Pair | Light | Dark |
| --- | --- | --- |
| White on the primary button | 3.56 | 5.02 |
| Secondary text on the background | 3.32 | 4.04 |
| Main text on the background | 21 | 9.37 |
| Error text on the background | 3.28 | 3.44 |

No automated test checks contrast.

## States

| State | How it looks |
| --- | --- |
| Page loading | The mark, centred, with "Loading" |
| List loading | Grey placeholder shapes the size of the content |
| Button working | Spinner inside the button |
| Success | Green message; a green flash on a scanned row |
| Error in a field | Red text under the field |
| Error on an action | Red message with the server's reason |
| List failed | Card with a red border, the reason and Retry |
| Empty | The mark with an empty cell, one sentence, and a button only when there is something to do |
| Disabled | Mantine's disabled style; the control stays visible |
| Hover | Rows and menu items change background |
| Pressed | Shrinks to 96%, or moves down 1 px with reduced motion |

Messages sit above the bottom bar on phones.

## Open questions

- Do the three words fit?
- Which apps should iCTRL look like, and which should it avoid?
- Is AA contrast a goal? If so, the light primary, secondary text and error colours need to change.
- Should page titles have one size? Two are in use.
- `src/pages/LandingPage.tsx`, `src/pages/Scanner.tsx`, `src/components/scanner/ScannedItemsList.tsx` and `src/pages/Dashboard.tsx` use colour variables that Mantine does not define, such as `--mantine-color-border` and `--mantine-color-primary-filled`. Which colours were meant?
