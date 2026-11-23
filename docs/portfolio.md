# Hoops Stats: portfolio entry

Links: [Live demo](https://hoops-stats-hazel.vercel.app/?demo) · [Code](https://github.com/geoClink/hoops-stats)
Images: `docs/screenshots/season.png` (cover), `live-entry.gif`, `player.png`, `report.png`

---

## Card (short)

**Hoops Stats**
Stats for a youth basketball team: entered live on a phone at the gym or read from a photo of the paper sheet, with progress charts for every player and a printable year-end report.
*Plain JavaScript · Node · Postgres · Vercel · Claude vision API*

---

## Case study (long)

### The problem
Youth basketball stats live on a paper sheet. Someone tallies shots and rebounds at the scorer's table, and when the game ends the sheet goes in a bag and nobody sees it again. Coaches can't spot who's improving, and families never see their kid's progress.

### What I built
A stats site for an elementary team, used by the coach, a volunteer scorekeeper and the families.

- **Live entry on a phone.** Mark who's here, pick a player, and tap Made, Missed, Rebound or Steal. The score adds itself up, Undo fixes mis-taps, and taps are kept on the phone when the gym has no signal, then saved once it's back.
- **Scan the paper sheet.** Take a photo of a filled-in sheet and the boxes fill in from the tally marks. Boxes the model wasn't sure about are highlighted for the coach to check before saving.
- **A page for every player.** Game-by-game stats, a progress chart with a trend line, early-season vs late-season comparisons, attendance, and badges for milestones like a first basket or a season high.
- **Logins with three roles.** Coaches can edit, helpers can only view, and parents see only their own child.
- **Year-end report.** One click prints a team summary plus a page per player, ready to save as PDF and send to families.

### Decisions worth calling out
- **Privacy is enforced in the database queries, not the page.** A parent's browser never receives another child's data. Tests check this, including after the roster is copied into a new season.
- **No framework and no build step.** One JavaScript file and one stylesheet. It loads fast on weak gym Wi-Fi, and there's nothing to keep upgrading.
- **Same SQL everywhere.** Production runs on Neon Postgres. Locally and in tests, the same queries run on PGlite, an embedded Postgres, so setup is `npm install` and nothing else.
- **A demo that can't leak anything.** The public demo runs a made-up team entirely in the browser. It never calls the server, so visitors can click everything without seeing real kids or running up the AI bill.
- **Accessible from the start.** WCAG AA contrast, keyboard focus handling, and screen-reader labels, so a visually impaired scorekeeper can hear each tap as it's logged.

### Tech
Vanilla JavaScript, hand-drawn SVG charts, a Node API on Vercel, Postgres (Neon) and PGlite, scrypt password hashing, the Claude vision API for reading the sheet, and Node's built-in test runner with GitHub Actions.
