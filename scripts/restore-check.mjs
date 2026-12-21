// Row counts in a restored copy of the database (see docs/BACKUPS.md). Read-only.
// Usage: DATABASE_URL='<restored branch connection string>' node scripts/restore-check.mjs
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL to the restored branch first.'); process.exit(2); }
const TABLES = ['users', 'seasons', 'players', 'games', 'stats', 'practices', 'practice_attendance', 'game_attendance', 'user_players', 'game_sheets'];
const MUST_HAVE_ROWS = ['users', 'seasons', 'players'];
const client = new pg.Client({ connectionString: url, ssl: url.includes('localhost') ? false : { rejectUnauthorized: true } });
await client.connect();
let bad = 0;
for (const t of TABLES) {
  const { rows } = await client.query(`SELECT COUNT(*)::int AS n FROM ${t}`);
  const n = rows[0].n;
  if (MUST_HAVE_ROWS.includes(t) && n === 0) bad++;
  console.log(`${t.padEnd(20)} ${n}${MUST_HAVE_ROWS.includes(t) && n === 0 ? '  <- empty' : ''}`);
}
await client.end();
process.exit(bad ? 1 : 0);
