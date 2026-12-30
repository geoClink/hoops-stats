// Hoops Stats front end — plain JS, hash routes.
const $app = document.getElementById('app');
const state = { me: null, seasons: [], seasonId: null, data: null };

const STATS = [
  ['fg2m', '2PM', '2-pt made'], ['fg2a', '2PA', '2-pt attempts'],
  ['fg3m', '3PM', '3-pt made'], ['fg3a', '3PA', '3-pt attempts'],
  ['ftm', 'FTM', 'Free throws made'], ['fta', 'FTA', 'Free throw attempts'],
  ['reb', 'REB', 'Rebounds'], ['ast', 'AST', 'Assists'], ['stl', 'STL', 'Steals'],
  ['blk', 'BLK', 'Blocks'], ['tov', 'TO', 'Turnovers'], ['pf', 'PF', 'Fouls'],
];
const TRACK = [['pts', 'Points'], ['reb', 'Rebounds'], ['ast', 'Assists'], ['stl', 'Steals'], ['blk', 'Blocks'], ['tov', 'Turnovers']];

// ---------- helpers ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const setOn = (el, on) => { el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); };
// Screen readers: read out toasts, and move focus to the new page's heading after navigating.
const announce = msg => { const el = document.getElementById('srLive'); el.textContent = ''; setTimeout(() => el.textContent = msg, 50); };
const isAdmin = () => state.me?.role === 'admin';
const isParent = () => state.me?.role === 'parent';
const ROLE_LABEL = { admin: 'Can edit', viewer: 'View only', parent: 'Parent' };
const pts = l => 2 * l.fg2m + 3 * l.fg3m + l.ftm;
const pct = (m, a) => a ? Math.round(100 * m / a) + '%' : '–';
// A stat nobody on the team has all season wasn't being counted: show a dash, not 0.
const tracked = k => state.data.tracked ? state.data.tracked.includes(k) : state.data.stats.some(l => l[k] > 0);
const NOT_TRACKED = '<span class="muted" title="Not tracked"><span aria-hidden="true">–</span><span class="sr-only">Not tracked</span></span>';
const num = (l, k) => tracked(k) ? l[k] : NOT_TRACKED;
const shots = (l, m, a) => tracked(m) || tracked(a) ? `${l[m]}-${l[a]}` : NOT_TRACKED;
const canChart = ([k]) => !STATS.some(([x]) => x === k) || tracked(k);
const avg = (n, gp) => gp ? (n / gp).toFixed(1) : '–';
const fmtDate = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const longDate = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });
const fmtTime = t => t ? new Date(`2000-01-01T${t}`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
// A game counts once it has a score or any player stats; otherwise it's just on the schedule.
const isPlayed = g => g.team_score != null || state.data.stats.some(s => s.game_id === g.id);
const playedGames = () => state.data.games.filter(isPlayed);
const playerLabel = p => (p.number !== '' ? `#${p.number} ` : '') + p.name;
const todayStr = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

// ---------- attendance ----------
// Who was at a game: the attendance list if one was taken, otherwise anyone with stats.
function presentAtGame(g, pid) {
  const rows = state.data.game_attendance.filter(a => a.game_id === g.id);
  return rows.length ? rows.some(a => a.player_id === pid) : state.data.stats.some(s => s.game_id === g.id && s.player_id === pid);
}
function attendance(pid) {
  const games = playedGames(), past = state.data.practices.filter(pr => pr.date <= todayStr());
  return {
    gHere: games.filter(g => presentAtGame(g, pid)).length, gTotal: games.length,
    pHere: past.filter(pr => state.data.practice_attendance.some(a => a.practice_id === pr.id && a.player_id === pid)).length,
    pTotal: past.length,
  };
}
const attText = (here, total) => total ? `${here}/${total}` : '–';

// ---------- badges ----------
// Milestones a player earned this season, oldest first. Worked out from the stats; nothing extra is stored.
function badges(pid) {
  const out = [], best = { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0 };
  const names = { pts: 'points', reb: 'rebounds', ast: 'assists', stl: 'steals', blk: 'blocks' };
  let basket = false, three = false, ft = false, season = 0;
  playerLines(pid).forEach((l, i) => {
    const when = `${fmtDate(l.game.date)} vs ${l.game.opponent || 'Opponent'}`;
    const add = (title, kind) => out.push({ title, when, kind });
    if (!basket && l.fg2m + l.fg3m > 0) { basket = true; add('First basket', 'first'); }
    if (!three && l.fg3m > 0) { three = true; add('First 3-pointer', 'first'); }
    if (!ft && l.ftm > 0) { ft = true; add('First free throw', 'first'); }
    for (const k of Object.keys(best)) {
      if (i > 0 && l[k] > best[k] && l[k] >= 2) add(`Season high: ${l[k]} ${names[k]}`, 'high');
      best[k] = Math.max(best[k], l[k]);
    }
    if (l.pts >= 10) add(`Double digits: ${l.pts} points`, 'big');
    if (l.reb >= 8) add(`${l.reb} rebounds in a game`, 'big');
    if (l.ast >= 5) add(`${l.ast} assists in a game`, 'big');
    if (l.stl >= 5) add(`${l.stl} steals in a game`, 'big');
    if (l.blk >= 3) add(`${l.blk} blocks in a game`, 'big');
    const before = season; season += l.pts;
    for (const m of [25, 50, 100, 150, 200]) if (before < m && season >= m) add(`${m} points this season`, 'total');
  });
  const a = attendance(pid);
  if (a.pTotal >= 5 && a.pHere === a.pTotal) out.push({ title: 'Never missed a practice', when: `${a.pTotal} practices`, kind: 'team' });
  return out;
}
function badgeList(pid, max) {
  const all = badges(pid).reverse();
  if (!all.length) return '<p class="muted small">Badges appear here as milestones happen: first basket, season highs and more.</p>';
  return `<div class="badges">${all.slice(0, max || all.length).map(b => `<div class="badge badge-${b.kind}"><span class="medal" aria-hidden="true"></span>
    <div><b>${esc(b.title)}</b><small>${esc(b.when)}</small></div></div>`).join('')}</div>`;
}

// Demo: ?demo in the link, or the button on the login page. Runs on made-up data in this tab only.
if (new URLSearchParams(location.search).has('demo')) { sessionStorage.demo = '1'; history.replaceState(null, '', '/' + location.hash); }
const inDemo = () => sessionStorage.demo === '1';
function loadDemo() {
  if (window.demoApi) return Promise.resolve();
  return new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = '/demo.js?v=2'; sc.onload = ok; sc.onerror = () => no(new Error('Could not load the demo')); document.head.append(sc); });
}
const OFFLINE_MSG = 'No connection. Check your signal, then try again.';
const SERVER_MSG = 'The server had a problem. Try again in a moment.';
async function api(path, opts = {}) {
  if (inDemo()) { await loadDemo(); return window.demoApi(path, opts); }
  let res;
  try {
    res = await fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : {},
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch { throw new Error(OFFLINE_MSG); } // no connection: never show the browser's raw "Failed to fetch"
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') { state.me = null; route(); }
  if (!res.ok) throw new Error(data.error || (res.status >= 500 ? SERVER_MSG : 'That didn’t work. Try again.'));
  return data;
}
function toast(msg, bad) {
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : '');
  t.textContent = msg;
  t.setAttribute('aria-hidden', 'true');
  document.body.append(t);
  announce(msg);
  setTimeout(() => t.remove(), 2600);
}
// Shrinks a phone photo to a JPEG small enough to upload, and returns it as base64.
async function shrinkPhoto(file, max = 1800) {
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error("That file isn't a photo this browser can open"); }
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
// Paper sheet photos kept with a game. Parents never receive them (the server leaves them out).
const sheetsFor = gid => (state.data?.sheets || []).filter(x => x.game_id === gid);
const sheetUrl = x => x.url || `/api/sheets/${x.id}`;
function sheetGallery(list, { editable = false } = {}) {
  if (!list.length) return '<p class="muted small">No sheet photos yet.</p>';
  return `<div class="sheet-list">${list.map((x, i) => `<figure class="sheet">
    <a href="${esc(sheetUrl(x))}" target="_blank" rel="noopener"><img src="${esc(sheetUrl(x))}" alt="Paper stat sheet, photo ${i + 1}" loading="lazy"></a>
    <figcaption>${x.pending ? 'Will be saved with the game' : `Added ${fmtDate(new Date(Number(x.added_at)).toISOString().slice(0, 10))}`}${editable ? ` · <button type="button" class="link danger" data-del-sheet="${x.id ?? ''}" data-pending="${x.pending ? i : ''}">Remove</button>` : ''}</figcaption>
  </figure>`).join('')}</div>`;
}
function formData(form) { return Object.fromEntries(new FormData(form)); }

// ---------- stats math ----------
function totals(lines) {
  const t = { gp: lines.length, pts: 0 };
  STATS.forEach(([k]) => t[k] = 0);
  for (const l of lines) { STATS.forEach(([k]) => t[k] += l[k]); t.pts += pts(l); }
  t.fgm = t.fg2m + t.fg3m; t.fga = t.fg2a + t.fg3a;
  return t;
}
function playerLines(pid) {
  const { games, stats } = state.data;
  return games.map(g => {
    const l = stats.find(s => s.game_id === g.id && s.player_id === pid);
    return l ? { ...l, pts: pts(l), game: g } : null;
  }).filter(Boolean);
}
// Compare first half of games played vs second half.
function improvement(lines) {
  if (lines.length < 2) return null;
  const half = Math.floor(lines.length / 2);
  const a = totals(lines.slice(0, half)), b = totals(lines.slice(lines.length - half));
  return TRACK.map(([k, label]) => ({ k, label, early: a[k] / a.gp, late: b[k] / b.gp }))
    .concat([{ k: 'fgp', label: 'Field goal %', early: a.fga ? 100 * a.fgm / a.fga : null, late: b.fga ? 100 * b.fgm / b.fga : null, isPct: true },
             { k: 'ftp', label: 'Free throw %', early: a.fta ? 100 * a.ftm / a.fta : null, late: b.fta ? 100 * b.ftm / b.fta : null, isPct: true }]);
}
function result(g) {
  if (g.team_score == null || g.opp_score == null) return '';
  return g.team_score > g.opp_score ? 'W' : g.team_score < g.opp_score ? 'L' : 'T';
}

// Rows for an early-vs-late table; lowerIsBetter marks stats where going down is good.
function impRowsHtml(imp) {
  const fmt = (v, isPct) => v == null ? '–' : isPct ? Math.round(v) + '%' : v.toFixed(1);
  return imp.map(r => {
    if (!canChart([r.k])) return `<tr><td class="left">${r.label}</td><td>${NOT_TRACKED}</td><td>${NOT_TRACKED}</td><td></td></tr>`;
    let cls = '', arrow = '';
    if (r.early != null && r.late != null && Math.abs(r.late - r.early) >= (r.isPct ? 1 : 0.1)) {
      const up = r.late > r.early;
      const good = r.k === 'tov' || r.lowerIsBetter ? !up : up;
      cls = good ? 'up' : 'down'; arrow = up ? '▲' : '▼';
    }
    return `<tr><td class="left">${r.label}</td><td>${fmt(r.early, r.isPct)}</td><td>${fmt(r.late, r.isPct)}</td><td class="${cls}">${arrow}</td></tr>`;
  }).join('');
}
// One line per played game: the whole team's stats added up, plus the final score.
function teamLines() {
  const { stats } = state.data;
  return playedGames().map(g => {
    const t = totals(stats.filter(s => s.game_id === g.id));
    return { ...t, game: g, score: g.team_score ?? t.pts, allowed: g.opp_score,
      fgp: t.fga ? Math.round(100 * t.fgm / t.fga) : null };
  });
}
const TEAM_TRACK = [['score', 'Points scored'], ['allowed', 'Points allowed'], ['reb', 'Rebounds'], ['stl', 'Steals'],
  ['ast', 'Assists'], ['fga', 'Shots taken'], ['fgp', 'Shooting %'], ['blk', 'Blocks']];
