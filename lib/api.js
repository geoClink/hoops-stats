// Hoops Stats API — shared by the Vercel function (api/index.js) and the local server (local-server.js).
// `db` must provide: query(text, params) -> rows, and tx(async q => ...) for transactions.
const crypto = require('node:crypto');

const SESSION_DAYS = 30;
const STAT_COLS = ['fg2m', 'fg2a', 'fg3m', 'fg3a', 'ftm', 'fta', 'reb', 'ast', 'stl', 'blk', 'tov', 'pf'];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY, username TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','viewer','parent')))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users (lower(username))`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS login_failures (ip TEXT NOT NULL, at BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS seasons (id SERIAL PRIMARY KEY, name TEXT NOT NULL, team TEXT NOT NULL DEFAULT '')`,
  // The team handout's own wording (title, record, coach's note), as JSON, so every coach login sees the same page.
  `ALTER TABLE seasons ADD COLUMN IF NOT EXISTS handout TEXT NOT NULL DEFAULT '{}'`,
  `CREATE TABLE IF NOT EXISTS players (
    id SERIAL PRIMARY KEY, season_id INT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
    name TEXT NOT NULL, number TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS games (
    id SERIAL PRIMARY KEY, season_id INT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
    date TEXT NOT NULL, time TEXT NOT NULL DEFAULT '', opponent TEXT NOT NULL DEFAULT '',
    team_score INT, opp_score INT, notes TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS stats (
    game_id INT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    ${STAT_COLS.map(c => `${c} INT NOT NULL DEFAULT 0`).join(', ')},
    PRIMARY KEY (game_id, player_id))`,
  `CREATE TABLE IF NOT EXISTS practices (
    id SERIAL PRIMARY KEY, season_id INT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
    date TEXT NOT NULL, time TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '')`,
  // Attendance: a row means the player was there.
  `CREATE TABLE IF NOT EXISTS practice_attendance (
    practice_id INT NOT NULL REFERENCES practices(id) ON DELETE CASCADE,
    player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    PRIMARY KEY (practice_id, player_id))`,
  `CREATE TABLE IF NOT EXISTS game_attendance (
    game_id INT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    PRIMARY KEY (game_id, player_id))`,
  // Parents: which players each parent login may see (a parent can have several kids, a kid two parents).
  `CREATE TABLE IF NOT EXISTS user_players (
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, player_id))`,
  // Photos of the paper stat sheet, kept with each game as the original record. Stored as base64 JPEG.
  `CREATE TABLE IF NOT EXISTS game_sheets (
    id SERIAL PRIMARY KEY, game_id INT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    media_type TEXT NOT NULL, data TEXT NOT NULL, added_at BIGINT NOT NULL)`,
  // Databases made before parents existed only allow admin/viewer: widen that rule once.
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conname = 'users_role_check' AND pg_get_constraintdef(oid) LIKE '%parent%') THEN
      ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
      ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin','viewer','parent'));
    END IF;
  END $$`,
];

// ---------- helpers ----------
class HttpError extends Error { constructor(s, m) { super(m); this.status = s; } }
const fail = (s, m) => { throw new HttpError(s, m); };
// Fields a coach can type over on the team handout, with their length limits.
const HANDOUT_FIELDS = { title: 120, w: 10, l: 10, g: 10, gl: 60, note: 600, coach: 80, rt: 120, rs: 120, rh1: 60, rh2: 60 };
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const int = v => (v === '' || v === null || v === undefined) ? null : Math.max(0, Math.min(999, parseInt(v, 10) || 0));
const num = v => Number(v);

function hashPw(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function checkPw(pw, user) {
  return crypto.timingSafeEqual(crypto.scryptSync(pw, user.salt, 64), Buffer.from(user.hash, 'hex'));
}
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
async function readBody(req) {
  if (req.body !== undefined) { // Vercel already parsed it
    if (typeof req.body === 'string') { try { return JSON.parse(req.body || '{}'); } catch { fail(400, 'Bad JSON'); } }
    return req.body || {};
  }
  let data = '';
  for await (const c of req) { data += c; if (data.length > 5e6) fail(413, 'Too large'); }
  try { return data ? JSON.parse(data) : {}; } catch { fail(400, 'Bad JSON'); }
}
function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '?';
}

// ---------- reading a photo of the paper stat sheet ----------
const SCAN_MODEL = 'claude-opus-5-5';
const SCAN_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['opponent', 'lines', 'notes'],
  properties: {
    opponent: { type: 'string', description: 'Opponent name written on the sheet, or "" if none' },
    lines: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['player_id', ...STAT_COLS, 'unsure'],
        properties: {
          player_id: { type: 'integer', description: 'id from the roster list' },
          ...Object.fromEntries(STAT_COLS.map(c => [c, { type: 'integer' }])),
          unsure: { type: 'array', items: { type: 'string', enum: STAT_COLS }, description: 'Stats whose marks were hard to read' },
        },
      },
    },
    notes: { type: 'string', description: 'One short plain sentence per doubtful mark, or ""' },
  },
};
const SCAN_PROMPT = roster => `This is a photo of a hand-written basketball stat sheet for a youth team. Each row is a player; each column is a stat counted with tally marks (a group of four strokes with a slash through it is 5).

