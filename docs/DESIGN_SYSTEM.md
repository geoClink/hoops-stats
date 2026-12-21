# Design system

Every colour, size, type value, line, shadow, opacity, z-index and duration lives in `public/tokens.css`. Everything else uses `var(--token)`. The living version is `/style-guide.html`, which reads the tokens and draws the real parts.

## Scales
- **Spacing**, 4px grid: `--space-1` 4 · `-2` 8 · `-3` 12 · `-4` 16 · `-5` 24 · `-6` 32 · `-7` 64.
- **Text**, rem of the browser's own size, so text zoom works: `--text-xs` 12 · `-sm` 14 · `-md` 15 (body) · `-lg` 18 · `-stat` 20 · `-xl` 24 · `-2xl` 30; printout numbers `--text-display` 40 and `-display-lg` 48.
- **Widths**: one page width `--content-max` (1100px), one narrow width `--live-width` (560px, live entry); columns `--col-sm` 160, `--col-md` 208, `--col-lg` 280.
- **Taps**: `--tap-target` (44px) is the least for anything you can tap.
- **Motion**: one easing `--ease`, durations `--dur-*`, `--press-scale`. All off under reduced motion and in print.
- **Breakpoints** (CSS can't use variables in `@media`): 760, 640, 600px, listed at the top of `tokens.css`.

## States
Hover darkens or underlines, press shrinks buttons (`--press-scale`) and dims links, keyboard focus shows a ring (`--focus`; `--focus-on-brand` on the dark bar), disabled fades (`--opacity-disabled`) without changing size. The first load shows a skeleton of the season page, never a spinner. Empty lists say what's missing, why, and give one action (`emptyNote()` in `main.js`). Wide tables scroll inside their own labelled region that takes keyboard focus.

## Checks
- `npm test`: `test/tokens.test.js` (no raw values outside `tokens.css`), `test/states.test.js` (hover, press, focus, disabled, skeleton, empty states), plus the app tests.
- `npm run test:browser`: strict accessibility (`e2e/a11y.spec.js`: axe WCAG 2.0–2.2 A/AA, 44px targets, 12px text, no sideways scroll at 390 and 1280, light and dark), a focus ring on every Tab stop (`e2e/states.spec.js`) and 200% text on a 320px window (`e2e/large-text.spec.js`). Run `npx playwright install chromium` once.