function teamChart(lines, k) {
  const label = TEAM_TRACK.find(([x]) => x === k)[1];
  const use = lines.filter(l => l[k] != null);
  return lineChart(use.map(l => l[k]), use.map(l => fmtDate(l.game.date)), { title: label + (k === 'fgp' ? ' by game' : ' per game') });
}
function teamSection() {
  const lines = teamLines();
  if (!lines.length) return '';
  const t = totals(lines), n = lines.length;
  const scored = lines.reduce((a, l) => a + l.score, 0);
  const allowedGames = lines.filter(l => l.allowed != null);
  const allowed = allowedGames.reduce((a, l) => a + l.allowed, 0);
  const half = Math.floor(n / 2);
  let imp = improvement(lines);
  if (imp) {
    const early = lines.slice(0, half), late = lines.slice(n - half);
    const per = (ls, k) => { const u = ls.filter(l => l[k] != null); return u.length ? u.reduce((a, l) => a + l[k], 0) / u.length : null; };
    imp = [{ k: 'score', label: 'Points scored', early: per(early, 'score'), late: per(late, 'score') },
           { k: 'allowed', label: 'Points allowed', early: per(early, 'allowed'), late: per(late, 'allowed'), lowerIsBetter: true },
           ...imp.filter(r => r.k !== 'pts' && r.k !== 'ftp')];
  }
  return `
  <h2>Team progress <span class="muted small">— the whole team, game by game</span></h2>
  <div class="tiles small-tiles">
    <div class="tile"><span class="tile-label">Points scored</span><strong>${avg(scored, n)}</strong><span class="muted">per game</span></div>
    <div class="tile"><span class="tile-label">Points allowed</span><strong>${avg(allowed, allowedGames.length)}</strong><span class="muted">per game</span></div>
    <div class="tile"><span class="tile-label">Rebounds</span><strong>${avg(t.reb, n)}</strong><span class="muted">per game</span></div>
    <div class="tile"><span class="tile-label">Steals</span><strong>${avg(t.stl, n)}</strong><span class="muted">per game</span></div>
    <div class="tile"><span class="tile-label">Assists</span><strong>${avg(t.ast, n)}</strong><span class="muted">per game</span></div>
    <div class="tile"><span class="tile-label">Shooting</span><strong>${pct(t.fgm, t.fga)}</strong><span class="muted">${avg(t.fga, n)} shots per game</span></div>
  </div>
  <div class="two-col">
    <div><div class="no-print chart-pick" id="teamPick">${TEAM_TRACK.filter(canChart).map(([k, l], i) => `<button type="button" class="chip ${i ? '' : 'on'}" aria-pressed="${!i}" data-k="${k}">${l}</button>`).join('')}</div>
      <div id="teamChart">${teamChart(lines, 'score')}</div></div>
    <div>${imp ? `<h3>Getting better?</h3><p class="muted small">Team average per game in the ${half === 1 ? 'first game vs. the last game' : `first ${half} vs. the last ${half} games`}.</p>
      <div class="scroll-x" role="region" tabindex="0" aria-label="Early and late season"><table class="stats imp"><thead><tr><th class="left"></th><th>Early</th><th>Late</th><th></th></tr></thead><tbody>${impRowsHtml(imp)}</tbody></table></div>`
      : '<p class="muted">Early-vs-late comparison shows up after 2 or more games.</p>'}</div>
  </div>
  <h3>Team game by game</h3>
  <div class="table-wrap" role="region" tabindex="0" aria-label="Team game by game"><table class="stats">
    <thead><tr><th class="left">Date</th><th class="left">Opponent</th><th>Score</th><th>FG</th><th>FG%</th><th>FT</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th></tr></thead>
    <tbody>${lines.map(l => { const r = result(l.game); return `<tr><td class="left">${fmtDate(l.game.date)}</td><td class="left">${esc(l.game.opponent || 'Opponent')}</td>
      <td>${r ? `<b class="res res-${r}">${r}</b> ${l.game.team_score}–${l.game.opp_score}` : l.score}</td><td>${l.fgm}-${l.fga}</td><td>${pct(l.fgm, l.fga)}</td><td>${shots(l, 'ftm', 'fta')}</td>
      <td>${num(l, 'reb')}</td><td>${num(l, 'ast')}</td><td>${num(l, 'stl')}</td><td>${num(l, 'blk')}</td><td>${num(l, 'tov')}</td></tr>`; }).join('')}</tbody>
  </table></div>`;
}

// Empty state: what it is, why it's empty, and one thing to do about it (when the viewer can).
const emptyNote = (what, why, action = '') => `<div class="empty-note"><p><strong>${what}</strong> ${why}</p>${action}</div>`;
const enterGame = () => isAdmin() ? '<a class="button" href="#/game/new">Enter a game</a>' : '';

// ---------- chart ----------
function lineChart(values, labels, { height = 180, title = '' } = {}) {
  const w = 640, h = height, pad = { l: 34, r: 26, t: 18, b: 30 };
  if (!values.length) return emptyNote('No games yet.', 'The chart fills in once a game has a score.', enterGame());
  const max = Math.max(4, ...values);
  const step = Math.ceil(max / 4);
  const top = step * 4;
  const x = i => pad.l + (values.length === 1 ? (w - pad.l - pad.r) / 2 : i * (w - pad.l - pad.r) / (values.length - 1));
  const y = v => pad.t + (h - pad.t - pad.b) * (1 - v / top);
  const grid = [0, 1, 2, 3, 4].map(i => `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(i * step)}" y2="${y(i * step)}" class="grid"/>
    <text x="${pad.l - 6}" y="${y(i * step) + 4}" class="axis" text-anchor="end">${i * step}</text>`).join('');
  const pathD = values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ');
  // Trend line (least squares)
  let trend = '';
  if (values.length >= 3) {
    const n = values.length, mx = (n - 1) / 2, my = values.reduce((a, b) => a + b, 0) / n;
    let num = 0, den = 0;
    values.forEach((v, i) => { num += (i - mx) * (v - my); den += (i - mx) ** 2; });
    const slope = num / den, b0 = my - slope * mx;
    const clamp = v => Math.max(0, Math.min(top, v));
    trend = `<line x1="${x(0)}" y1="${y(clamp(b0))}" x2="${x(n - 1)}" y2="${y(clamp(b0 + slope * (n - 1)))}" class="trend"/>`;
  }
  const every = Math.ceil(labels.length / 10);
  const dots = values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="4" class="dot"><title>${esc(labels[i])}: ${v}</title></circle>
    ${i % every === 0 ? `<text x="${x(i)}" y="${h - 10}" class="axis" text-anchor="middle">${esc(labels[i])}</text>` : ''}`).join('');
  return `<figure class="chart">${title ? `<figcaption>${esc(title)} ${trend ? '<span class="legend"><i class="lg-line"></i>each game <i class="lg-trend"></i>trend</span>' : ''}</figcaption>` : ''}
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}: ${values.map((v, i) => `${esc(labels[i])} ${v}`).join(', ')}">${grid}${trend}<path d="${pathD}" class="line" pathLength="1"/>${dots}</svg></figure>`;
}

// ---------- views ----------
function viewAuth(setup) {
  document.getElementById('topbar').hidden = true;
  $app.innerHTML = `
  <section class="auth">
    <div class="auth-card">
      <h1 class="brand big"><span class="ball" aria-hidden="true"></span>Hoops Stats</h1>
      <p class="muted">${setup ? 'First time here. Create the main (admin) account — you\'ll use it to enter stats.' : 'Log in to see the team\'s stats.'}</p>
      <form id="auth">
        <label>Username <input name="username" autocomplete="username" required></label>
        <label>Password <input name="password" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" minlength="${setup ? 8 : 1}" required></label>
        <p class="error" id="err"></p>
        <button class="primary wide">${setup ? 'Create account' : 'Log in'}</button>
      </form>
      ${setup ? '' : '<p class="demo-cta">Just looking? <button type="button" class="link" id="tryDemo">Try the demo</button> with a made-up team.</p>'}
      <p class="site-links muted"><a href="/privacy.html">Privacy</a> · <a href="/accessibility.html">Accessibility</a></p>
    </div>
  </section>`;
  document.getElementById('auth').onsubmit = async e => {
    e.preventDefault();
    try { await api(setup ? '/setup' : '/login', { method: 'POST', body: formData(e.target) }); await boot(); }
    catch (err) { document.getElementById('err').textContent = err.message; }
  };
  const demo = document.getElementById('tryDemo');
  if (demo) demo.onclick = () => { sessionStorage.demo = '1'; location.hash = '#/'; boot(); };
}

function seasonPicker() {
  if (!state.seasons.length) return '';
  return `<select id="seasonPick" class="no-print" aria-label="Season">${state.seasons.map(s =>
    `<option value="${s.id}" ${s.id === state.seasonId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`;
}
function bindSeasonPicker() {
  const sel = document.getElementById('seasonPick');
  if (sel) sel.onchange = async () => { state.seasonId = Number(sel.value); localStorage.seasonId = sel.value; await loadSeason(); route(); };
}

function noSeason() {
  $app.innerHTML = `<section class="empty"><h1>No season yet</h1>
    ${isAdmin() ? `<p>Start by creating a season and adding the players.</p><a class="button primary" href="#/settings">Set up a season</a>`
      : '<p>No season has been set up yet.</p>'}</section>`;
}

function viewSeason() {
  if (!state.data) return noSeason();
  const { season, players } = state.data;
  const games = playedGames();
  const upcoming = state.data.games.filter(g => !isPlayed(g));
  const rec = games.reduce((r, g) => { const x = result(g); if (x) r[x]++; return r; }, { W: 0, L: 0, T: 0 });
  const rows = players.map(p => ({ p, t: totals(playerLines(p.id)), a: attendance(p.id) }));
  const gameRow = g => {
    const r = result(g);
    return `<a class="game-row" href="#/game/${g.id}"><span class="date">${fmtDate(g.date)}${g.time ? `<small>${fmtTime(g.time)}</small>` : ''}</span>
      <span class="opp">vs ${esc(g.opponent || 'Opponent')}</span>
      <span class="score">${r ? `<b class="res res-${r}">${r}</b> ${g.team_score}–${g.opp_score}` : isPlayed(g) ? 'Stats entered' : isAdmin() ? '<span class="tag">Enter stats →</span>' : '<span class="tag">Upcoming</span>'}</span></a>`;
  };
  const leader = k => rows.filter(r => r.t.gp).sort((a, b) => b.t[k] - a.t[k])[0];
  const leaders = [['pts', 'Points'], ['reb', 'Rebounds'], ['ast', 'Assists'], ['stl', 'Steals']].map(([k, label]) => {
    const r = leader(k);
    return `<div class="tile"><span class="tile-label">${label} leader</span>
      <strong>${r && r.t[k] ? esc(r.p.name) : '–'}</strong><span class="muted">${r && r.t[k] ? `${r.t[k]} total · ${avg(r.t[k], r.t.gp)} per game` : ''}</span></div>`;
  }).join('');

  $app.innerHTML = `
  <div class="page-head">
    <div><h1>${esc(season.team || 'Our team')}</h1><p class="muted">${esc(season.name)} · ${games.length} game${games.length === 1 ? '' : 's'} played
      ${rec.W + rec.L + rec.T ? ` · Record <strong>${rec.W}-${rec.L}${rec.T ? '-' + rec.T : ''}</strong>` : ''}</p></div>
    <div class="actions">${seasonPicker()}${isAdmin() ? '<a class="button primary" href="#/game/new">+ Enter a game</a>' : ''}</div>
  </div>
  ${teamSection()}

  <h2>Player leaders</h2>
  <div class="tiles">${leaders}</div>

  <h2>Player season stats <span class="muted small">— click a player to see their progress</span></h2>
  <div class="table-wrap" role="region" tabindex="0" aria-label="Player season stats"><table class="stats">
    <thead><tr><th class="left">Player</th><th title="Games played">GP</th><th>PTS</th><th>PPG</th><th>REB</th><th>RPG</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th><th>PF</th><th>FG%</th><th>3P%</th><th>FT%</th><th title="Games attended">Att.</th><th title="Practices attended">Prac.</th></tr></thead>
    <tbody>${rows.map(({ p, t, a }) => `<tr>
      <td class="left"><a href="#/player/${p.id}">${esc(playerLabel(p))}</a></td><td>${t.gp}</td><td><strong>${t.pts}</strong></td><td>${avg(t.pts, t.gp)}</td>
      <td>${num(t, 'reb')}</td><td>${avg(t.reb, t.gp)}</td><td>${num(t, 'ast')}</td><td>${num(t, 'stl')}</td><td>${num(t, 'blk')}</td><td>${num(t, 'tov')}</td><td>${num(t, 'pf')}</td>
      <td>${pct(t.fgm, t.fga)}</td><td>${pct(t.fg3m, t.fg3a)}</td><td>${pct(t.ftm, t.fta)}</td>
      <td>${attText(a.gHere, a.gTotal)}</td><td>${attText(a.pHere, a.pTotal)}</td></tr>`).join('') ||
      `<tr><td colspan="16" class="muted">No players yet. ${isAdmin() ? '<a href="#/settings">Add players</a>' : ''}</td></tr>`}</tbody>
  </table></div>
  ${state.data.stats.length ? '<p class="muted small">A dash (–) means the stat isn\'t tracked, or there were no shots to count.</p>' : ''}

  <h2>Schedule</h2>
  ${isAdmin() ? `<form id="schedule" class="inline card">
    <label>Date <input type="date" name="date" required></label>
    <label>Time <input type="time" name="time"></label>
    <label class="grow">Playing against <input name="opponent" required placeholder="e.g. Lincoln Elementary"></label>
    <button class="primary">Add to schedule</button>
  </form>` : ''}
  <div class="games">${upcoming.map(gameRow).join('') || emptyNote('No upcoming games.', isAdmin() ? 'Add one with the form above and it shows here.' : 'Games show here once the coach adds them.')}</div>

  <h2>Results</h2>
  <div class="games">${games.slice().reverse().map(gameRow).join('') || emptyNote('No games played yet.', 'Each game shows here with its score once it is entered.', enterGame())}</div>

  <h2>Practices</h2>
  ${isAdmin() ? `<form id="addPractice" class="inline card">
    <label>Date <input type="date" name="date" value="${todayStr()}" required></label>
    <label>Time <input type="time" name="time"></label>
    <button class="primary">Add practice &amp; take attendance</button>
  </form>` : ''}
  <div class="games">${state.data.practices.slice().reverse().map(pr => {
    const n = state.data.practice_attendance.filter(a => a.practice_id === pr.id).length;
    return `<a class="game-row" href="#/practice/${pr.id}"><span class="date">${fmtDate(pr.date)}${pr.time ? `<small>${fmtTime(pr.time)}</small>` : ''}</span>
      <span class="opp">Practice</span><span class="score">${n ? `${n} of ${players.length} here` : pr.date > todayStr() ? '<span class="tag">Upcoming</span>' : 'No attendance yet'}</span></a>`;
  }).join('') || emptyNote('No practices yet.', isAdmin() ? 'Add one with the form above to take attendance.' : 'Practices show here once the coach adds them.')}</div>`;
  bindSeasonPicker();
  const addPr = document.getElementById('addPractice');
  if (addPr) addPr.onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await api('/practices', { method: 'POST', body: { ...formData(addPr), season_id: state.seasonId, present: [] } });
      await loadSeason(); location.hash = `#/practice/${r.id}`;
    } catch (err) { toast(err.message, true); }
  };
  const tLines = teamLines();
  $app.querySelectorAll('#teamPick .chip').forEach(b => b.onclick = () => {
    $app.querySelectorAll('#teamPick .chip').forEach(x => setOn(x, x === b));
    document.getElementById('teamChart').innerHTML = teamChart(tLines, b.dataset.k);
  });
  const sched = document.getElementById('schedule');
  if (sched) sched.onsubmit = async e => {
    e.preventDefault();
    try {
      await api('/games', { method: 'POST', body: { ...formData(sched), season_id: state.seasonId, lines: [] } });
      await loadSeason(); toast('Added to schedule'); viewSeason();
      document.querySelector('#schedule [name=date]').focus();
    } catch (err) { toast(err.message, true); }
  };
}