Our roster (id, jersey number, name):
${roster.map(p => `${p.id}, #${p.number || '?'}, ${p.name}`).join('\n')}

Read every row and return one line per roster player, matching rows to the roster by jersey number first and name second. A player whose row has no marks gets zeros. Leave out rows that match nobody on the roster and say so in notes.

Stat keys: fg2m/fg2a = 2-point shots made/attempted, fg3m/fg3a = 3-pointers made/attempted, ftm/fta = free throws made/attempted, reb = rebounds, ast = assists, stl = steals, blk = blocks, tov = turnovers, pf = fouls. Attempts include makes. If the sheet only has plain "shots" and "shots made" columns, put them in fg2a and fg2m. Exception: on our team's own sheet, with columns headed "Score point" and "Attempt shot", each "Score point" mark is one made 2-point basket (not one point) and each "Attempt shot" mark is a miss, so fg2m = Score point and fg2a = Score point + Attempt shot. If that sheet also has "Free throw made" and "Free throw missed" columns, ftm = Free throw made and fta = Free throw made + Free throw missed. On older copies without those columns, a "Score point" mark labelled "free throw" or "FT" is one made free throw (ftm 1, fta 1), not a basket. A small number written beside the tally marks is the scorer's own total for that box; use it to settle marks that are hard to count. Stats with no column on the sheet are 0.

Count carefully: tally marks sit close to the row lines, so check which row each mark belongs to. Ignore scribbled-out marks. When a count or its row is doubtful, give your best reading, list that stat key in the player's "unsure", and explain it in notes (for example "Maddy's shots could be 4 or 5").`;

async function scanSheet(roster, image, mediaType) {
  if (!process.env.ANTHROPIC_API_KEY) fail(503, 'Sheet scanning is not set up yet: add ANTHROPIC_API_KEY to the site settings');
  const Anthropic = require('@anthropic-ai/sdk');
  const client = new Anthropic({ timeout: 120_000 });
  let msg;
  try {
    msg = await client.beta.messages.create({
      model: SCAN_MODEL, max_tokens: 16000,
      // If the model declines for any reason, the API retries on its default fallback model.
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCAN_SCHEMA } },
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
        { type: 'text', text: SCAN_PROMPT(roster) },
      ] }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) fail(503, 'The ANTHROPIC_API_KEY in the site settings was rejected');
    if (e instanceof Anthropic.RateLimitError) fail(503, 'The sheet reader is busy. Try again in a minute');
    if (e instanceof Anthropic.BadRequestError) { console.error(e); fail(400, "That photo couldn't be read. Try a clearer one"); }
    if (e instanceof Anthropic.APIError) { console.error(e); fail(502, 'The sheet reader had a problem. Try again'); }
    throw e;
  }
  const text = msg.content.find(b => b.type === 'text')?.text;
  if (msg.stop_reason !== 'end_turn' || !text) fail(502, "The sheet couldn't be read. Try a clearer photo");
  let out;
  try { out = JSON.parse(text); } catch { fail(502, "The sheet couldn't be read. Try a clearer photo"); }
  const ids = new Set(roster.map(p => p.id));
  const seen = new Set();
  const lines = (out.lines || []).filter(l => ids.has(l.player_id) && !seen.has(l.player_id) && seen.add(l.player_id)).map(l => ({
    player_id: l.player_id,
    ...Object.fromEntries(STAT_COLS.map(c => [c, int(l[c]) || 0])),
    unsure: (l.unsure || []).filter(c => STAT_COLS.includes(c)),
  }));
  return { opponent: str(out.opponent, 80), lines, notes: str(out.notes, 1000) };
}

