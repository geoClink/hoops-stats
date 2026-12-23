# Monitoring (checklist standard 6)

UptimeRobot (free, 5-minute checks, alerts by email to George):

- `https://hoops-stats-hazel.vercel.app/` — the site (keyword monitor: "Hoops Stats").
- `https://hoops-stats-hazel.vercel.app/api/me` — the API and database (keyword monitor: `needsSetup`; it answers
  without a login and fails if the database is down).

Errors: the browser reporter (`public/error-report.js`) sends errors to Sentry (project hoops-stats), which emails
George on any new error; see the privacy page. Server functions log to Vercel only.
