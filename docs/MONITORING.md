# Monitoring (checklist standard 6)

UptimeRobot (free, 5-minute checks, alerts by email to George):

- `https://hoops-stats-hazel.vercel.app/` — the site (keyword monitor: "Hoops Stats").
- `https://hoops-stats-hazel.vercel.app/api/me` — the API and database (keyword monitor: `needsSetup`; it answers
  without a login and fails if the database is down).

No error tracker: the site has no outside services in the browser, and adding one would need a privacy page update.
