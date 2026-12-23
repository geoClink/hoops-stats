# Releasing Hoops Stats

Pushing to `main` deploys the site on Vercel. Before a push:

1. `npm test` (unit, copy, SEO, AI search, privacy list, secrets, headers, access, release versions) and
   `npm run test:browser` (accessibility, screen-reader structure, states, large text, keyboard, error/offline, third parties, visual) pass.
   `npm run test:perf` for speed budgets when the page code changed.
2. Every changed CSS/JS file has a new `?v=` where it is loaded (checked by `npm test`).
3. Visual changes on purpose: update baselines with `npx playwright test e2e/visual.spec.js --update-snapshots`
   and say why in the commit.
4. The site polish checklist (frames, overflow, clipped rows at 390px) is done.
5. If the README screenshots or the share image (`public/og.png`) show something that changed, retake them.
6. Manual, written in the commit or here with the date: keyboard-only run of sign-in, Season, a game and Settings;
   real iPhone Safari with VoiceOver on live entry; one run on a slow connection (live entry offline, then back).

| Date | Manual checks | Result |
|---|---|---|
| | | |