function viewGame(id) {
  if (!state.data) return noSeason();
  const { players, games, stats, season } = state.data;
  const today = new Date(); today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  const g = id === 'new' ? { date: today.toISOString().slice(0, 10), time: '', opponent: '', team_score: '', opp_score: '', notes: '' }
    : games.find(x => x.id === Number(id));
  if (!g) { $app.innerHTML = '<p>Game not found.</p>'; return; }
  const lineFor = pid => stats.find(s => s.game_id === g.id && s.player_id === pid);
  const noStatsYet = id === 'new' || !stats.some(s => s.game_id === g.id);

  if (!isAdmin()) {
    if (!isPlayed(g)) { $app.innerHTML = `<a href="#/" class="back">← Season</a><h1>vs ${esc(g.opponent || 'Opponent')}</h1>
      <p class="muted">${longDate(g.date)}${g.time ? ' · ' + fmtTime(g.time) : ''} · Stats not entered yet.</p>`; return; }
    return viewBoxScore(g, season, players, lineFor);
  }

  $app.innerHTML = `
  <div class="page-head">
    <div><a href="#/" class="back">← Season</a><h1>${id === 'new' ? 'Enter a game' : noStatsYet ? `Enter stats: vs ${esc(g.opponent || 'Opponent')}` : 'Edit game'}</h1>
    <p class="muted">Copy the numbers from the paper stat sheet. “Here” is attendance; uncheck “Played” for anyone who came but sat out.</p></div>
    <div class="actions">${id !== 'new' ? `<a class="button primary" href="#/live/${g.id}">Live entry (phone)</a>` : ''}${players.length ? `<label class="button" id="scanBtn"><span>Fill in from sheet photo</span><input type="file" id="scanFile" accept="image/*" class="file-hidden"></label>` : ''}${id !== 'new' ? `<a class="button" href="#/box/${g.id}">Print box score</a><a class="button" href="#/sheet/${g.id}">Print blank sheet</a>` : ''}</div>
  </div>
  <form id="game">
    <div class="game-info">
      <label>Date <input type="date" name="date" value="${esc(g.date)}" required></label>
      <label>Time <input type="time" name="time" value="${esc(g.time)}"></label>
      <label class="grow">Playing against <input name="opponent" value="${esc(g.opponent)}" placeholder="e.g. Lincoln Elementary"></label>
      <label>Our score <input type="number" min="0" name="team_score" value="${g.team_score ?? ''}" class="num"></label>
      <label>Their score <input type="number" min="0" name="opp_score" value="${g.opp_score ?? ''}" class="num"></label>
    </div>
    <div class="table-wrap" role="region" tabindex="0" aria-label="Stats for each player"><table class="entry">
      <thead><tr><th class="left">Player</th><th>Here</th><th>Played</th>${STATS.map(([k, s, t]) => `<th title="${t}">${s}</th>`).join('')}<th>PTS</th></tr></thead>
      <tbody>${players.map(p => {
        const l = lineFor(p.id);
        const played = noStatsYet || !!l;
        const att = state.data.game_attendance.filter(a => a.game_id === g.id);
        const here = att.length ? att.some(a => a.player_id === p.id) : played;
        return `<tr data-pid="${p.id}" class="${played ? '' : 'dnp'}">
          <td class="left">${esc(playerLabel(p))}</td>
          <td><label class="tap-box"><input type="checkbox" class="here" ${here ? 'checked' : ''} aria-label="${esc(p.name)} was here"></label></td>
          <td><label class="tap-box"><input type="checkbox" class="played" ${played ? 'checked' : ''} aria-label="${esc(p.name)} played"></label></td>
          ${STATS.map(([k, s]) => `<td><input type="number" min="0" max="99" inputmode="numeric" data-k="${k}" value="${l ? l[k] : ''}" placeholder="0" aria-label="${esc(p.name)} ${s}"></td>`).join('')}
          <td class="pts-cell">${l ? pts(l) : 0}</td></tr>`;
      }).join('') || `<tr><td colspan="16" class="muted">Add players in Settings first.</td></tr>`}</tbody>
      <tfoot><tr><td class="left">Team</td><td></td><td></td>${STATS.map(([k]) => `<td data-total="${k}"></td>`).join('')}<td data-total="pts"></td></tr></tfoot>
    </table></div>
    <p class="scan-note" id="scanNote" hidden></p>
    <p class="warn" id="scoreCheck"></p>
    <section class="sheets" aria-labelledby="sheetsHead">
      <h2 id="sheetsHead">Paper sheet</h2>
      <p class="muted small">Keep a photo of the paper stat sheet as this game's original record. Coaches and view-only logins can see it; parents can't.</p>
      <div id="sheetList"></div>
      <div class="actions">
        <label class="button" id="attachBtn"><span>Attach sheet photo</span><input type="file" id="attachFile" accept="image/*" multiple class="file-hidden"></label>
        <label class="check" id="keepScanWrap" hidden><input type="checkbox" id="keepScan" checked> Keep the scanned photo with this game</label>
      </div>
    </section>
    <label>Notes <textarea name="notes" rows="2" placeholder="Anything worth remembering about this game">${esc(g.notes)}</textarea></label>
    <div class="form-actions">
      <button class="primary">Save game</button>
      ${id !== 'new' ? '<button type="button" class="danger" id="delGame">Delete game</button>' : ''}
    </div>
  </form>`;

  const form = document.getElementById('game');
  const recalc = () => {
    const tot = Object.fromEntries(STATS.map(([k]) => [k, 0])); tot.pts = 0;
    form.querySelectorAll('tbody tr[data-pid]').forEach(tr => {
      const playedBox = tr.querySelector('.played');
      playedBox.disabled = !tr.querySelector('.here').checked;
      if (playedBox.disabled) playedBox.checked = false;
      const on = playedBox.checked;
      tr.classList.toggle('dnp', !on);
      const v = k => Number(tr.querySelector(`[data-k="${k}"]`).value) || 0;
      const p = 2 * v('fg2m') + 3 * v('fg3m') + v('ftm');
      tr.querySelector('.pts-cell').textContent = on ? p : '–';
      if (on) { STATS.forEach(([k]) => tot[k] += v(k)); tot.pts += p; }
      // made can't exceed attempts
      [['fg2m', 'fg2a'], ['fg3m', 'fg3a'], ['ftm', 'fta']].forEach(([mk, ak]) => {
        const bad = on && v(mk) > v(ak) && tr.querySelector(`[data-k="${ak}"]`).value !== '';
        tr.querySelector(`[data-k="${mk}"]`).classList.toggle('bad', bad);
      });
    });
    form.querySelectorAll('[data-total]').forEach(td => td.textContent = tot[td.dataset.total]);
    const ts = form.team_score.value;
    document.getElementById('scoreCheck').textContent = ts !== '' && Number(ts) !== tot.pts
      ? `Heads up: player points add up to ${tot.pts}, but our score is ${ts}.` : '';
  };
  form.addEventListener('input', recalc);
  recalc();
  // Enter moves to the next box, like a spreadsheet
  form.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('table input[type=number]')) {
      e.preventDefault();
      const all = [...form.querySelectorAll('table input[type=number]')];
      all[all.indexOf(e.target) + 1]?.focus();
    }
  });
  form.addEventListener('focusin', e => { if (e.target.matches('input[type=number]')) e.target.select(); });

  // Fill in from sheet photo: a photo goes to the server, the numbers come back into the boxes for checking.
  // The file input sits inside a <label>, so tapping it opens the photo picker natively (iPhone Safari included).
  const scanBtn = document.getElementById('scanBtn'), scanFile = document.getElementById('scanFile'), scanNote = document.getElementById('scanNote');
  const scanText = t => { scanBtn.querySelector('span').textContent = t; };
  const note = (t, bad) => { scanNote.hidden = false; scanNote.textContent = t; scanNote.classList.toggle('bad', !!bad); };
  if (scanFile) scanFile.onchange = async () => {
    const file = scanFile.files[0];
    scanFile.value = '';
    if (!file) return;
    const filled = [...form.querySelectorAll('tbody input[type=number]')].some(i => i.value !== '');
    if (filled && !confirm('Replace the numbers in the table with the ones read from the photo?')) return;
    scanFile.disabled = true; scanBtn.classList.add('busy'); scanText('Reading sheet…');
    note('Reading the sheet. This can take up to a minute…');
    try {
      const image = await shrinkPhoto(file);
      const out = await api('/scan', { method: 'POST', body: { season_id: state.seasonId, media_type: 'image/jpeg', image } });
      scannedPhoto = image; document.getElementById('keepScanWrap').hidden = false;
      const byId = new Map(out.lines.map(l => [l.player_id, l]));
      let unsure = 0;
      form.querySelectorAll('tbody tr[data-pid]').forEach(tr => {
        const l = byId.get(Number(tr.dataset.pid));
        tr.querySelector('.here').checked = true;
        tr.querySelector('.played').disabled = false;
        tr.querySelector('.played').checked = true;
        STATS.forEach(([k]) => {
          const box = tr.querySelector(`[data-k="${k}"]`), doubt = !!l && l.unsure.includes(k);
          box.value = l ? l[k] : 0;
          box.classList.toggle('unsure', doubt);
          if (doubt) unsure++;
        });
      });
      if (out.opponent && !form.opponent.value) form.opponent.value = out.opponent;
      recalc();
      note(`Filled in from the photo. Check the numbers against the sheet before saving.${unsure ? ` ${unsure} highlighted ${unsure === 1 ? 'box was' : 'boxes were'} hard to read.` : ''}${out.notes ? ' ' + out.notes : ''}`);
    } catch (err) { note(`Couldn't read the sheet: ${err.message}`, true); }
    scanFile.disabled = false; scanBtn.classList.remove('busy'); scanText('Fill in from sheet photo');
  };
  form.addEventListener('input', e => e.target.classList.remove('unsure'));

  // Sheet photos: on a saved game they upload straight away; on a new game they wait for "Save game".
  let scannedPhoto = null;
  const pending = [];
  const sheetList = document.getElementById('sheetList'), attachFile = document.getElementById('attachFile'), attachBtn = document.getElementById('attachBtn');
  const paintSheets = () => {
    const saved = id === 'new' ? [] : sheetsFor(g.id);
    sheetList.innerHTML = sheetGallery([...saved, ...pending.map(image => ({ pending: true, url: 'data:image/jpeg;base64,' + image }))], { editable: true });
  };
  const uploadSheet = (gameId, image) => api(`/games/${gameId}/sheets`, { method: 'POST', body: { media_type: 'image/jpeg', image } });
  paintSheets();
  attachFile.onchange = async () => {
    const files = [...attachFile.files];
    attachFile.value = '';
    if (!files.length) return;
    attachBtn.classList.add('busy'); attachBtn.querySelector('span').textContent = 'Adding…';
    try {
      for (const f of files) {
        const image = await shrinkPhoto(f, 2200);
        if (id === 'new') pending.push(image);
        else state.data.sheets.push(await uploadSheet(g.id, image));
      }
      toast(files.length === 1 ? 'Sheet photo added' : `${files.length} sheet photos added`);
    } catch (err) { toast(err.message, true); }
    attachBtn.classList.remove('busy'); attachBtn.querySelector('span').textContent = 'Attach sheet photo';
    paintSheets();
  };
  sheetList.onclick = async e => {
    const b = e.target.closest('[data-del-sheet]');
    if (!b) return;
    if (b.dataset.pending !== '') { pending.splice(Number(b.dataset.pending) - (id === 'new' ? 0 : sheetsFor(g.id).length), 1); return paintSheets(); }
    if (!confirm('Remove this sheet photo? This cannot be undone.')) return;
    try {
      await api(`/sheets/${b.dataset.delSheet}`, { method: 'DELETE' });
      state.data.sheets = state.data.sheets.filter(x => x.id !== Number(b.dataset.delSheet));
      paintSheets(); toast('Sheet photo removed');
    } catch (err) { toast(err.message, true); }
  };

  form.onsubmit = async e => {
    e.preventDefault();
    const body = { ...formData(form), season_id: state.seasonId, lines: [], present: [] };
    form.querySelectorAll('tbody tr[data-pid]').forEach(tr => {
      if (tr.querySelector('.here').checked) body.present.push(Number(tr.dataset.pid));
      if (!tr.querySelector('.played').checked) return;
      const line = { player_id: Number(tr.dataset.pid) };
      STATS.forEach(([k]) => line[k] = Number(tr.querySelector(`[data-k="${k}"]`).value) || 0);
      body.lines.push(line);
    });
    try {
      const saved = await api(id === 'new' ? '/games' : `/games/${id}`, { method: id === 'new' ? 'POST' : 'PUT', body });
      const photos = [...pending, ...(scannedPhoto && document.getElementById('keepScan').checked ? [scannedPhoto] : [])];
      let photoErr = null;
      for (const image of photos) { try { await uploadSheet(saved.id, image); } catch (err) { photoErr = err; } }
      await loadSeason();
      photoErr ? toast(`Game saved, but a sheet photo wasn't: ${photoErr.message}`, true) : toast('Game saved');
      location.hash = '#/';
    } catch (err) { toast(err.message, true); }
  };
  const del = document.getElementById('delGame');
  if (del) del.onclick = async () => {
    if (!confirm('Delete this game and all its stats? This cannot be undone.')) return;
    await api(`/games/${id}`, { method: 'DELETE' }); await loadSeason(); toast('Game deleted'); location.hash = '#/';
  };
}

