# Hoops Stats

[![Tests](https://github.com/geoClink/hoops-stats/actions/workflows/test.yml/badge.svg)](https://github.com/geoClink/hoops-stats/actions/workflows/test.yml)

Youth basketball stats usually live on a paper sheet that gets tallied at the scorer's table and then forgotten. Hoops Stats turns that sheet into something coaches and families actually use: stats entered live on a phone at the gym (or read from a photo of the sheet), a page for every player showing how they're improving, badges for milestones like a first basket, and a printable year-end report.

It's built for a real elementary team, so the hard parts are practical ones. The gym has bad signal, the scorekeeper is a volunteer parent, and families should only ever see their own child.

**[Try the live demo →](https://hoops-stats-hazel.vercel.app/?demo)** It runs on a made-up team, so click anything.

![Season page: team record, stat tiles and a points-per-game chart with a trend line](docs/screenshots/season.png)

<p>
  <img src="docs/screenshots/live-entry.gif" width="300" alt="Live entry on a phone: tapping who's here, then logging made shots and rebounds">
</p>

| Player page | Year-end report |
| --- | --- |
| ![A player's badges and points-per-game chart](docs/screenshots/player.png) | ![Year-end report with team totals and a table of every player](docs/screenshots/report.png) |

## Try it

Open the site with `?demo` on the end (for example `https://hoops-stats-hazel.vercel.app/?demo`), or press **Try the demo** on the login page. The demo runs a made-up team entirely in the browser: nothing is sent to the server, real players are never shown, and changes disappear when the tab closes.

## Put it online (Vercel + Neon)

1. Push this folder to a GitHub repo, then in Vercel: **Add New → Project** → import the repo. No build settings are needed.
2. In the Vercel project: **Storage → Create Database → Neon (Postgres)** → connect it to the project. This adds `DATABASE_URL` automatically.
3. **Deployments → Redeploy** so the site picks up the database.
4. Open the site. The first visit asks you to create the main account. The tables are created automatically.

Or from a terminal in this folder:

```bash
vercel
```

## Run it on your computer

```bash
npm install
```

```bash
npm start
```

```bash
npm test
```

Then open http://localhost:3000. With no settings it uses a built-in database saved in `data/`. To use your Neon database locally instead, set `DATABASE_URL` first (copy it from Vercel → Storage).

## Using it

1. **Settings** → name the season and team, add players (name + jersey #).
2. **Settings → Logins** → add the coach (**Can edit** or **View only**). For families, choose **Parent** and tick their child: parents only ever see their own child's stats, badges, attendance and report page. Copying the roster into a new season keeps parents linked.
3. **Schedule** (Season page) → add each game's date, time and who they're playing; several games on one day is fine. After the game, click it and copy in the stats from the paper sheet. Enter jumps to the next box; points add up automatically, and it warns if they don't match the final score.
4. **At the game on a phone:** open the game → **Live entry (phone)**. Tap who's here, then pick a player and tap Made/Missed, Rebound, Steal and so on. The score adds itself up, Undo fixes mis-taps, and stats are kept on the phone if the gym has no signal, then saved when it's back.
5. **From a photo of the paper sheet:** open the game → **Fill in from sheet photo** → take or pick a photo. The boxes fill in from the tally marks; hard-to-read ones are highlighted. Check them, then Save. Needs `ANTHROPIC_API_KEY` set in the Vercel project (Settings → Environment Variables), then a redeploy.
6. **Keep the paper sheet:** open the game → **Paper sheet → Attach sheet photo** (more than one page is fine). A photo used to fill in the stats is kept with the game too. Coaches and view-only logins see it on the box score; parents never do.
7. **Practices:** on the Season page, add a practice and tap who came. Attendance shows on the season table, player pages and the report.
8. Click a player to see game-by-game stats, a progress chart with trend line, early-vs-late season improvement, attendance, and badges (first basket, season highs, 50 points this season…).
9. **Year-end report** → Print → "Save as PDF": a team summary page plus one page per player.

Each game also has a printable box score. Next season: Settings → Start a new season (can copy the roster). When a season's stats are no longer needed: Settings → Delete this season (type its name to confirm; it can also remove that season's parent logins).

## How it's built

Built for an elementary team that keeps stats on a paper sheet. The aim was something a volunteer coach could run for free, use on a phone at the gym, and hand to families at the end of the season.

- **No framework, no build step.** The front end is one plain JavaScript file with hash routes and one stylesheet. It loads fast on a gym's weak signal, and there's nothing to upgrade or rebuild.
- **One small API.** A single Vercel function (`lib/api.js`) handles logins and data on Postgres (Neon). Locally it runs the same SQL on PGlite, an embedded Postgres, so there's no database to install.
- **Privacy rules live in the SQL, not the page.** Parent logins are filtered inside each query, so a parent's browser never receives another child's stats.
- **Live entry that survives no signal.** Taps are saved on the phone first and sent to the server when the connection is back, with Undo for mis-taps.
- **Reading the paper sheet.** A photo of the tally sheet goes to a vision model, which returns each player's numbers plus the boxes it wasn't sure about. Those boxes are highlighted for the coach to check before saving.
- **Charts drawn by hand in SVG.** These are the progress lines, a least-squares trend line, and early-vs-late season comparisons, with no chart library.
- **Security basics.** Passwords are hashed with scrypt, the session cookie is HttpOnly and SameSite=Strict, repeated failed logins are blocked, and everything shown on the page is escaped.
- **Accessible.** Text meets WCAG AA contrast. Keyboard users get a skip link, a visible focus ring, and focus moved to each new page's heading. Screen readers hear which toggles are on, which player a live-entry button is for, each tap as it's logged, and every chart's numbers.
- **One set of design rules.** Colors, text sizes, spacing and corners are named once in `styles.css`. The [style guide](https://hoops-stats-hazel.vercel.app/style-guide.html) shows them with every main component, reads its values from the live stylesheet, and measures text contrast.
- **Printable.** The year-end report prints a team page plus one page per player.
- **Tested.** `npm test` runs 28 tests with Node's built-in test runner, including guards that keep the design tokens and interaction states (`docs/DESIGN_SYSTEM.md`). The API tests run the real SQL on a throwaway in-memory Postgres: logins, view-only limits, login blocking, and that a parent can never load another child's data or the paper sheet photos, even after the roster is copied to a new season. The stat tests cover points, percentages, early-vs-late improvement, attendance and badges. GitHub Actions runs them on every push.

## Files

- `public/` — the web pages (served as static files; page script is `main.js`)
- `lib/api.js` — logins and data API (shared)
- `api/index.js` — the Vercel function that runs the API
- `public/demo.js` — the in-browser demo team (loaded only in demo mode)
- `local-server.js` — local runner
- `test/` — API and stat tests (`npm test`)
- `e2e/` — browser checks: strict accessibility, focus rings and large text (`npm run test:browser`)
