# Backups and restore (checklist standard 17)

The live data is in Neon Postgres (connected through Vercel → Storage). Neon keeps the database history and can
restore it to any moment inside the project's restore window.

## Keep at least 7 days

In the Neon console: Project → Settings → Storage → **History retention**. It must be 7 days or more
(the free plan may allow less; if so, raise it on a paid plan or tell George this check stays open).

## Restore test (once a quarter)

Restore with Neon's own tools; the team's data never leaves Neon.

1. Neon console → Branches → **Create branch** → from the main branch **at a past point in time** (e.g. yesterday).
2. Copy that branch's connection string.
3. Check the rows: `DATABASE_URL='<branch connection string>' node scripts/restore-check.mjs`
   (prints row counts per table and fails if the users, seasons or players tables are empty).
4. Delete the branch, and write the date and result below and in the checklist.

| Date | Restored from | Result |
|---|---|---|
| | | |