function viewBoxScore(g, season, players, lineFor) {
  const r = result(g);
  const played = players.filter(p => lineFor(p.id));
  const t = totals(played.map(p => lineFor(p.id)));
  $app.innerHTML = `
  <div class="page-head no-print">
    <div><a href="#/" class="back">← Season</a></div>
    <div class="actions"><button data-print>Print</button>${isAdmin() ? `<a class="button" href="#/game/${g.id}">Edit</a>` : ''}</div>
  </div>
  <section class="report-page team-colors">
  <div class="report-title">${pawSvg('ho-paw')}<div><h1>vs ${esc(g.opponent || 'Opponent')}</h1>
    <p>${esc(season.team)} · ${longDate(g.date)}${g.time ? ' · ' + fmtTime(g.time) : ''}${r ? ` · <b class="res res-${r}">${r}</b> ${g.team_score}–${g.opp_score}` : ''}</p></div></div>
  <div class="table-wrap" role="region" tabindex="0" aria-label="Box score"><table class="stats">
    <thead><tr><th class="left">Player</th><th>PTS</th><th>FG</th><th>3PT</th><th>FT</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th><th>PF</th></tr></thead>
    <tbody>${players.map(p => {
      const l = lineFor(p.id);
      if (!l) return `<tr class="dnp"><td class="left">${esc(playerLabel(p))}</td><td colspan="10" class="muted">Did not play</td></tr>`;
      return `<tr><td class="left">${esc(playerLabel(p))}</td><td><strong>${pts(l)}</strong></td>
        <td>${l.fg2m + l.fg3m}-${l.fg2a + l.fg3a}</td><td>${shots(l, 'fg3m', 'fg3a')}</td><td>${shots(l, 'ftm', 'fta')}</td>
        <td>${num(l, 'reb')}</td><td>${num(l, 'ast')}</td><td>${num(l, 'stl')}</td><td>${num(l, 'blk')}</td><td>${num(l, 'tov')}</td><td>${num(l, 'pf')}</td></tr>`;
    }).join('')}</tbody>
    <tfoot ${isParent() ? 'hidden' : ''}><tr><td class="left">Team</td><td>${t.pts}</td><td>${t.fgm}-${t.fga}</td><td>${shots(t, 'fg3m', 'fg3a')}</td><td>${shots(t, 'ftm', 'fta')}</td>
      <td>${num(t, 'reb')}</td><td>${num(t, 'ast')}</td><td>${num(t, 'stl')}</td><td>${num(t, 'blk')}</td><td>${num(t, 'tov')}</td><td>${num(t, 'pf')}</td></tr></tfoot>
  </table></div>
  ${g.notes ? `<p class="notes"><strong>Notes:</strong> ${esc(g.notes)}</p>` : ''}
  </section>
  ${!isParent() && sheetsFor(g.id).length ? `<section class="no-print"><h2>Paper sheet</h2>${sheetGallery(sheetsFor(g.id))}</section>` : ''}`;
}

function playerSection(p, { compact = false, top = false } = {}) {
  // On a player's own page the section headings sit under the h1, so they are h2 (styled as h3).
  const hd = (t) => top ? `<h2 class="h3">${t}</h2>` : `<h3>${t}</h3>`;
  const lines = playerLines(p.id);
  const t = totals(lines);
  const imp = improvement(lines);
  const labels = lines.map(l => fmtDate(l.game.date));
  const impRows = imp ? impRowsHtml(imp) : '';
  const half = Math.floor(lines.length / 2);
  const att = attendance(p.id);

  return `
  <div class="tiles small-tiles">
    <div class="tile"><span class="tile-label">Games</span><strong>${t.gp}</strong></div>
    <div class="tile"><span class="tile-label">Points</span><strong>${t.pts}</strong><span class="muted">${avg(t.pts, t.gp)} per game</span></div>
    <div class="tile"><span class="tile-label">Rebounds</span><strong>${t.reb}</strong><span class="muted">${avg(t.reb, t.gp)} per game</span></div>
    <div class="tile"><span class="tile-label">Assists</span><strong>${t.ast}</strong><span class="muted">${avg(t.ast, t.gp)} per game</span></div>
    <div class="tile"><span class="tile-label">Steals</span><strong>${t.stl}</strong><span class="muted">${avg(t.stl, t.gp)} per game</span></div>
    <div class="tile"><span class="tile-label">Shooting</span><strong>${pct(t.fgm, t.fga)}</strong><span class="muted">FT ${pct(t.ftm, t.fta)}</span></div>
    <div class="tile"><span class="tile-label">Attendance</span><strong>${attText(att.gHere, att.gTotal)}</strong><span class="muted">games · ${attText(att.pHere, att.pTotal)} practices</span></div>
  </div>
  ${hd('Badges')}
  ${badgeList(p.id, compact ? 8 : 0)}
  <div class="two-col">
    <div>${compact ? lineChart(lines.map(l => l.pts), labels, { title: 'Points per game', height: 160 })
      : `<div class="no-print chart-pick">${TRACK.filter(canChart).map(([k, l], i) => `<button type="button" class="chip ${i ? '' : 'on'}" aria-pressed="${!i}" data-k="${k}">${l}</button>`).join('')}</div>
         <div id="chartBox">${lineChart(lines.map(l => l.pts), labels, { title: 'Points per game' })}</div>`}</div>
    <div>${imp ? `${hd('Improvement')}<p class="muted small">Per-game average in the first ${half} vs. the last ${half} games played.</p>
      <div class="scroll-x" role="region" tabindex="0" aria-label="Early and late season"><table class="stats imp"><thead><tr><th class="left"></th><th>Early</th><th>Late</th><th></th></tr></thead><tbody>${impRows}</tbody></table></div>`
      : '<p class="muted">Improvement shows up after 2 or more games.</p>'}</div>
  </div>
  ${hd('Game by game')}
  <div class="table-wrap" role="region" tabindex="0" aria-label="Game by game"><table class="stats">
    <thead><tr><th class="left">Date</th><th class="left">Opponent</th><th>PTS</th><th>FG</th><th>3PT</th><th>FT</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th><th>PF</th></tr></thead>
    <tbody>${lines.map(l => `<tr><td class="left">${fmtDate(l.game.date)}</td><td class="left">${esc(l.game.opponent)}</td><td><strong>${l.pts}</strong></td>
      <td>${l.fg2m + l.fg3m}-${l.fg2a + l.fg3a}</td><td>${shots(l, 'fg3m', 'fg3a')}</td><td>${shots(l, 'ftm', 'fta')}</td>
      <td>${num(l, 'reb')}</td><td>${num(l, 'ast')}</td><td>${num(l, 'stl')}</td><td>${num(l, 'blk')}</td><td>${num(l, 'tov')}</td><td>${num(l, 'pf')}</td></tr>`).join('') ||
      '<tr><td colspan="12" class="muted">No games played yet.</td></tr>'}</tbody>
    ${lines.length ? `<tfoot><tr><td class="left" colspan="2">Season</td><td>${t.pts}</td><td>${t.fgm}-${t.fga}</td><td>${shots(t, 'fg3m', 'fg3a')}</td><td>${shots(t, 'ftm', 'fta')}</td>
      <td>${num(t, 'reb')}</td><td>${num(t, 'ast')}</td><td>${num(t, 'stl')}</td><td>${num(t, 'blk')}</td><td>${num(t, 'tov')}</td><td>${num(t, 'pf')}</td></tr></tfoot>` : ''}
  </table></div>`;
}

function viewPlayer(id) {
  if (!state.data) return noSeason();
  const p = state.data.players.find(x => x.id === Number(id));
  if (!p) { $app.innerHTML = '<p>Player not found.</p>'; return; }
  $app.innerHTML = `
  <div class="page-head">
    <div><a href="#/" class="back no-print">← Season</a><h1>${esc(playerLabel(p))}</h1><p class="muted">${esc(state.data.season.team)} · ${esc(state.data.season.name)}</p></div>
    <div class="actions no-print"><button data-print>Print</button></div>
  </div>${playerSection(p, { top: true })}`;
  const lines = playerLines(p.id), labels = lines.map(l => fmtDate(l.game.date));
  $app.querySelectorAll('.chip').forEach(b => b.onclick = () => {
    $app.querySelectorAll('.chip').forEach(x => setOn(x, x === b));
    const label = TRACK.find(([k]) => k === b.dataset.k)[1];
    document.getElementById('chartBox').innerHTML = lineChart(lines.map(l => l[b.dataset.k]), labels, { title: label + ' per game' });
  });
}

// What a parent sees first: their child's season, plus what's coming up.
function viewParentHome() {
  if (!state.data) {
    $app.innerHTML = '<section class="empty"><h1>No season yet</h1><p>Your player hasn\'t been added to a season yet. Check back soon.</p></section>';
    return;
  }
  const { season, players } = state.data;
  const upcoming = state.data.games.filter(g => !isPlayed(g)).slice(0, 4);
  const recent = playedGames().slice(-4).reverse();
  const row = (g, right) => `<div class="game-row"><span class="date">${fmtDate(g.date)}${g.time ? `<small>${fmtTime(g.time)}</small>` : ''}</span>
    <span class="opp">vs ${esc(g.opponent || 'Opponent')}</span><span class="score">${right}</span></div>`;
  $app.innerHTML = `
  <div class="page-head">
    <div><h1>${esc(season.team || 'Our team')}</h1><p class="muted">${esc(season.name)}</p></div>
    <div class="actions">${seasonPicker()}</div>
  </div>
  ${players.length === 1
    ? `<div class="page-head"><h2>${esc(playerLabel(players[0]))}</h2><a class="button" href="#/player/${players[0].id}">All charts &amp; games</a></div>
       ${playerSection(players[0], { compact: true })}`
    : `<div class="tiles">${players.map(p => {
        const t = totals(playerLines(p.id));
        return `<a class="tile kid" href="#/player/${p.id}"><span class="tile-label">${esc(playerLabel(p))}</span><strong>${t.pts} points</strong>
          <span class="muted">${avg(t.pts, t.gp)} per game · ${badges(p.id).length} badges</span></a>`;
      }).join('')}</div>`}
  <div class="two-col">
    <div><h2>Coming up</h2><div class="games">${upcoming.map(g => row(g, '')).join('') || emptyNote('Nothing on the schedule.', 'Games show here once the coach adds them.')}</div></div>
    <div><h2>Recent results</h2><div class="games">${recent.map(g => {
      const r = result(g);
      return row(g, r ? `<b class="res res-${r}">${r}</b> ${g.team_score}–${g.opp_score}` : '');
    }).join('') || emptyNote('No games yet.', 'Results show here after each game.')}</div></div>
  </div>`;
  bindSeasonPicker();
}