function createHandler(db) {
  let ready;
  const q = (text, params) => db.query(text, params);
  const one = async (text, params) => (await q(text, params))[0];
  // Set up tables once per server start. The advisory lock makes two servers starting at the same
  // moment take turns, instead of both creating the same table and one failing.
  const ensureSchema = () => ready ??= db.tx(async t => {
    await t('SELECT pg_advisory_xact_lock(727274)');
    for (const s of SCHEMA) await t(s);
  }).catch(e => { ready = null; throw e; });

  async function getUser(req) {
    const m = /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || '');
    if (!m) return null;
    const row = await one(`SELECT u.id, u.username, u.role, s.expires FROM sessions s
      JOIN users u ON u.id = s.user_id WHERE s.token = $1`, [m[1]]);
    if (!row || num(row.expires) < Date.now()) return null;
    return { id: row.id, username: row.username, role: row.role, token: m[1] };
  }
  async function startSession(req, res, userId) {
    const token = crypto.randomBytes(32).toString('hex');
    await q('DELETE FROM sessions WHERE expires < $1', [Date.now()]);
    await q('INSERT INTO sessions (token, user_id, expires) VALUES ($1,$2,$3)', [token, userId, Date.now() + SESSION_DAYS * 864e5]);
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`);
  }

  async function api(req, res, p) {
    const method = req.method;
    await ensureSchema();
    const user = await getUser(req);
    const body = ['POST', 'PUT'].includes(method) ? await readBody(req) : {};
    let m;

    // ----- public -----
    if (p === '/api/me' && method === 'GET') {
      const { n } = await one('SELECT COUNT(*)::int AS n FROM users');
      return send(res, 200, { user: user && { username: user.username, role: user.role }, needsSetup: n === 0 });
    }
    if (p === '/api/setup' && method === 'POST') {
      const username = str(body.username, 50), pw = String(body.password || '');
      if (!username || pw.length < 8) fail(400, 'Username and a password of at least 8 characters are required');
      const { salt, hash } = hashPw(pw);
      // Only succeeds while there are no users at all.
      const row = await one(`INSERT INTO users (username, salt, hash, role)
        SELECT $1,$2,$3,'admin' WHERE NOT EXISTS (SELECT 1 FROM users) RETURNING id`, [username, salt, hash]);
      if (!row) fail(403, 'Already set up');
      await startSession(req, res, row.id);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/login' && method === 'POST') {
      const ip = clientIp(req), since = Date.now() - 15 * 60e3;
      await q('DELETE FROM login_failures WHERE at < $1', [since]);
      const { n } = await one('SELECT COUNT(*)::int AS n FROM login_failures WHERE ip = $1', [ip]);
      if (n >= 10) fail(429, 'Too many attempts. Try again in 15 minutes.');
      const u = await one('SELECT * FROM users WHERE lower(username) = lower($1)', [str(body.username, 50)]);
      if (!u || !checkPw(String(body.password || ''), u)) {
        await q('INSERT INTO login_failures (ip, at) VALUES ($1,$2)', [ip, Date.now()]);
        fail(401, 'Wrong username or password');
      }
      await startSession(req, res, u.id);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/logout' && method === 'POST') {
      if (user) await q('DELETE FROM sessions WHERE token = $1', [user.token]);
      res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return send(res, 200, { ok: true });
    }

    // ----- logged in -----
    if (!user) fail(401, 'Please log in');
    if (method !== 'GET' && user.role !== 'admin' && p !== '/api/password') fail(403, 'This login can only view');

    if (p === '/api/password' && method === 'POST') {
      const u = await one('SELECT * FROM users WHERE id = $1', [user.id]);
      if (!checkPw(String(body.current || ''), u)) fail(400, 'Current password is wrong');
      if (String(body.password || '').length < 8) fail(400, 'New password must be at least 8 characters');
      const { salt, hash } = hashPw(String(body.password));
      await q('UPDATE users SET salt=$1, hash=$2 WHERE id=$3', [salt, hash, user.id]);
      await q('DELETE FROM sessions WHERE user_id = $1 AND token <> $2', [user.id, user.token]);
      return send(res, 200, { ok: true });
    }

    // Users (admin only — everyone else was already stopped above for writes)
    // Replace a parent's kids, but only in the season(s) those players belong to, so links in other seasons stay.
    async function setKids(t, userId, ids) {
      const pids = [...new Set((ids || []).map(num))];
      await t(`DELETE FROM user_players WHERE user_id = $1 AND player_id IN (
        SELECT id FROM players WHERE season_id IN (SELECT season_id FROM players WHERE id = ANY($2::int[])))`, [userId, pids]);
      for (const pid of pids) await t('INSERT INTO user_players (user_id, player_id) VALUES ($1,$2)', [userId, pid]);
    }
    if (p === '/api/users') {
      if (user.role !== 'admin') fail(403, 'Admins only');
      if (method === 'GET') return send(res, 200, await q(`
        SELECT u.id, u.username, u.role,
               COALESCE(array_agg(up.player_id) FILTER (WHERE up.player_id IS NOT NULL), '{}') AS player_ids
        FROM users u LEFT JOIN user_players up ON up.user_id = u.id
        GROUP BY u.id ORDER BY u.id`));
      if (method === 'POST') {
        const username = str(body.username, 50), pw = String(body.password || '');
        const role = ['admin', 'parent'].includes(body.role) ? body.role : 'viewer';
        if (!username || pw.length < 8) fail(400, 'Username and a password of at least 8 characters are required');
        if (role === 'parent' && !(body.player_ids || []).length) fail(400, 'Pick at least one player for this parent');
        if (await one('SELECT 1 FROM users WHERE lower(username) = lower($1)', [username])) fail(400, 'That username is taken');
        const { salt, hash } = hashPw(pw);
        await db.tx(async t => {
          const [{ id }] = await t('INSERT INTO users (username, salt, hash, role) VALUES ($1,$2,$3,$4) RETURNING id', [username, salt, hash, role]);
          if (role === 'parent') await setKids(t, id, body.player_ids);
        });
        return send(res, 200, { ok: true });
      }
    }
    if ((m = /^\/api\/users\/(\d+)$/.exec(p))) {
      const uid = num(m[1]);
      if (method === 'PUT') { // change which kids a parent sees
        if (!(body.player_ids || []).length) fail(400, 'Pick at least one player');
        if (!await one("SELECT 1 FROM users WHERE id = $1 AND role = 'parent'", [uid])) fail(404, 'Parent login not found');
        await db.tx(t => setKids(t, uid, body.player_ids));
        return send(res, 200, { ok: true });
      }
      if (method === 'DELETE') {
        if (uid === user.id) fail(400, "You can't delete your own account");
        await q('DELETE FROM users WHERE id = $1', [uid]);
        return send(res, 200, { ok: true });
      }
    }

    // For a parent, `parent` is their user id and the queries below only return their own kids.
    // For everyone else it's null, and "($2::int IS NULL OR ...)" lets every row through.
    const parent = user.role === 'parent' ? user.id : null;
    const MINE = 'player_id IN (SELECT player_id FROM user_players WHERE user_id = $2)';

    // Seasons
    if (p === '/api/seasons') {
      if (method === 'GET') return send(res, 200, await q(`SELECT * FROM seasons
        WHERE $1::int IS NULL
           OR id IN (SELECT p.season_id FROM players p JOIN user_players up ON up.player_id = p.id WHERE up.user_id = $1)
        ORDER BY id DESC`, [parent]));
      if (method === 'POST') {
        const name = str(body.name, 60) || fail(400, 'Season name is required');
        const { id } = await one('INSERT INTO seasons (name, team) VALUES ($1,$2) RETURNING id', [name, str(body.team, 80)]);
        if (body.copyPlayersFrom) {
          await q('INSERT INTO players (season_id, name, number) SELECT $1, name, number FROM players WHERE season_id = $2 ORDER BY id',
            [id, num(body.copyPlayersFrom)]);
          // Parents keep seeing their kid next season: link them to the new season's copy of the player.
          await q(`INSERT INTO user_players (user_id, player_id)
            SELECT up.user_id, np.id FROM user_players up
            JOIN players op ON op.id = up.player_id AND op.season_id = $2
            JOIN players np ON np.season_id = $1 AND np.name = op.name
            ON CONFLICT DO NOTHING`, [id, num(body.copyPlayersFrom)]);
        }
        return send(res, 200, { id });
      }
    }
    if ((m = /^\/api\/seasons\/(\d+)$/.exec(p))) {
      const id = num(m[1]);
      if (method === 'GET') {
        const season = await one('SELECT * FROM seasons WHERE id = $1', [id]) || fail(404, 'Season not found');
        const players = await q(`SELECT * FROM players WHERE season_id = $1
          AND ($2::int IS NULL OR id IN (SELECT player_id FROM user_players WHERE user_id = $2))
          ORDER BY NULLIF(regexp_replace(number, '\\D', '', 'g'), '')::int NULLS LAST, name`, [id, parent]);
        if (parent && !players.length) fail(404, 'Season not found');
        const games = await q('SELECT * FROM games WHERE season_id = $1 ORDER BY date, time, id', [id]);
        const stats = await q(`SELECT s.* FROM stats s JOIN games g ON g.id = s.game_id
          WHERE g.season_id = $1 AND ($2::int IS NULL OR s.${MINE})`, [id, parent]);
        // Which stats anyone on the team has this season (names only, no numbers), so the page can tell "0" from "not tracked".
        const sums = await one(`SELECT ${STAT_COLS.map(c => `COALESCE(SUM(s.${c}), 0)::int AS ${c}`).join(', ')}
          FROM stats s JOIN games g ON g.id = s.game_id WHERE g.season_id = $1`, [id]);
        const tracked = STAT_COLS.filter(c => sums[c] > 0);
        const practices = await q('SELECT * FROM practices WHERE season_id = $1 ORDER BY date, time, id', [id]);
        const practice_attendance = await q(`SELECT a.* FROM practice_attendance a
          JOIN practices p ON p.id = a.practice_id WHERE p.season_id = $1 AND ($2::int IS NULL OR a.${MINE})`, [id, parent]);
        const game_attendance = await q(`SELECT a.* FROM game_attendance a
          JOIN games g ON g.id = a.game_id WHERE g.season_id = $1 AND ($2::int IS NULL OR a.${MINE})`, [id, parent]);
        // Sheet photos show every player's stats, so parents never get them.
        const sheets = parent ? [] : await q(`SELECT s.id, s.game_id, s.added_at FROM game_sheets s
          JOIN games g ON g.id = s.game_id WHERE g.season_id = $1 ORDER BY s.id`, [id]);
        return send(res, 200, { season, players, games, stats, tracked, practices, practice_attendance, game_attendance, sheets });
      }
      if (method === 'PUT') {
        await q('UPDATE seasons SET name=$1, team=$2 WHERE id=$3', [str(body.name, 60), str(body.team, 80), id]);
        return send(res, 200, { ok: true });
      }
      if (method === 'DELETE') { await q('DELETE FROM seasons WHERE id = $1', [id]); return send(res, 200, { ok: true }); }
    }
    if ((m = /^\/api\/seasons\/(\d+)\/handout$/.exec(p)) && method === 'PUT') {
      const h = {};
      for (const [k, max] of Object.entries(HANDOUT_FIELDS)) if (body[k] != null) h[k] = str(body[k], max);
      // A coach's note for one player's card: p<player id>.
      for (const k of Object.keys(body)) if (/^p\d{1,9}$/.test(k) && body[k] != null) h[k] = str(body[k], 400);
      const r = await one('UPDATE seasons SET handout = $1 WHERE id = $2 RETURNING id', [JSON.stringify(h), num(m[1])]);
      if (!r) fail(404, 'Season not found');
      return send(res, 200, { ok: true });
    }

    // Players
    if (p === '/api/players' && method === 'POST') {
      const name = str(body.name, 80) || fail(400, 'Player name is required');
      const { id } = await one('INSERT INTO players (season_id, name, number) VALUES ($1,$2,$3) RETURNING id',
        [num(body.season_id), name, str(body.number, 4)]);
      return send(res, 200, { id });
    }
    if ((m = /^\/api\/players\/(\d+)$/.exec(p))) {
      if (method === 'PUT') {
        await q('UPDATE players SET name=$1, number=$2 WHERE id=$3', [str(body.name, 80), str(body.number, 4), num(m[1])]);
        return send(res, 200, { ok: true });
      }
      if (method === 'DELETE') { await q('DELETE FROM players WHERE id = $1', [num(m[1])]); return send(res, 200, { ok: true }); }
    }

    // Games: game info + every player's line, saved together
    async function saveGame(id) {
      const date = str(body.date, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, 'Game date is required');
      const time = /^\d{2}:\d{2}$/.test(str(body.time, 5)) ? str(body.time, 5) : '';
      const info = [date, time, str(body.opponent, 80), int(body.team_score), int(body.opp_score), str(body.notes, 2000)];
      return db.tx(async t => {
        if (id) {
          const r = await t('UPDATE games SET date=$1, time=$2, opponent=$3, team_score=$4, opp_score=$5, notes=$6 WHERE id=$7 RETURNING id', [...info, id]);
          if (!r.length) fail(404, 'Game not found');
        } else {
          id = (await t(`INSERT INTO games (date, time, opponent, team_score, opp_score, notes, season_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [...info, num(body.season_id)]))[0].id;
        }
        await t('DELETE FROM stats WHERE game_id = $1', [id]);
        const cols = STAT_COLS.map((c, i) => `$${i + 3}`).join(',');
        for (const line of Array.isArray(body.lines) ? body.lines : []) {
          await t(`INSERT INTO stats (game_id, player_id, ${STAT_COLS.join(',')}) VALUES ($1,$2,${cols})`,
            [id, num(line.player_id), ...STAT_COLS.map(c => int(line[c]) || 0)]);
        }
        if (Array.isArray(body.present)) await saveAttendance(t, 'game_attendance', 'game_id', id, body.present);
        return id;
      });
    }
    async function saveAttendance(t, table, col, eventId, present) {
      await t(`DELETE FROM ${table} WHERE ${col} = $1`, [eventId]);
      for (const pid of new Set(present.map(num))) await t(`INSERT INTO ${table} (${col}, player_id) VALUES ($1,$2)`, [eventId, pid]);
    }

    // Practices: date/time/notes + who came, saved together
    async function savePractice(id) {
      const date = str(body.date, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, 'Practice date is required');
      const time = /^\d{2}:\d{2}$/.test(str(body.time, 5)) ? str(body.time, 5) : '';
      return db.tx(async t => {
        if (id) {
          const r = await t('UPDATE practices SET date=$1, time=$2, notes=$3 WHERE id=$4 RETURNING id', [date, time, str(body.notes, 2000), id]);
          if (!r.length) fail(404, 'Practice not found');
        } else {
          id = (await t('INSERT INTO practices (season_id, date, time, notes) VALUES ($1,$2,$3,$4) RETURNING id',
            [num(body.season_id), date, time, str(body.notes, 2000)]))[0].id;
        }
        if (Array.isArray(body.present)) await saveAttendance(t, 'practice_attendance', 'practice_id', id, body.present);
        return id;
      });
    }
    if (p === '/api/practices' && method === 'POST') return send(res, 200, { id: await savePractice(null) });
    if ((m = /^\/api\/practices\/(\d+)$/.exec(p))) {
      if (method === 'PUT') return send(res, 200, { id: await savePractice(num(m[1])) });
      if (method === 'DELETE') { await q('DELETE FROM practices WHERE id = $1', [num(m[1])]); return send(res, 200, { ok: true }); }
    }
    if (p === '/api/games' && method === 'POST') return send(res, 200, { id: await saveGame(null) });
    if ((m = /^\/api\/games\/(\d+)$/.exec(p))) {
      if (method === 'PUT') return send(res, 200, { id: await saveGame(num(m[1])) });
      if (method === 'DELETE') { await q('DELETE FROM games WHERE id = $1', [num(m[1])]); return send(res, 200, { ok: true }); }
    }

    // Paper sheet photos: coaches add and remove them; coaches and view-only logins can look at them.
    if ((m = /^\/api\/games\/(\d+)\/sheets$/.exec(p)) && method === 'POST') {
      const gameId = num(m[1]);
      if (!await one('SELECT 1 FROM games WHERE id = $1', [gameId])) fail(404, 'Game not found');
      const mediaType = ['image/jpeg', 'image/png', 'image/webp'].includes(body.media_type) ? body.media_type : fail(400, 'Send a JPEG or PNG photo');
      const image = String(body.image || '');
      if (!/^[A-Za-z0-9+/]{100,}={0,2}$/.test(image)) fail(400, 'Photo is missing');
      if (image.length > 4e6) fail(413, 'That photo is too large');
      const { n } = await one('SELECT COUNT(*)::int AS n FROM game_sheets WHERE game_id = $1', [gameId]);
      if (n >= 6) fail(400, 'A game can keep up to 6 sheet photos');
      const row = await one('INSERT INTO game_sheets (game_id, media_type, data, added_at) VALUES ($1,$2,$3,$4) RETURNING id, game_id, added_at',
        [gameId, mediaType, image, Date.now()]);
      return send(res, 200, row);
    }
    if ((m = /^\/api\/sheets\/(\d+)$/.exec(p))) {
      if (user.role === 'parent') fail(403, 'Not available for parent logins');
      if (method === 'DELETE') { await q('DELETE FROM game_sheets WHERE id = $1', [num(m[1])]); return send(res, 200, { ok: true }); }
      if (method === 'GET') {
        const sheet = await one('SELECT media_type, data FROM game_sheets WHERE id = $1', [num(m[1])]) || fail(404, 'Photo not found');
        res.statusCode = 200;
        res.setHeader('Content-Type', sheet.media_type);
        res.setHeader('Cache-Control', 'private, max-age=86400');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.end(Buffer.from(sheet.data, 'base64'));
      }
    }

    // Read a photo of the paper sheet. Nothing is saved here: the page fills the form for checking.
    if (p === '/api/scan' && method === 'POST') {
      const mediaType = ['image/jpeg', 'image/png', 'image/webp'].includes(body.media_type) ? body.media_type : fail(400, 'Send a JPEG or PNG photo');
      const image = String(body.image || '');
      if (!/^[A-Za-z0-9+/]{100,}={0,2}$/.test(image)) fail(400, 'Photo is missing');
      const roster = await q('SELECT id, name, number FROM players WHERE season_id = $1 ORDER BY id', [num(body.season_id)]);
      if (!roster.length) fail(400, 'Add players in Settings first');
      return send(res, 200, await scanSheet(roster, image, mediaType));
    }

    fail(404, 'Not found');
  }

  // (req, res, pathname) — returns a promise; answers with JSON (sheet photos come back as images).
  return async (req, res, pathname) => {
    try { await api(req, res, pathname); }
    catch (e) {
      if (e instanceof HttpError) send(res, e.status, { error: e.message });
      else { console.error(e); send(res, 500, { error: 'Something went wrong' }); }
    }
  };
}

// Connection settings for `pg`. Anywhere but this computer the connection is encrypted and the
// server must prove it is the real database. TLS options inside the address are dropped, because
// `pg` lets them override the ones set here.
function pgOptions(connectionString) {
  const url = new URL(connectionString);
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return { connectionString, max: 3, ssl: false };
  for (const name of [...url.searchParams.keys()]) if (/^(ssl|uselibpqcompat)/i.test(name)) url.searchParams.delete(name);
  return { connectionString: url.href, max: 3, ssl: { rejectUnauthorized: true } };
}

// Database adapter for any Postgres (Neon on Vercel) via the `pg` package.
function pgDb(connectionString) {
  const { Pool } = require('pg');
  const pool = new Pool(pgOptions(connectionString));
  return {
    query: async (text, params) => (await pool.query(text, params)).rows,
    tx: async fn => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(async (text, params) => (await client.query(text, params)).rows);
        await client.query('COMMIT');
        return out;
      } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
      finally { client.release(); }
    },
  };
}

module.exports = { createHandler, pgDb, pgOptions };
