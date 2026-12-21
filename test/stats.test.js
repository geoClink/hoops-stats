// Stat math from the page script (public/main.js), run in a sandbox with a fake browser.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadPage() {
  const el = () => ({ hidden: false, textContent: '', innerHTML: '', onclick: null, focus() {}, setAttribute() {}, classList: { toggle() {} } });
  const ctx = vm.createContext({
    console, URLSearchParams, setTimeout,
    document: { addEventListener() {}, getElementById: el, querySelector: el, querySelectorAll: () => [], createElement: el, head: { append() {} }, body: { append() {} } },
    location: { search: '', hash: '' }, history: { replaceState() {} },
    localStorage: {}, sessionStorage: {}, navigator: { onLine: true },
    window: { addEventListener() {}, scrollTo() {} },
    fetch: () => new Promise(() => {}), // boot() waits forever: no network in tests
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/main.js'), 'utf8'), ctx);
  return code => vm.runInContext(code, ctx);
}
const run = loadPage();

const line = (o = {}) => ({ fg2m: 0, fg2a: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, ...o });
const setData = data => run(`state.data = ${JSON.stringify({ season: { id: 1, name: 'Test', team: 'T' }, players: [], games: [], stats: [], practices: [], practice_attendance: [], game_attendance: [], ...data })};`);

test('points: 2 per 2-pointer, 3 per 3-pointer, 1 per free throw', () => {
  assert.equal(run(`pts(${JSON.stringify(line({ fg2m: 3, fg3m: 2, ftm: 1 }))})`), 13);
  assert.equal(run(`pts(${JSON.stringify(line())})`), 0);
});

test('percent and average show a dash instead of dividing by zero', () => {
  assert.equal(run('pct(1, 3)'), '33%');
  assert.equal(run('pct(0, 0)'), '–');
  assert.equal(run('avg(7, 2)'), '3.5');
  assert.equal(run('avg(5, 0)'), '–');
});

test('totals add up every stat and field goals include threes', () => {
  const t = run(`totals(${JSON.stringify([line({ fg2m: 2, fg2a: 5, fg3m: 1, fg3a: 2, reb: 4 }), line({ fg2m: 1, fg2a: 1, ftm: 2, fta: 2, reb: 1 })])})`);
  assert.equal(t.gp, 2);
  assert.equal(t.pts, 2 * 3 + 3 * 1 + 2);
  assert.equal(t.reb, 5);
  assert.equal(t.fgm, 4);
  assert.equal(t.fga, 8);
});

test('improvement compares the first half of games with the second half', () => {
  const lines = [2, 4, 6, 8].map(p => ({ ...line({ fg2m: p / 2, fg2a: p }), pts: p }));
  const imp = run(`improvement(${JSON.stringify(lines)})`);
  const points = imp.find(r => r.k === 'pts');
  assert.equal(points.early, 3); // (2 + 4) / 2
  assert.equal(points.late, 7);  // (6 + 8) / 2
  assert.equal(imp.find(r => r.k === 'fgp').early, 50);
  assert.equal(run(`improvement(${JSON.stringify(lines.slice(0, 1))})`), null, 'needs at least two games');
});

test('game result is W, L, T, or blank before a score is entered', () => {
  assert.equal(run(`result({ team_score: 20, opp_score: 12 })`), 'W');
  assert.equal(run(`result({ team_score: 8, opp_score: 12 })`), 'L');
  assert.equal(run(`result({ team_score: 10, opp_score: 10 })`), 'T');
  assert.equal(run(`result({ team_score: null, opp_score: null })`), '');
});

test('attendance uses the game list when taken, otherwise who has stats', () => {
  setData({
    games: [{ id: 1, date: '2026-01-03', team_score: 10, opp_score: 8 }, { id: 2, date: '2026-01-10', team_score: 12, opp_score: 9 }],
    stats: [{ game_id: 1, player_id: 7, ...line() }, { game_id: 2, player_id: 7, ...line() }],
    game_attendance: [{ game_id: 2, player_id: 8 }], // game 2 has a list, and player 7 isn't on it
    practices: [{ id: 1, date: '2026-01-01' }, { id: 2, date: '2999-01-01' }], // the future practice doesn't count yet
    practice_attendance: [{ practice_id: 1, player_id: 7 }],
  });
  const a = run('attendance(7)');
  assert.deepEqual({ ...a }, { gHere: 1, gTotal: 2, pHere: 1, pTotal: 1 });
});

test('badges: first basket, season high, double digits, points milestone', () => {
  const games = [1, 2, 3].map(i => ({ id: i, date: `2026-01-0${i}`, opponent: 'Opp', team_score: 30, opp_score: 20 }));
  setData({
    players: [{ id: 7, name: 'Sam', number: '4' }], games,
    stats: [
      { game_id: 1, player_id: 7, ...line({ fg2m: 1, fg2a: 3 }) },   // 2 pts: first basket
      { game_id: 2, player_id: 7, ...line({ fg2m: 5, fg2a: 8 }) },   // 10 pts: season high + double digits
      { game_id: 3, player_id: 7, ...line({ fg2m: 7, fg2a: 9 }) },   // 14 pts: 25 points this season
    ],
  });
  const titles = run('badges(7)').map(b => b.title);
  assert.ok(titles.includes('First basket'), titles.join(' | '));
  assert.ok(titles.some(t => t.startsWith('Double digits: 10')), titles.join(' | '));
  assert.ok(titles.some(t => t.startsWith('Season high: 14 points')), titles.join(' | '));
  assert.ok(titles.includes('25 points this season'), titles.join(' | '));
});

test('a stat nobody has all season shows a dash; a tracked stat keeps its 0', () => {
  setData({ stats: [{ game_id: 1, player_id: 1, ...line({ fg2a: 2, blk: 1 }) }, { game_id: 1, player_id: 2, ...line() }] });
  const zero = JSON.stringify(line());
  assert.equal(run(`num(${zero}, 'blk')`), 0);
  assert.match(run(`num(${zero}, 'tov')`), /Not tracked/);
  assert.match(run(`shots(${zero}, 'ftm', 'fta')`), /Not tracked/);
  // A parent's page only has their child's lines, so the server's list decides.
  setData({ tracked: ['stl', 'fta'], stats: [{ game_id: 1, player_id: 1, ...line() }] });
  assert.equal(run(`num(${zero}, 'stl')`), 0);
  assert.equal(run(`shots(${zero}, 'ftm', 'fta')`), '0-0');
});