// A blank paper stat sheet in our team's own layout, roster filled in, so the scorer's columns always match what the
// photo reader expects. Opened from a game, it also fills in the date and opponent.
function viewBlankSheet(gameId) {
  if (!state.data) return noSeason();
  const { season, players } = state.data;
  const g = state.data.games.find(x => x.id === Number(gameId));
  const cols = [['Score point', '2-pt basket made'], ['Attempt shot', 'missed shot'], ['Free throw made', ''], ['Free throw missed', ''],
    ['Assists', ''], ['Steals', ''], ['Rebounds', ''], ['Blocks', '']];
  const blankRows = Math.max(0, 14 - players.length);
  $app.innerHTML = `
  <div class="page-head no-print">
    <div><h1>Blank stat sheet</h1><p class="muted">Print one for each game. Mark a tally in the box each time it happens. The columns match what “Fill in from sheet photo” reads.</p></div>
    <div class="actions">${g ? `<a class="button" href="#/game/${g.id}">Back to game</a>` : seasonPicker()}<button class="primary" data-print>Print sheet</button></div>
  </div>
  <section class="report-page team-colors blank-sheet">
    <header class="ho-banner bs-banner">
      ${pawSvg('ho-paw ho-paw-big')}
      <p class="ho-kicker">${esc(season.team || 'Our team')} · ${esc(season.name || '')}</p>
      <h2>Game stat sheet</h2>
    </header>
    <div class="bs-body">
    <div class="bs-head">
      <div><b>Game #</b> <span class="bs-line short"></span></div>
      <div><b>Date</b> <span class="bs-line">${g ? esc(fmtDate(g.date)) : ''}</span></div>
      <div><b>Game against</b> <span class="bs-line long">${g ? esc(g.opponent) : ''}</span></div>
    </div>
    <div class="bs-scroll" role="region" tabindex="0" aria-label="Blank stat sheet"><table class="bs-table">
      <thead><tr><th class="bs-name">Player</th>${cols.map(([c, sub]) => `<th><span>${c}</span>${sub ? `<small>${sub}</small>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${players.map((p, i) => `<tr><td class="bs-name">${i + 1}. ${esc(p.name)} <b>#${esc(p.number || '')}</b></td>${cols.map(() => '<td></td>').join('')}</tr>`).join('')}
      ${Array.from({ length: blankRows }, () => `<tr><td class="bs-name"></td>${cols.map(() => '<td></td>').join('')}</tr>`).join('')}</tbody>
    </table></div>
    <div class="bs-score"><b>Score:</b> ${esc(season.team || 'Us')} <span class="bs-line"></span> vs. <span class="bs-line long">${g ? esc(g.opponent) : ''}</span> <span class="bs-line"></span></div>
    <p class="bs-tip">Tip: a free throw goes in the free-throw columns, not “Score point”. Write a small total beside the marks when you can.</p>
    </div>
  </section>`;
  bindSeasonPicker();
}

// The handout and player cards share one set of wording, saved with the season so every coach login sees the same.
// Older copies typed before that lived only in the browser: carry those over once.
function handoutSaved(season) {
  let saved; try { saved = JSON.parse(season.handout || '{}'); } catch { saved = {}; }
  const oldKey = 'handout:' + season.id, local = JSON.parse(localStorage.getItem(oldKey) || 'null');
  if (local && isAdmin() && !Object.keys(saved).length) {
    Object.assign(saved, local);
    api(`/seasons/${season.id}/handout`, { method: 'PUT', body: saved }).then(() => { season.handout = JSON.stringify(saved); localStorage.removeItem(oldKey); }).catch(() => {});
  }
  return saved;
}
// Text a coach can click to change; plain text for everyone else.
const OLD_NOTE = 'Great season, Pups! Every basket, rebound and steal was a team effort. We are so proud of you!';
const OLD_NOTE_2 = 'Great season, Pups! Every basket, rebound, assist, blocked shot and steal was a team effort. We are so proud of you!';
const NOTE = 'Great season, Pups. Every basket, rebound, assist, blocked shot and steal was a team effort. We are so proud of you.';
const ed = (f, v) => isAdmin() ? `<span class="handout-edit" spellcheck="${f === 'note' || /^p\d+$/.test(f)}" data-f="${f}">${esc(String(v))}</span>` : esc(String(v));
// Save a moment after typing stops.
function bindHandoutEdits(season, saved) {
  if (!isAdmin()) return;
  const $status = $app.querySelector('.ho-status');
  const fields = [...$app.querySelectorAll('.handout-edit')];
  const actions = $app.querySelector('.page-head .actions');
  const $edit = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Edit wording' });
  const $save = Object.assign(document.createElement('button'), { type: 'button', className: 'primary', textContent: 'Save', hidden: true });
  const $cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Cancel', hidden: true });
  actions.prepend($edit, $save, $cancel);
  const printBtn = actions.querySelector('button[data-print]');
  let before = {};
  const setEditing = on => {
    $app.classList.toggle('ho-editing', on);
    fields.forEach(el => on ? el.setAttribute('contenteditable', 'plaintext-only') : el.removeAttribute('contenteditable'));
    $edit.hidden = on; $save.hidden = !on; $cancel.hidden = !on;
    if (printBtn) printBtn.hidden = on;
  };
  $edit.addEventListener('click', () => {
    before = Object.fromEntries(fields.map(el => [el.dataset.f, el.textContent]));
    setEditing(true);
    $status.textContent = 'Editing: click any outlined text to change it, then press Save.';
    fields[0]?.focus();
  });
  $cancel.addEventListener('click', () => {
    fields.forEach(el => { el.textContent = before[el.dataset.f]; });
    setEditing(false);
    $status.textContent = 'Changes discarded.';
  });
  $save.addEventListener('click', async () => {
    const next = { ...saved };
    fields.forEach(el => { next[el.dataset.f] = el.textContent.trim(); });
    $save.disabled = true; $status.textContent = 'Saving…';
    try {
      await api(`/seasons/${season.id}/handout`, { method: 'PUT', body: next });
      Object.assign(saved, next);
      season.handout = JSON.stringify(saved);
      setEditing(false);
      $status.textContent = `✓ Saved at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    } catch (e) { $status.textContent = 'Not saved: ' + e.message + '. Try Save again.'; }
    $save.disabled = false;
  });
}
const pawSvg = cls => `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="42" rx="14" ry="12"/><ellipse cx="14" cy="26" rx="6" ry="8"/><ellipse cx="26" cy="15" rx="6" ry="8"/><ellipse cx="38" cy="15" rx="6" ry="8"/><ellipse cx="50" cy="26" rx="6" ry="8"/></svg>`;

// One printable "My season" card per player, in the handout's style: her own totals as cheers, her badges and a
// line from the coach. Only numbers above zero are shown, and players are never compared.
function viewCards(onlyId) {
  if (!state.data) return noSeason();
  const { season } = state.data;
  // #/cards/<id> prints one player's card; #/cards prints them all.
  const players = state.data.players.filter(p => !onlyId || p.id === Number(onlyId));
  const saved = handoutSaved(season);
  const title = saved.title ?? `${season.name} ${season.team}`.trim();
  const coach = saved.coach ?? 'Coach';
  const wins = saved.w ?? playedGames().filter(g => result(g) === 'W').length;
  const card = p => {
    const t = totals(playerLines(p.id)), a = attendance(p.id);
    const gp = a.gHere || t.gp;
    // [number, word for one, word for more]. Every card also gets the team's wins, so no card is nearly empty.
    const cheers = [
      [gp, 'game played', 'games played'], [Number(wins) || 0, 'win with my team', 'wins with my team'],
      [t.pts, 'point scored', 'points scored'], [t.fgm, 'basket made', 'baskets made'], [t.reb, 'rebound grabbed', 'rebounds grabbed'],
      [t.stl, 'steal', 'steals'], [t.ast, 'assist', 'assists'], [t.blk, 'shot blocked', 'shots blocked'], [t.fg3m, '3-pointer', '3-pointers'],
      [a.pHere, 'practice', 'practices'],
    ].filter(([v]) => v > 0).map(([v, one, more]) => [v, v === 1 ? one : more]);
    const b = badges(p.id).reverse().slice(0, 6);
    return `<section class="report-page handout card-page">
      <header class="ho-banner">
        ${pawSvg('ho-paw ho-paw-big')}
        <p class="ho-kicker">My season · ${esc(title)}</p>
        <h2 class="card-name">${p.number !== '' ? `<span class="ho-num card-num">${esc(p.number)}</span>` : ''}${esc(p.name)}</h2>
      </header>
      <h2 class="ho-h">What I did this season</h2>
      <div class="ho-cheers">${cheers.map(([v, label]) => `<div class="ho-cheer"><strong>${v}</strong><span>${label}</span></div>`).join('')}</div>
      ${b.length ? `<h2 class="ho-h">My badges</h2><div class="card-badges">${b.map(x => `<div class="badge badge-${x.kind}"><span class="medal" aria-hidden="true"></span><div><b>${esc(x.title)}</b><small>${esc(x.when)}</small></div></div>`).join('')}</div>` : ''}
      <div class="ho-note">
        ${pawSvg('ho-paw')}
        <p>${ed('p' + p.id, saved['p' + p.id] ?? `So proud of you, ${p.name}. Thank you for working hard and being a great teammate.`)}</p>
        <p class="ho-sign">– ${esc(coach)}</p>
      </div>
    </section>`;
  };
  $app.innerHTML = `
  <div class="page-head no-print">
    <div><h1>Player cards</h1><p class="muted">A “My season” page for ${isParent() ? 'your player' : 'each player'}, ready to print.${isAdmin() ? ' Press Edit wording to write a note just for each player; saved changes show for every coach login.' : ''} <span class="ho-status" role="status"></span></p></div>
    <div class="actions">${seasonPicker()}${isParent() ? '' : '<a class="button" href="#/handout">Team handout</a>'}<button class="primary" data-print>Print cards</button></div>
  </div>
  ${players.map(card).join('') || emptyNote('No players yet.', 'A card is made for each player on the roster.', isAdmin() ? '<a class="button" href="#/settings">Add players</a>' : '')}`;
  bindHandoutEdits(season, saved);
  bindSeasonPicker();
}

