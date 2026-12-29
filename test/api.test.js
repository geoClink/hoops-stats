// The real API (lib/api.js) against a throwaway in-memory Postgres (PGlite).
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { createHandler } = require('../lib/api');

let handle;
before(async () => {
  const pg = await PGlite.create(); // in memory: nothing is written to disk
  handle = createHandler({
    query: async (text, params) => (await pg.query(text, params)).rows,
    tx: fn => pg.transaction(t => fn(async (text, params) => (await t.query(text, params)).rows)),
  });
});

let ipCount = 0;
// Calls the API like a browser would. `as` is a cookie string from an earlier login.
async function call(method, path, body, as = '', ip = `10.0.0.${++ipCount % 250}`) {
  const headers = { cookie: as, 'x-forwarded-for': ip };
  const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s) { this.body = s; } };
  await handle({ method, headers, body: body ?? (method === 'GET' ? undefined : {}), socket: {} }, res, '/api' + path);
  const cookie = /sid=[a-f0-9]+/.exec(res.headers['set-cookie'] || '')?.[0];
  return { status: res.statusCode, data: JSON.parse(res.body || '{}'), cookie };
}
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };

let admin, seasonId, kidA, kidB, gameId;

test('first visit creates the admin; a second setup is refused', async () => {
  assert.equal(ok(await call('GET', '/me')).needsSetup, true);
  const r = await call('POST', '/setup', { username: 'coach', password: 'longpassword' });
  ok(r); admin = r.cookie;
  assert.match(admin, /^sid=/);
  assert.equal((await call('POST', '/setup', { username: 'x', password: 'longpassword' })).status, 403);
  assert.equal(ok(await call('GET', '/me', undefined, admin)).user.role, 'admin');
});

test('the admin sets up a season, two players and a game', async () => {
  seasonId = ok(await call('POST', '/seasons', { name: 'Winter', team: 'Hawks' }, admin)).id;
  kidA = ok(await call('POST', '/players', { season_id: seasonId, name: 'Alex', number: '3' }, admin)).id;
  kidB = ok(await call('POST', '/players', { season_id: seasonId, name: 'Blair', number: '5' }, admin)).id;
  gameId = ok(await call('POST', '/games', {
    season_id: seasonId, date: '2026-01-10', opponent: 'Owls', team_score: 7, opp_score: 4,
    lines: [{ player_id: kidA, fg2m: 2, fg2a: 4 }, { player_id: kidB, fg3m: 1, fg3a: 2 }], present: [kidA, kidB],
  }, admin)).id;
  const d = ok(await call('GET', `/seasons/${seasonId}`, undefined, admin));
  assert.equal(d.players.length, 2);
  assert.equal(d.stats.length, 2);
  assert.equal(d.game_attendance.length, 2);
});

test('wrong passwords fail, and repeated failures are blocked', async () => {
  const ip = '192.168.1.1';
  assert.equal((await call('POST', '/login', { username: 'coach', password: 'nope' }, '', ip)).status, 401);
  let last;
  for (let i = 0; i < 10; i++) last = await call('POST', '/login', { username: 'coach', password: 'nope' }, '', ip);
  assert.equal(last.status, 429);
  ok(await call('POST', '/login', { username: 'coach', password: 'longpassword' })); // other addresses still work
});

test('nobody gets data without logging in', async () => {
  assert.equal((await call('GET', '/seasons')).status, 401);
  assert.equal((await call('GET', `/seasons/${seasonId}`, undefined, 'sid=deadbeef')).status, 401);
});

test('a view-only login can read but not change anything', async () => {
  ok(await call('POST', '/users', { username: 'helper', password: 'longpassword', role: 'viewer' }, admin));
  const viewer = (await call('POST', '/login', { username: 'helper', password: 'longpassword' })).cookie;
  assert.equal(ok(await call('GET', `/seasons/${seasonId}`, undefined, viewer)).players.length, 2);
  assert.equal((await call('DELETE', `/games/${gameId}`, undefined, viewer)).status, 403);
  assert.equal((await call('GET', '/users', undefined, viewer)).status, 403);
});