// One-page team handout for families: the season's record and team totals, no individual stats.
// Coaches can type over the title, record, note and coach's name; it's saved with the season.
function viewHandout() {
  if (!state.data) return noSeason();
  const { season } = state.data;
  const games = playedGames();
  const rec = games.reduce((r, g) => { const x = result(g); if (x) r[x]++; return r; }, { W: 0, L: 0, T: 0 });
  const t = totals(state.data.stats);
  const saved = handoutSaved(season);
  const title = saved.title ?? `${season.name} ${season.team}`.trim();
  const paw = pawSvg;
  // Big totals written as cheers. No averages or percentages: this page is for kids.
  const cheers = [
    [t.pts, 'points scored', true],
    [t.fgm, 'baskets made', tracked('fg2m') || tracked('fg2a') || tracked('fg3m')],
    [t.reb, 'rebounds grabbed', tracked('reb')],
    [t.stl, 'times we stole the ball', tracked('stl')],
    [t.ast, 'assists: passes that set up a basket', tracked('ast')],
    [t.blk, 'shots blocked', tracked('blk')],
    [t.fg3m, '3-pointers', tracked('fg3m')],
  ].filter(x => x[2]);
  // Two kid-friendly highlights from the final scores (only games with both scores entered).
  const scored = games.filter(g => g.team_score != null && g.opp_score != null);
  const best = scored.filter(g => g.team_score > g.opp_score).sort((x, y) => (y.team_score - y.opp_score) - (x.team_score - x.opp_score))[0];
  // Points per game from the box scores, so games without a final score still count.
  const gamePts = g => g.team_score ?? state.data.stats.filter(l => l.game_id === g.id).reduce((n, l) => n + pts(l), 0);
  const most = games.map(g => ({ g, n: gamePts(g) })).sort((x, y) => y.n - x.n)[0];
  const highlights = [
    best && ['Biggest win', `${best.team_score}–${best.opp_score}`, `vs ${best.opponent}`],
    most && most.n > 0 && most.g !== best && ['Most points in one game', most.n, `vs ${most.g.opponent}`],
  ].filter(Boolean);
  const roster = [...state.data.players].sort((x, y) => (parseInt(x.number) || 0) - (parseInt(y.number) || 0));
  $app.innerHTML = `
  <div class="page-head no-print">
    <div><h1>Team handout</h1><p class="muted">One page to print for the kids and their families.${isAdmin() ? ' Press Edit wording to change the text; saved changes show for every coach login.' : ''} <span class="ho-status" role="status"></span></p></div>
    <div class="actions">${seasonPicker()}<a class="button" href="#/report">Back to report</a><a class="button" href="#/cards">Player cards</a><button class="primary" data-print>Print handout</button></div>
  </div>
  <section class="report-page handout">
    <header class="ho-banner">
      ${paw('ho-paw ho-paw-big')}
      <p class="ho-kicker">Season recap</p>
      <h2>${ed('title', title)}</h2>
    </header>
    <div class="ho-record">
      <div class="ho-big ho-win"><strong>${ed('w', saved.w ?? rec.W)}</strong><span>Wins</span></div>
      <div class="ho-big ho-loss"><strong>${ed('l', saved.l ?? rec.L)}</strong><span>Losses</span></div>
      <div class="ho-games"><strong>${ed('g', saved.g ?? games.length)}</strong><span>${ed('gl', saved.gl ?? 'regular games played')}</span></div>
    </div>
    <h2 class="ho-h">What we did together</h2>
    <div class="ho-cheers">${cheers.map(([v, label]) => `<div class="ho-cheer"><strong>${v}</strong><span>${label}</span></div>`).join('')}</div>
    ${highlights.length ? `<div class="ho-highlights">${highlights.map(([l, v, sub]) => `<div><span>${l}</span><strong>${v}</strong><small>${esc(sub)}</small></div>`).join('')}</div>` : ''}
    <h2 class="ho-h">Our team</h2>
    <ul class="ho-roster">${roster.map(p => `<li><span class="ho-num">${esc(p.number || '')}</span>${esc(p.name)}</li>`).join('')}</ul>
    <div class="ho-note">
      ${paw('ho-paw')}
      <p>${ed('note', (!saved.note || saved.note === OLD_NOTE || saved.note === OLD_NOTE_2) ? NOTE : saved.note)}</p>
      <p class="ho-sign">– ${ed('coach', saved.coach ?? 'Coach')}</p>
    </div>
  </section>`;
  bindHandoutEdits(season, saved);
  bindSeasonPicker();
}

// One place to find every printout, with plain words and big buttons, for coaches who print rarely.
function viewPrint() {
  if (!state.data) return noSeason();
  const games = [...state.data.games].sort((a, b) => a.date.localeCompare(b.date));
  const played = games.filter(isPlayed);
  const today = new Date().toISOString().slice(0, 10);
  const next = games.find(g => !isPlayed(g) && g.date >= today);
  const label = g => `${fmtDate(g.date)} vs ${esc(g.opponent || 'Opponent')}`;
  const opts = (list, sel) => list.map(g => `<option value="${g.id}" ${g === sel ? 'selected' : ''}>${label(g)}</option>`).join('');
  const tile = (title, what, body) => `<section class="card print-tile"><h2>${title}</h2><p class="muted">${what}</p>${body}</section>`;
  const go = (href, text) => `<a class="button primary big" href="${href}">${text}</a>`;
  $app.innerHTML = `
  <div class="page-head"><div><h1>Print</h1><p class="muted">Pick what you want to print. Each one opens a page with a big Print button.</p></div><div class="actions">${seasonPicker()}</div></div>
  <div class="print-grid">
    ${isParent() ? '' : tile('Blank stat sheet', 'For the scorer to fill in by hand during a game. Bring it to the game.',
      `<label>Game <select id="sheetGame"><option value="blank">No game — leave date and opponent blank</option>${opts(games, next || games[games.length - 1])}</select></label>
       <button class="primary big" id="goSheet">Open stat sheet</button>`)}
    ${played.length ? tile('One game’s stats', 'The box score: every player’s numbers from one game.',
      `<label>Game <select id="boxGame">${opts([...played].reverse(), played[played.length - 1])}</select></label>
       <button class="primary big" id="goBox">Open game stats</button>`) : ''}
    ${isParent() ? '' : tile('Team handout', 'The end-of-season page for families: record, highlights and a note from the coach.', go('#/handout', 'Open team handout'))}
    ${isParent() ? tile('My season card', 'Your player’s season on one page.', go('#/cards', 'Open my season card'))
      : tile('Player cards', 'Each player’s season stats on one page, in team red. Print one player or the whole team.',
      `<label>Player <select id="cardPlayer"><option value="">All players (one page each)</option>${state.data.players.map(p => `<option value="${p.id}">${esc(playerLabel(p))}</option>`).join('')}</select></label>
       <button class="primary big" id="goCards">Open player cards</button>`)}
    ${tile('End-of-season report', isParent() ? 'Your player’s full season, game by game.' : 'The full season: a team page, then a page with charts for each player.', go('#/report', 'Open end-of-season report'))}
  </div>`;
  bindSeasonPicker();
  const sheet = document.getElementById('goSheet');
  if (sheet) sheet.onclick = () => { location.hash = '#/sheet/' + document.getElementById('sheetGame').value; };
  const box = document.getElementById('goBox');
  if (box) box.onclick = () => { location.hash = '#/box/' + document.getElementById('boxGame').value; };
  const cards = document.getElementById('goCards');
  if (cards) cards.onclick = () => { const v = document.getElementById('cardPlayer').value; location.hash = '#/cards' + (v ? '/' + v : ''); };
}

function viewReport() {
  if (!state.data) return noSeason();
  const { season, players } = state.data;
  const games = playedGames();
  const rec = games.reduce((r, g) => { const x = result(g); if (x) r[x]++; return r; }, { W: 0, L: 0, T: 0 });
  const team = totals(state.data.stats);
  const rows = players.map(p => ({ p, t: totals(playerLines(p.id)) }));
  const saved = handoutSaved(season);
  $app.innerHTML = `
  <div class="page-head no-print">
    <div><h1>End-of-season report</h1><p class="muted">${isParent() ? 'Your player\'s season, ready to print.' : 'A team summary page, then one page per player.'} Use “Print” and choose “Save as PDF” to keep a copy.${isAdmin() ? ' Press Edit wording to change the team page’s title and headings.' : ''} <span class="ho-status" role="status"></span></p></div>
    <div class="actions">${seasonPicker()}${isParent() ? '' : '<a class="button" href="#/handout">Team handout</a>'}<a class="button" href="#/cards">${isParent() ? 'My season card' : 'Player cards'}</a><button class="primary" data-print>Print report</button></div>
  </div>
  ${isParent() ? '' : `<section class="report-page team-colors">
    <div class="report-title">${pawSvg('ho-paw')}<div><h2>${ed('rt', saved.rt ?? (season.team || 'Our team'))}</h2><p>${ed('rs', saved.rs ?? `${season.name}${/season$/i.test(season.name.trim()) ? '' : ' season'} report`)}</p></div></div>
    <div class="tiles">
      <div class="tile"><span class="tile-label">Games</span><strong>${games.length}</strong></div>
      <div class="tile"><span class="tile-label">Record</span><strong>${rec.W}-${rec.L}${rec.T ? '-' + rec.T : ''}</strong></div>
      <div class="tile"><span class="tile-label">Team points</span><strong>${team.pts}</strong><span class="muted">${avg(team.pts, games.length)} per game</span></div>
      <div class="tile"><span class="tile-label">Team rebounds</span><strong>${team.reb}</strong><span class="muted">${avg(team.reb, games.length)} per game</span></div>
    </div>
    <h2>${ed('rh1', saved.rh1 ?? 'Player totals')}</h2>
    <div class="table-wrap" role="region" tabindex="0" aria-label="Player season totals"><table class="stats"><thead><tr><th class="left">Player</th><th>GP</th><th>PTS</th><th>PPG</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th><th>FG%</th><th>FT%</th><th>Games here</th><th>Practices</th></tr></thead>
    <tbody>${rows.map(({ p, t }) => `<tr><td class="left">${esc(playerLabel(p))}</td><td>${t.gp}</td><td><strong>${t.pts}</strong></td><td>${avg(t.pts, t.gp)}</td>
      <td>${num(t, 'reb')}</td><td>${num(t, 'ast')}</td><td>${num(t, 'stl')}</td><td>${num(t, 'blk')}</td><td>${num(t, 'tov')}</td><td>${pct(t.fgm, t.fga)}</td><td>${pct(t.ftm, t.fta)}</td>
      ${(a => `<td>${attText(a.gHere, a.gTotal)}</td><td>${attText(a.pHere, a.pTotal)}</td>`)(attendance(p.id))}</tr>`).join('')}</tbody></table></div>
    <h2>${ed('rh2', saved.rh2 ?? 'Results')}</h2>
    <div class="table-wrap" role="region" tabindex="0" aria-label="Every game"><table class="stats"><thead><tr><th class="left">Date</th><th class="left">Opponent</th><th>Result</th><th>Score</th></tr></thead>
    <tbody>${games.map(g => `<tr><td class="left">${fmtDate(g.date)}${g.time ? ' · ' + fmtTime(g.time) : ''}</td><td class="left">${esc(g.opponent)}</td><td>${result(g) || '–'}</td>
      <td>${g.team_score != null && g.opp_score != null ? `${g.team_score}–${g.opp_score}` : '–'}</td></tr>`).join('')}</tbody></table></div>
  </section>`}
  ${players.map(p => `<section class="report-page team-colors">
    <div class="report-title">${pawSvg('ho-paw')}<div><h2>${esc(playerLabel(p))}</h2><p>${esc(season.team)} · ${esc(season.name)}</p></div></div>
    ${playerSection(p, { compact: true })}</section>`).join('')}`;
  bindHandoutEdits(season, saved);
  bindSeasonPicker();
}

function kidPicker(selected) {
  return `<div class="kid-pick">${state.data.players.map(p => `<label class="check"><input type="checkbox" class="kid-box" value="${p.id}" ${selected.includes(p.id) ? 'checked' : ''}> ${esc(playerLabel(p))}</label>`).join('')}</div>`;
}

// Parent logins that would be left with nobody to follow once this season is gone.
const seasonParents = (users, d) => users.filter(u => u.role === 'parent' && u.player_ids?.length
  && u.player_ids.every(id => d.players.some(p => p.id === id)));

// Live entry keeps its taps on this device until the game is saved, so those go too.
const clearSeasonFromDevice = d => {
  d.games.forEach(g => localStorage.removeItem('hoops-live-' + g.id));
  localStorage.removeItem('handout:' + d.season.id);
};

// Deleting a season can't be undone, so the coach sees what goes and types the season's name.
function deleteSeasonCard(d, parents) {
  const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  return `<section class="card" id="deleteSeason">
      <h2>Delete this season</h2>
      <p>This removes ${esc(d.season.name)} for good: ${count(d.players.length, 'player')}, ${count(d.games.length, 'game')} with all their stats, ${count(d.practices.length, 'practice')} and ${count((d.sheets || []).length, 'sheet photo')}. It can't be undone.</p>
      <p class="muted small">Families may want the numbers first: <a href="#/report">open the year-end report</a> and save it as a PDF.</p>
      <form id="seasonDelete" class="inline">
        <label class="grow">Type "${esc(d.season.name)}" to confirm <input name="confirm" required autocomplete="off"></label>
        ${parents.length ? `<label class="check"><input type="checkbox" name="parents"> Also remove ${count(parents.length, 'parent login')} for these players</label>` : ''}
        <button class="danger">Delete season</button>
      </form>
    </section>`;
}

async function viewSettings() {
  const d = state.data;
  const users = isAdmin() ? await api('/users') : [];
  $app.innerHTML = `
  <div class="page-head"><div><h1>Settings</h1></div><div class="actions">${seasonPicker()}</div></div>
  ${isAdmin() ? `
  <div class="cards">
    ${d ? `<section class="card">
      <h2>Season</h2>
      <form id="seasonEdit" class="inline">
        <label>Season name <input name="name" value="${esc(d.season.name)}" required></label>
        <label class="grow">Team name <input name="team" value="${esc(d.season.team)}"></label>
        <button>Save</button>
      </form>
    </section>
    <section class="card">
      <h2>Roster</h2>
      <div class="scroll-x" role="region" tabindex="0" aria-label="Roster"><table class="roster"><tbody>${d.players.map(p => `<tr data-id="${p.id}">
        <td><input class="num" value="${esc(p.number)}" data-f="number" aria-label="Jersey number" placeholder="#"></td>
        <td><input value="${esc(p.name)}" data-f="name" aria-label="Name"></td>
        <td><button type="button" class="link save-p">Save</button> <button type="button" class="link danger del-p">Remove</button></td></tr>`).join('')}</tbody></table></div>
      <form id="addPlayer" class="inline">
        <label>#<input name="number" class="num" maxlength="4"></label>
        <label class="grow">New player <input name="name" required placeholder="First and last name"></label>
        <button class="primary">Add player</button>
      </form>
    </section>` : ''}
    <section class="card">
      <h2>Start a new season</h2>
      <form id="newSeason" class="inline">
        <label>Season name <input name="name" required placeholder="2026–27"></label>
        <label class="grow">Team name <input name="team" value="${esc(d?.season.team || '')}" placeholder="e.g. Oak Hill Owls"></label>
        ${d ? `<label class="check"><input type="checkbox" name="copy" checked> Copy this roster</label>` : ''}
        <button class="primary">Create season</button>
      </form>
    </section>
    <section class="card">
      <h2>Logins</h2>
      <p class="muted small"><b>Can edit</b>: enters and fixes stats. <b>View only</b>: sees and prints everything. <b>Parent</b>: sees only their own child's stats, badges and attendance.</p>
      <div class="scroll-x" role="region" tabindex="0" aria-label="Logins"><table class="roster"><tbody>${users.map(u => {
        const kids = (u.player_ids || []).map(id => d?.players.find(p => p.id === id)).filter(Boolean);
        return `<tr><td>${esc(u.username)}</td><td>${ROLE_LABEL[u.role] || u.role}${u.role === 'parent' ? `: ${kids.map(k => esc(k.name)).join(', ') || '<span class="muted">no players this season</span>'}` : ''}</td>
        <td>${u.role === 'parent' && d ? `<details class="kids-edit"><summary class="link">Change players</summary>${kidPicker(u.player_ids)}<button type="button" class="save-kids" data-id="${u.id}">Save</button></details>` : ''}
          ${u.username === state.me.username ? '<span class="muted">you</span>' : `<button class="link danger del-u" data-id="${u.id}">Remove</button>`}</td></tr>`;
      }).join('')}</tbody></table></div>
      <form id="addUser">
        <div class="inline">
          <label>Username <input name="username" required autocomplete="off"></label>
          <label>Password <input name="password" type="password" minlength="8" required autocomplete="new-password"></label>
          <label>Access <select name="role" id="roleSel"><option value="viewer">View only</option><option value="admin">Can edit</option><option value="parent">Parent</option></select></label>
          <button class="primary">Add login</button>
        </div>
        <div id="kidPick" hidden><p class="muted small">Which player(s) is this parent's child?</p>${d ? kidPicker([]) : ''}</div>
      </form>
    </section>
    ${d ? deleteSeasonCard(d, seasonParents(users, d)) : ''}
  </div>` : ''}
  <section class="card">
    <h2>Change my password</h2>
    <form id="pw" class="inline">
      <label>Current <input name="current" type="password" required autocomplete="current-password"></label>
      <label>New <input name="password" type="password" minlength="8" required autocomplete="new-password"></label>
      <button>Change password</button>
    </form>
  </section>`;
  bindSeasonPicker();
  const on = (sel, fn) => { const el = document.getElementById(sel); if (el) el.onsubmit = async e => { e.preventDefault(); try { await fn(formData(e.target), e.target); } catch (err) { toast(err.message, true); } }; };
  const refresh = async msg => { await loadSeasons(); await loadSeason(); toast(msg); viewSettings(); };

  on('seasonEdit', async f => { await api(`/seasons/${state.seasonId}`, { method: 'PUT', body: f }); await refresh('Season saved'); });
  on('addPlayer', async f => { await api('/players', { method: 'POST', body: { ...f, season_id: state.seasonId } }); await refresh('Player added'); });
  on('newSeason', async f => {
    const r = await api('/seasons', { method: 'POST', body: { ...f, copyPlayersFrom: f.copy ? state.seasonId : null } });
    state.seasonId = r.id; localStorage.seasonId = r.id; await refresh('Season created');
  });
  on('seasonDelete', async f => {
    const same = v => v.trim().toLowerCase();
    if (same(f.confirm) !== same(d.season.name)) throw new Error(`Type "${d.season.name}" to delete this season`);
    const parents = f.parents ? seasonParents(users, d) : [];
    await api(`/seasons/${d.season.id}`, { method: 'DELETE' });
    for (const u of parents) await api(`/users/${u.id}`, { method: 'DELETE' });
    clearSeasonFromDevice(d);
    await refresh('Season deleted');
  });
  const pickedKids = el => [...el.querySelectorAll('.kid-box:checked')].map(c => Number(c.value));
  const roleSel = document.getElementById('roleSel');
  if (roleSel) roleSel.onchange = () => { document.getElementById('kidPick').hidden = roleSel.value !== 'parent'; };
  on('addUser', async (f, form) => { await api('/users', { method: 'POST', body: { ...f, player_ids: pickedKids(form) } }); await refresh('Login added'); });
  $app.querySelectorAll('.save-kids').forEach(b => b.onclick = async () => {
    try { await api(`/users/${b.dataset.id}`, { method: 'PUT', body: { player_ids: pickedKids(b.closest('details')) } }); await refresh('Players updated'); }
    catch (err) { toast(err.message, true); }
  });
  on('pw', async (f, form) => { await api('/password', { method: 'POST', body: f }); form.reset(); toast('Password changed'); });
  $app.querySelectorAll('.save-p').forEach(b => b.onclick = async () => {
    const tr = b.closest('tr');
    await api(`/players/${tr.dataset.id}`, { method: 'PUT', body: { name: tr.querySelector('[data-f=name]').value, number: tr.querySelector('[data-f=number]').value } });
    await refresh('Player saved');
  });
  $app.querySelectorAll('.del-p').forEach(b => b.onclick = async () => {
    if (!confirm('Remove this player? Their stats for this season will be deleted too.')) return;
    await api(`/players/${b.closest('tr').dataset.id}`, { method: 'DELETE' }); await refresh('Player removed');
  });
  $app.querySelectorAll('.del-u').forEach(b => b.onclick = async () => {
    if (!confirm('Remove this login?')) return;
    await api(`/users/${b.dataset.id}`, { method: 'DELETE' }); await refresh('Login removed');
  });
}

// ---------- live (phone) stat entry ----------
// One player at a time with big buttons. Every tap is kept on the phone first,
// then saved to the server a moment later, so a weak gym signal doesn't lose stats.
const LIVE_STATS = [['reb', 'Rebound'], ['ast', 'Assist'], ['stl', 'Steal'], ['blk', 'Block'], ['tov', 'Turnover'], ['pf', 'Foul']];
const liveTimers = {};
window.addEventListener('online', () => window.liveRetry?.());

function viewLive(id) {
  if (!state.data) return noSeason();
  const g = state.data.games.find(x => x.id === Number(id));
  if (!g || !isAdmin()) { location.hash = g ? `#/game/${g.id}` : '#/'; return; }
  const { players } = state.data;
  const key = 'hoops-live-' + g.id;
  const empty = () => Object.fromEntries(STATS.map(([k]) => [k, 0]));
  let s = JSON.parse(localStorage.getItem(key) || 'null');
  if (!s || !s.dirty) { // nothing unsaved on this phone: start from what the server has
    const statRows = state.data.stats.filter(x => x.game_id === g.id);
    const att = state.data.game_attendance.filter(a => a.game_id === g.id).map(a => a.player_id);
    const present = att.length ? att : statRows.map(x => x.player_id);
    s = { present, lines: {}, opp: g.opp_score ?? 0, sel: null, undo: [], phase: present.length ? 'play' : 'roster', dirty: false };
    statRows.forEach(r => { s.lines[r.player_id] = Object.fromEntries(STATS.map(([k]) => [k, r[k]])); });
  }
  players.forEach(p => { s.lines[p.id] ??= empty(); });
  s.present = s.present.filter(pid => players.some(p => p.id === pid));
  if (!s.present.includes(s.sel)) s.sel = s.present[0] ?? null;
  let status = s.dirty ? 'Not saved yet' : 'All saved';
  navigator.wakeLock?.request('screen').catch(() => {}); // keep the screen on during the game

  const persist = () => localStorage.setItem(key, JSON.stringify(s));
  const teamPts = () => s.present.reduce((t, pid) => t + pts(s.lines[pid]), 0);
  const first = pid => players.find(p => p.id === pid)?.name.split(' ')[0] || '';

  async function save() {
    clearTimeout(liveTimers[key]);
    const body = {
      date: g.date, time: g.time, opponent: g.opponent, notes: g.notes, team_score: teamPts(), opp_score: s.opp,
      present: s.present, lines: s.present.map(pid => ({ player_id: pid, ...s.lines[pid] })),
    };
    try {
      await api(`/games/${g.id}`, { method: 'PUT', body });
      s.dirty = false; persist(); status = 'All saved';
      loadSeason().catch(() => {});
    } catch {
      status = 'No signal: kept on this phone, retrying';
      liveTimers[key] = setTimeout(save, 5000);
    }
    paintStatus();
    return !s.dirty;
  }
  window.liveRetry = () => { if (s.dirty) save(); };
  function change() {
    s.dirty = true; status = 'Saving…'; persist();
    clearTimeout(liveTimers[key]); liveTimers[key] = setTimeout(save, 700);
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(12);
    render();
  }
  function apply(entry, sign) {
    if (entry.opp) s.opp = Math.max(0, s.opp + sign * entry.opp);
    for (const [k, n] of Object.entries(entry.diff || {})) s.lines[entry.pid][k] = Math.max(0, s.lines[entry.pid][k] + sign * n);
  }
  function record(entry) { apply(entry, 1); s.undo.push(entry); if (s.undo.length > 60) s.undo.shift(); change(); if (entry.label) announce(entry.label); }
  function paintStatus() {
    const el = document.getElementById('liveStatus');
    if (el) { el.textContent = status; el.className = 'live-status' + (status.startsWith('No signal') ? ' bad' : status === 'All saved' ? ' ok' : ''); }
  }

  function render() {
    if (location.hash !== `#/live/${g.id}`) return;
    const top = `<div class="live-top"><a href="#/game/${g.id}" class="back">← Game</a><span id="liveStatus"></span></div>`;
    if (s.phase === 'roster') {
      $app.innerHTML = `<div class="live">${top}
        <h1>Who's here?</h1>
        <p class="muted">vs ${esc(g.opponent || 'Opponent')} · ${fmtDate(g.date)}${g.time ? ' · ' + fmtTime(g.time) : ''}</p>
        <div class="roster-pick">${players.map(p => `<button type="button" class="pick ${s.present.includes(p.id) ? 'on' : ''}" aria-pressed="${s.present.includes(p.id)}" data-pid="${p.id}">${esc(playerLabel(p))}</button>`).join('')}</div>
        <div class="live-actions">
          <button type="button" id="allHere">Everyone's here</button>
          <button type="button" class="primary" id="start" ${s.present.length ? '' : 'disabled'}>Start stats (${s.present.length} here)</button>
        </div></div>`;
      $app.querySelectorAll('.pick').forEach(b => b.onclick = () => {
        const pid = Number(b.dataset.pid);
        s.present = s.present.includes(pid) ? s.present.filter(x => x !== pid) : players.map(p => p.id).filter(x => x === pid || s.present.includes(x));
        change();
      });
      document.getElementById('allHere').onclick = () => { s.present = players.map(p => p.id); change(); };
      document.getElementById('start').onclick = () => { s.phase = 'play'; s.sel = s.present.includes(s.sel) ? s.sel : s.present[0]; persist(); render(); };
      return paintStatus();
    }
    const sel = players.find(p => p.id === s.sel), l = s.lines[s.sel];
    const last = s.undo[s.undo.length - 1];
    $app.innerHTML = `<div class="live">${top}
      <div class="scoreboard">
        <div class="side"><span>${esc(state.data.season.team || 'Us')}</span><b>${teamPts()}</b></div>
        <div class="side"><span>${esc(g.opponent || 'Them')}</span><b>${s.opp}</b>
          <div class="opp-btns">${[1, 2, 3].map(n => `<button type="button" data-opp="${n}" aria-label="Opponent scored ${n}">+${n}</button>`).join('')}<button type="button" data-opp="-1" aria-label="Take 1 point off the opponent">−1</button></div></div>
      </div>
      <div class="chips-row">${s.present.map(pid => {
        const p = players.find(x => x.id === pid);
        return `<button type="button" class="pchip ${pid === s.sel ? 'on' : ''}" aria-pressed="${pid === s.sel}" data-sel="${pid}">${p.number !== '' ? `<b>#${esc(p.number)}</b> ` : ''}${esc(first(pid))}<small>${pts(s.lines[pid])} pts</small></button>`;
      }).join('')}</div>
      ${sel ? `<div class="live-player">
        <h2>${esc(playerLabel(sel))}</h2>
        <p class="line"><b>${pts(l)} PTS</b> · ${l.reb} REB · ${l.ast} AST · ${l.stl} STL · ${l.blk} BLK · ${l.tov} TO · ${l.pf} PF<br>
          FG ${l.fg2m + l.fg3m}-${l.fg2a + l.fg3a} · 3PT ${l.fg3m}-${l.fg3a} · FT ${l.ftm}-${l.fta}</p>
        <div class="shot-grid">${[['fg2', '2 pts'], ['fg3', '3 pts'], ['ft', 'Free throw']].map(([k, label]) =>
          `<button type="button" class="made" data-shot="${k}" data-made="1" aria-label="${label} made by ${esc(first(s.sel))}">${label}<small>Made</small></button>
           <button type="button" class="miss" data-shot="${k}" data-made="0" aria-label="${label} missed by ${esc(first(s.sel))}">${label}<small>Missed</small></button>`).join('')}</div>
        <div class="stat-grid">${LIVE_STATS.map(([k, label]) => `<button type="button" data-stat="${k}" aria-label="${label} for ${esc(first(s.sel))}, ${l[k]} so far">${label}<small>${l[k]}</small></button>`).join('')}</div>
      </div>` : '<p class="muted">Pick who\'s here first.</p>'}
      <div class="live-actions">
        <button type="button" id="undo" ${last ? '' : 'disabled'}>Undo${last ? `: ${esc(last.label)}` : ''}</button>
        <button type="button" id="roster">Who's here</button>
        <button type="button" class="primary" id="done">Done</button>
      </div></div>`;
    $app.querySelectorAll('[data-sel]').forEach(b => b.onclick = () => { s.sel = Number(b.dataset.sel); persist(); render(); });
    $app.querySelectorAll('[data-shot]').forEach(b => b.onclick = () => {
      const k = b.dataset.shot, made = b.dataset.made === '1';
      const diff = { [k + 'a']: 1 }; if (made) diff[k + 'm'] = 1;
      const what = { fg2: '2', fg3: '3', ft: 'FT' }[k];
      record({ pid: s.sel, diff, label: `${first(s.sel)} ${what} ${made ? 'made' : 'missed'}` });
    });
    $app.querySelectorAll('[data-stat]').forEach(b => b.onclick = () =>
      record({ pid: s.sel, diff: { [b.dataset.stat]: 1 }, label: `${first(s.sel)} ${b.textContent.replace(/\d+$/, '').trim().toLowerCase()}` }));
    $app.querySelectorAll('[data-opp]').forEach(b => b.onclick = () => {
      const n = Number(b.dataset.opp);
      if (n < 0 && s.opp === 0) return;
      record({ opp: n, label: `${g.opponent || 'Them'} ${n > 0 ? '+' + n : n}` });
    });
    document.getElementById('undo').onclick = () => { const e = s.undo.pop(); if (e) { apply(e, -1); change(); } };
    document.getElementById('roster').onclick = () => { s.phase = 'roster'; persist(); render(); };
    document.getElementById('done').onclick = async () => {
      if (s.dirty && !(await save())) return toast('Not saved yet: no signal. Your stats are safe on this phone.', true);
      localStorage.removeItem(key);
      await loadSeason(); location.hash = `#/box/${g.id}`;
    };
    paintStatus();
  }
  render();
  if (s.dirty) save();
}