test("a parent sees only their own child's players, stats and attendance", async () => {
  ok(await call('POST', '/users', { username: 'alex-mom', password: 'longpassword', role: 'parent', player_ids: [kidA] }, admin));
  const parent = (await call('POST', '/login', { username: 'alex-mom', password: 'longpassword' })).cookie;
  const d = ok(await call('GET', `/seasons/${seasonId}`, undefined, parent));
  assert.deepEqual(d.players.map(p => p.id), [kidA]);
  assert.ok(d.stats.every(s => s.player_id === kidA) && d.stats.length === 1);
  assert.ok(d.game_attendance.every(a => a.player_id === kidA));
  // The other child's 3-pointer means the team tracks 3s, though this parent never sees that line.
  assert.deepEqual(d.tracked, ['fg2m', 'fg2a', 'fg3m', 'fg3a']);
  assert.equal((await call('PUT', `/players/${kidB}`, { name: 'Hacked', number: '0' }, parent)).status, 403);
});

test("a parent can't open a season their child isn't in", async () => {
  const other = ok(await call('POST', '/seasons', { name: 'Summer', team: 'Hawks' }, admin)).id;
  ok(await call('POST', '/players', { season_id: other, name: 'Casey', number: '9' }, admin));
  const parent = (await call('POST', '/login', { username: 'alex-mom', password: 'longpassword' })).cookie;
  assert.deepEqual(ok(await call('GET', '/seasons', undefined, parent)).map(s => s.id), [seasonId]);
  assert.equal((await call('GET', `/seasons/${other}`, undefined, parent)).status, 404);
});

test('copying the roster to a new season keeps parents linked to their child', async () => {
  const next = ok(await call('POST', '/seasons', { name: 'Next winter', team: 'Hawks', copyPlayersFrom: seasonId }, admin)).id;
  const parent = (await call('POST', '/login', { username: 'alex-mom', password: 'longpassword' })).cookie;
  const d = ok(await call('GET', `/seasons/${next}`, undefined, parent));
  assert.deepEqual(d.players.map(p => p.name), ['Alex']);
});

test('sheet photos: coaches add them, view-only can look, parents never get them', async () => {
  const image = Buffer.alloc(300, 7).toString('base64');
  const sheet = ok(await call('POST', `/games/${gameId}/sheets`, { media_type: 'image/jpeg', image }, admin));
  assert.equal(sheet.game_id, gameId);

  const viewer = (await call('POST', '/login', { username: 'helper', password: 'longpassword' })).cookie;
  assert.deepEqual(ok(await call('GET', `/seasons/${seasonId}`, undefined, viewer)).sheets.map(x => x.id), [sheet.id]);
  const res = { headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b; } };
  await handle({ method: 'GET', headers: { cookie: viewer }, socket: {} }, res, `/api/sheets/${sheet.id}`);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'image/jpeg');
  assert.equal(Buffer.compare(res.body, Buffer.from(image, 'base64')), 0);
  assert.equal((await call('POST', `/games/${gameId}/sheets`, { media_type: 'image/jpeg', image }, viewer)).status, 403);
  assert.equal((await call('DELETE', `/sheets/${sheet.id}`, undefined, viewer)).status, 403);

  const parent = (await call('POST', '/login', { username: 'alex-mom', password: 'longpassword' })).cookie;
  assert.deepEqual(ok(await call('GET', `/seasons/${seasonId}`, undefined, parent)).sheets, []);
  assert.equal((await call('GET', `/sheets/${sheet.id}`, undefined, parent)).status, 403);

  assert.equal((await call('POST', `/games/${gameId}/sheets`, { media_type: 'image/gif', image }, admin)).status, 400);
  ok(await call('DELETE', `/sheets/${sheet.id}`, undefined, admin));
  assert.deepEqual(ok(await call('GET', `/seasons/${seasonId}`, undefined, admin)).sheets, []);
});

test('the team handout note is saved with the season, and only coaches can change it', async () => {
  ok(await call('PUT', `/seasons/${seasonId}/handout`, { note: 'Proud of you!', coach: 'Coach Kim', p7: 'Great hustle!', extra: 'dropped' }, admin));
  const h = JSON.parse(ok(await call('GET', `/seasons/${seasonId}`, undefined, admin)).season.handout);
  assert.deepEqual(h, { note: 'Proud of you!', coach: 'Coach Kim', p7: 'Great hustle!' });
  const viewer = (await call('POST', '/login', { username: 'helper', password: 'longpassword' })).cookie;
  assert.equal((await call('PUT', `/seasons/${seasonId}/handout`, { note: 'x' }, viewer)).status, 403);
});