// ---------- practices ----------
function viewPractice(id) {
  if (!state.data) return noSeason();
  const { players, practices, practice_attendance } = state.data;
  const pr = practices.find(x => x.id === Number(id));
  if (!pr) { $app.innerHTML = '<p>Practice not found.</p>'; return; }
  const here = new Set(practice_attendance.filter(a => a.practice_id === pr.id).map(a => a.player_id));
  const head = `<a href="#/" class="back">← Season</a><h1>Practice</h1>
    <p class="muted">${longDate(pr.date)}${pr.time ? ' · ' + fmtTime(pr.time) : ''}</p>`;
  if (!isAdmin()) {
    $app.innerHTML = `<div class="page-head"><div>${head}</div></div>
      <div class="roster-pick">${players.map(p => `<span class="pick ${here.has(p.id) ? 'on' : ''}">${esc(playerLabel(p))}${here.has(p.id) ? '' : ' (absent)'}</span>`).join('')}</div>
      ${pr.notes ? `<p class="notes">${esc(pr.notes)}</p>` : ''}`;
    return;
  }
  $app.innerHTML = `<div class="page-head"><div>${head}</div></div>
  <form id="practice">
    <div class="game-info">
      <label>Date <input type="date" name="date" value="${esc(pr.date)}" required></label>
      <label>Time <input type="time" name="time" value="${esc(pr.time)}"></label>
    </div>
    <h2>Who came? <span class="muted small" id="hereCount"></span></h2>
    <div class="roster-pick">${players.map(p => `<button type="button" class="pick ${here.has(p.id) ? 'on' : ''}" aria-pressed="${here.has(p.id)}" data-pid="${p.id}">${esc(playerLabel(p))}</button>`).join('')}</div>
    <p><button type="button" class="link" id="allHere">Everyone was here</button></p>
    <label>Notes <textarea name="notes" rows="2" placeholder="What you worked on">${esc(pr.notes)}</textarea></label>
    <div class="form-actions"><button class="primary">Save attendance</button><button type="button" class="danger" id="delPractice">Delete practice</button></div>
  </form>`;
  const count = () => document.getElementById('hereCount').textContent = `${here.size} of ${players.length}`;
  const form = document.getElementById('practice');
  form.querySelectorAll('.pick').forEach(b => b.onclick = () => {
    const pid = Number(b.dataset.pid);
    here.has(pid) ? here.delete(pid) : here.add(pid);
    setOn(b, here.has(pid)); count();
  });
  document.getElementById('allHere').onclick = () => { players.forEach(p => here.add(p.id)); form.querySelectorAll('.pick').forEach(b => setOn(b, true)); count(); };
  count();
  form.onsubmit = async e => {
    e.preventDefault();
    try {
      await api(`/practices/${pr.id}`, { method: 'PUT', body: { ...formData(form), present: [...here] } });
      await loadSeason(); toast('Attendance saved'); location.hash = '#/';
    } catch (err) { toast(err.message, true); }
  };
  document.getElementById('delPractice').onclick = async () => {
    if (!confirm('Delete this practice and its attendance?')) return;
    await api(`/practices/${pr.id}`, { method: 'DELETE' }); await loadSeason(); toast('Practice deleted'); location.hash = '#/';
  };
}

// ---------- boot & routing ----------
async function loadSeasons() {
  state.seasons = await api('/seasons');
  const saved = Number(localStorage.seasonId);
  state.seasonId = state.seasons.some(s => s.id === state.seasonId) ? state.seasonId
    : state.seasons.some(s => s.id === saved) ? saved : state.seasons[0]?.id ?? null;
}
async function loadSeason() {
  state.data = state.seasonId ? await api(`/seasons/${state.seasonId}`) : null;
}
// Shown while the first data loads: the shape of the season page, so nothing jumps when it arrives.
const skeleton = () => `<div class="skeleton" aria-hidden="true"><div class="sk sk-title"></div><div class="tiles">${
  '<div class="tile"><div class="sk sk-line"></div><div class="sk sk-num"></div></div>'.repeat(4)}</div><div class="sk sk-chart"></div></div>`;
// A page that couldn't load says why and offers one way to try again, never a blank screen or a raw error.
function viewLoadError(err, retry) {
  $app.removeAttribute('aria-busy');
  const offline = !navigator.onLine || err?.message === OFFLINE_MSG;
  $app.innerHTML = `<section class="load-error" role="alert">
    <h1>${offline ? 'You’re offline' : 'Couldn’t load this page'}</h1>
    <p>${offline ? 'Hoops Stats needs a connection to load the team. Stats entered in live entry stay on this phone until they’re saved.' : esc(err?.message || SERVER_MSG)}</p>
    <button type="button" class="primary" id="retryLoad">Try again</button>
  </section>`;
  document.getElementById('retryLoad').onclick = () => { $app.innerHTML = ''; retry(); };
}
async function boot() {
  try { await bootInner(); } catch (err) { viewLoadError(err, boot); }
}
async function bootInner() {
  if ($app.childElementCount === 0) { $app.innerHTML = skeleton(); $app.setAttribute('aria-busy', 'true'); }
  const r = await api('/me');
  state.me = r.user;
  if (!state.me) { $app.removeAttribute('aria-busy'); return viewAuth(r.needsSetup); }
  document.getElementById('demoBar').hidden = !inDemo();
  document.getElementById('who').textContent = inDemo() ? 'Demo' : state.me.username + (state.me.role === 'viewer' ? ' (view only)' : isParent() ? ' (parent)' : '');
  document.querySelector('.topbar nav a[href="#/"]').textContent = isParent() ? 'My player' : 'Season';
  await loadSeasons(); await loadSeason();
  await route();
  $app.removeAttribute('aria-busy');
}
// Route, then play the page's entrance: a quick fade, and big whole numbers counting up.
async function route() {
  const fresh = location.hash !== route.last; route.last = location.hash;
  try { await renderRoute(); } catch (err) { return viewLoadError(err, route); }
  if (fresh && !reducedMotion()) { $app.classList.remove('page-in'); void $app.offsetWidth; $app.classList.add('page-in'); }
  countUp();
}
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function countUp() {
  if (reducedMotion()) return;
  // Only plain numbers in text-only elements: never one a coach is editing.
  const els = [...$app.querySelectorAll('.tile strong, .ho-cheer strong, .ho-big strong, .ho-highlights strong, .ho-games strong')]
    .filter(el => !el.children.length && !el.isContentEditable && (el.dataset.n || /^\d+$/.test(el.textContent.trim())));
  // The real number is kept on the element, so a second call mid-count never starts from a half-counted value.
  els.forEach(el => { el.dataset.n ??= el.textContent.trim(); });
  const run = countUp.run = (countUp.run || 0) + 1;
  const ends = els.map(el => Number(el.dataset.n)), t0 = performance.now(), ms = 700;
  if (!ends.some(n => n > 1)) return;
  const done = () => els.forEach((el, i) => { el.textContent = ends[i]; });
  addEventListener('beforeprint', done, { once: true });
  const step = now => {
    const k = Math.min(1, (now - t0) / ms), ease = 1 - Math.pow(1 - k, 3);
    if (run !== countUp.run) return;
    els.forEach((el, i) => { if (el.isConnected) el.textContent = Math.round(ends[i] * ease); });
    if (k < 1) requestAnimationFrame(step); else done();
  };
  requestAnimationFrame(step);
}
function renderRoute() {
  if (!state.me) return boot();
  document.getElementById('topbar').hidden = false;
  const [, page, id] = location.hash.split('/');
  document.querySelectorAll('.topbar nav a').forEach(a => {
    // Every printout page counts as being under "Print".
    const navPage = ['report', 'handout', 'cards', 'sheet', 'box'].includes(page) ? 'print' : page;
    const on = a.getAttribute('href') === '#/' + (navPage || '');
    a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  if (page === 'game') return viewGame(id);
  if (page === 'box') {
    const g = state.data?.games.find(x => x.id === Number(id));
    if (!g) return viewSeason();
    return viewBoxScore(g, state.data.season, state.data.players, pid => state.data.stats.find(s => s.game_id === g.id && s.player_id === pid));
  }
  if (page === 'player') return viewPlayer(id);
  if (page === 'live') return viewLive(id);
  if (page === 'practice') return viewPractice(id);
  if (page === 'print') return viewPrint();
  if (page === 'report') return viewReport();
  if (page === 'handout') return viewHandout();
  if (page === 'cards') return viewCards(id);
  if (page === 'sheet') return viewBlankSheet(id);
  if (page === 'settings') return viewSettings();
  if (isParent()) return viewParentHome();
  return viewSeason();
}
window.addEventListener('hashchange', async () => {
  await route();
  const h = $app.querySelector('h1');
  if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
});
const exitDemo = () => { delete sessionStorage.demo; delete localStorage.seasonId; state.me = null; document.getElementById('demoBar').hidden = true; location.hash = '#/'; boot(); };
document.getElementById('exitDemo').onclick = exitDemo;
// Print buttons and the skip link (no inline handlers, so the Content-Security-Policy can block inline script).
document.addEventListener('click', e => {
  if (e.target.closest?.('[data-print]')) print();
  if (e.target.closest?.('.skip[href="#app"]')) { e.preventDefault(); $app.focus(); }
});
// Escape closes an open "Change players" panel and puts focus back on its toggle.
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const open = document.activeElement?.closest?.('details[open]') || document.querySelector('details[open]');
  if (open) { open.open = false; open.querySelector('summary')?.focus(); }
});
// Offline banner: shown while the browser has no connection.
const netBar = document.getElementById('netBar');
const showNet = () => { netBar.hidden = navigator.onLine; };
window.addEventListener('online', () => { showNet(); toast('Back online'); });
window.addEventListener('offline', showNet);
showNet();
document.getElementById('logout').onclick = async () => { if (inDemo()) return exitDemo(); await api('/logout', { method: 'POST' }); state.me = null; location.hash = '#/'; boot(); };
boot();