test('deleting a season removes everything in it and leaves other seasons alone', async () => {
  const id = ok(await call('POST', '/seasons', { name: 'Old', team: 'Hawks' }, admin)).id;
  const kid = ok(await call('POST', '/players', { season_id: id, name: 'Robin', number: '7' }, admin)).id;
  const game = ok(await call('POST', '/games', { season_id: id, date: '2026-02-01', opponent: 'Bears' }, admin)).id;
  ok(await call('POST', '/users', { username: 'robin-dad', password: 'longpassword', role: 'parent', player_ids: [kid] }, admin));
  const parent = (await call('POST', '/login', { username: 'robin-dad', password: 'longpassword' })).cookie;
  const before = ok(await call('GET', `/seasons/${seasonId}`, undefined, admin));
  ok(await call('DELETE', `/seasons/${id}`, undefined, admin));
  assert.equal((await call('GET', `/seasons/${id}`, undefined, admin)).status, 404);
  assert.notEqual((await call('PUT', `/games/${game}/stats`, { stats: [] }, admin)).status, 200);
  assert.deepEqual(ok(await call('GET', '/seasons', undefined, parent)), [], 'the parent login is left with nothing to see');
  assert.deepEqual(ok(await call('GET', `/seasons/${seasonId}`, undefined, admin)), before);
  const u = ok(await call('GET', '/users', undefined, admin)).find(x => x.username === 'robin-dad');
  assert.deepEqual(u.player_ids || [], []);
  ok(await call('DELETE', `/users/${u.id}`, undefined, admin));
});

test('logging out ends the session', async () => {
  const r = await call('POST', '/login', { username: 'coach', password: 'longpassword' });
  ok(await call('POST', '/logout', undefined, r.cookie));
  assert.equal((await call('GET', '/seasons', undefined, r.cookie)).status, 401);
});

// Standard 15 (access): a sweep over every route. Logged out, everything but sign-in is refused; view-only and
// parent logins can't change anything or reach admin pages, and can't turn themselves into admins.
const WRITES = () => [
  ['POST', '/seasons', { name: 'X' }], ['PUT', `/seasons/${seasonId}`, { name: 'X' }], ['DELETE', `/seasons/${seasonId}`],
  ['PUT', `/seasons/${seasonId}/handout`, { note: 'x' }],
  ['POST', '/players', { season_id: seasonId, name: 'X', number: '1' }], ['PUT', `/players/${kidA}`, { name: 'X' }], ['DELETE', `/players/${kidA}`],
  ['POST', '/games', { season_id: seasonId, date: '2026-01-01', opponent: 'X' }], ['PUT', `/games/${gameId}`, { opponent: 'X' }], ['DELETE', `/games/${gameId}`],
  ['POST', '/practices', { season_id: seasonId, date: '2026-01-01' }],
  ['POST', `/games/${gameId}/sheets`, { media_type: 'image/jpeg', image: 'A'.repeat(200) }],
  ['POST', '/scan', { media_type: 'image/jpeg', image: 'A'.repeat(200), season_id: seasonId }],
  ['POST', '/users', { username: 'sneaky', password: 'longpassword', role: 'admin' }], ['PUT', '/users/1', { player_ids: [kidB] }], ['DELETE', '/users/1'],
];

test('access sweep: logged out, every data route is refused', async () => {
  for (const [m, p, b] of [['GET', '/seasons'], ['GET', `/seasons/${seasonId}`], ['GET', '/users'], ['GET', '/sheets/1'], ['POST', '/password', { password: 'x', new_password: 'longpassword2' }], ...WRITES()]) {
    assert.equal((await call(m, p, b)).status, 401, `${m} ${p} without a login`);
  }
});

test('access sweep: view-only and parent logins change nothing and never reach admin routes', async () => {
  const viewer = (await call('POST', '/login', { username: 'helper', password: 'longpassword' })).cookie;
  const parent = (await call('POST', '/login', { username: 'alex-mom', password: 'longpassword' })).cookie;
  for (const [who, as] of [['view-only', viewer], ['parent', parent]]) {
    for (const [m, p, b] of WRITES()) assert.equal((await call(m, p, b, as)).status, 403, `${who}: ${m} ${p}`);
    assert.equal((await call('GET', '/users', undefined, as)).status, 403, `${who}: GET /users`);
  }
  // Nothing changed, and nobody became an admin.
  const d = ok(await call('GET', `/seasons/${seasonId}`, undefined, admin));
  assert.ok(d.players.some(p => p.id === kidA && p.name === 'Alex'));
  assert.ok(!ok(await call('GET', '/users', undefined, admin)).some(u => u.username === 'sneaky'));
  assert.equal((await call('POST', '/setup', { username: 'sneaky', password: 'longpassword' })).status, 403);
});
