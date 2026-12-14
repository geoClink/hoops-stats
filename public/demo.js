// Demo mode: a made-up team that lives only in this browser tab. Nothing here talks to the server,
// so visitors can click everything (including live entry) without seeing or touching real players.
(() => {
  const COLS = ['fg2m', 'fg2a', 'fg3m', 'fg3a', 'ftm', 'fta', 'reb', 'ast', 'stl', 'blk', 'tov', 'pf'];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ri = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  const iso = d => d.toISOString().slice(0, 10);
  const dayOffset = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };

  const db = { seasons: [], players: [], games: [], stats: [], practices: [], practice_attendance: [], game_attendance: [], sheets: [] };
  let nextId = 9001;
  const id = () => nextId++;

  const season = { id: id(), name: 'Winter season', team: 'Riverside Hawks (demo)' };
  db.seasons.push(season);

  // [name, jersey, skill 0-1, how much they improve over the season, shoots threes?]
  const ROSTER = [
    ['Maya R.', '3', .85, .3, true], ['Jordan T.', '5', .7, .6, false], ['Ava L.', '10', .6, .8, true],
    ['Eli K.', '12', .55, .4, false], ['Noah P.', '21', .45, 1, false], ['Zoe M.', '23', .4, .7, true],
    ['Leo S.', '30', .35, .9, false], ['Ivy C.', '33', .3, .5, false],
  ];
  const players = ROSTER.map(([name, number, skill, grow, three]) => {
    const p = { id: id(), season_id: season.id, name, number };
    db.players.push(p);
    return { p, skill, grow, three };
  });

  // Saturday games: nine played, two coming up. Practices on Tuesdays and Thursdays.
  const sat = dayOffset(-((new Date().getDay() + 1) % 7 || 7)); // most recent Saturday before today
  const OPP = ['Lakeside Lions', 'Oak Hill Owls', 'Westfield Wolves', 'Cedar Park Comets', 'Northgate Knights',
    'Maple Grove Mavericks', 'Pine Ridge Panthers', 'Brookside Bears', 'Eastwood Eagles', 'Lakeside Lions', 'Oak Hill Owls'];
  const played = 9;
  for (let i = 0; i < OPP.length; i++) {
    const d = new Date(sat); d.setDate(sat.getDate() + (i - played + 1) * 7);
    const g = { id: id(), season_id: season.id, date: iso(d), time: i % 2 ? '10:30' : '09:00', opponent: OPP[i],
      team_score: null, opp_score: null, notes: '' };
    db.games.push(g);
    if (i >= played) continue;
    const t = i / (played - 1); // 0 early season → 1 late season
    let total = 0;
    for (const { p, skill, grow, three } of players) {
      if (rnd() < .08) continue; // missed the game
      db.game_attendance.push({ game_id: g.id, player_id: p.id });
      const lvl = Math.min(1, skill * .7 + grow * t * .45 + rnd() * .2);
      const l = Object.fromEntries(COLS.map(c => [c, 0]));
      l.fg2a = ri(0, 2) + Math.round(lvl * 5); l.fg2m = Math.round(l.fg2a * (.15 + lvl * .3 + rnd() * .1));
      if (three && rnd() < .5) { l.fg3a = ri(0, 1) + Math.round(lvl); l.fg3m = rnd() < lvl * .35 ? 1 : 0; }
      l.fta = rnd() < .5 ? ri(0, 2) : 0; l.ftm = Math.round(l.fta * (.3 + lvl * .4));
      l.reb = ri(0, 1) + Math.round(lvl * 4); l.ast = Math.round(lvl * 2 * rnd());
      l.stl = ri(0, 1) + Math.round(lvl * rnd() * 2); l.blk = rnd() < lvl * .25 ? 1 : 0;
      l.tov = ri(0, 3) + Math.round((1 - lvl) * 2); l.pf = ri(0, 3);
      total += l.fg2m * 2 + l.fg3m * 3 + l.ftm;
      db.stats.push({ game_id: g.id, player_id: p.id, ...l });
    }
    g.team_score = total;
    g.opp_score = Math.max(4, total + ri(-8, 6) - Math.round(t * 4));
    if (g.opp_score === total) g.opp_score++;
  }
  for (let w = -8; w <= 1; w++) for (const off of [-4, -2]) {
    const d = new Date(sat); d.setDate(sat.getDate() + w * 7 + off);
    const pr = { id: id(), season_id: season.id, date: iso(d), time: '17:30', notes: '' };
    db.practices.push(pr);
    if (iso(d) > iso(new Date())) continue;
    players.forEach(({ p }, i) => { if (i === 1 || rnd() > .12) db.practice_attendance.push({ practice_id: pr.id, player_id: p.id }); });
  }

  const users = [
    { id: 1, username: 'coach', role: 'admin', player_ids: [] },
    { id: 2, username: 'assistant', role: 'viewer', player_ids: [] },
    { id: 3, username: 'maya-family', role: 'parent', player_ids: [players[0].p.id] },
  ];

  const fail = (msg) => { throw new Error(msg); };
  const byId = (list, n) => list.find(x => x.id === n) || fail('Not found');
  const saveAttendance = (table, col, eventId, present) => {
    db[table] = db[table].filter(a => a[col] !== eventId);
    for (const pid of new Set((present || []).map(Number))) db[table].push({ [col]: eventId, player_id: pid });
  };
  const copy = v => JSON.parse(JSON.stringify(v));

  function handle(path, method, b) {
    let m;
    if (path === '/me') return { user: { username: 'coach', role: 'admin' }, needsSetup: false };
    if (path === '/logout') return { ok: true };
    if (path === '/scan') fail('Photo scanning is turned off in the demo. Try Live entry instead.');
    if (path === '/password') fail('Passwords can\'t be changed in the demo.');
    if (path === '/seasons') {
      if (method === 'GET') return [...db.seasons].sort((a, b) => b.id - a.id);
      const s = { id: id(), name: b.name || fail('Season name is required'), team: b.team || '' };
      db.seasons.push(s);
      if (b.copyPlayersFrom) for (const p of db.players.filter(p => p.season_id === Number(b.copyPlayersFrom))) db.players.push({ ...p, id: id(), season_id: s.id });
      return { id: s.id };
    }
    if ((m = /^\/seasons\/(\d+)\/handout$/.exec(path)) && method === 'PUT') { byId(db.seasons, +m[1]).handout = JSON.stringify(b); return { ok: true }; }
    if ((m = /^\/seasons\/(\d+)$/.exec(path))) {
      const sid = Number(m[1]);
      if (method === 'GET') {
        const games = db.games.filter(g => g.season_id === sid).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
        const gids = new Set(games.map(g => g.id));
        const practices = db.practices.filter(p => p.season_id === sid).sort((a, b) => a.date.localeCompare(b.date));
        const pids = new Set(practices.map(p => p.id));
        return copy({ season: byId(db.seasons, sid), games, practices,
          players: db.players.filter(p => p.season_id === sid).sort((a, b) => (parseInt(a.number) || 999) - (parseInt(b.number) || 999)),
          stats: db.stats.filter(s => gids.has(s.game_id)),
          game_attendance: db.game_attendance.filter(a => gids.has(a.game_id)),
          practice_attendance: db.practice_attendance.filter(a => pids.has(a.practice_id)),
          sheets: db.sheets.filter(x => gids.has(x.game_id)) });
      }
      if (method === 'PUT') { Object.assign(byId(db.seasons, sid), { name: b.name, team: b.team }); return { ok: true }; }
      if (method === 'DELETE') { db.seasons = db.seasons.filter(s => s.id !== sid); return { ok: true }; }
    }
    if (path === '/players') {
      const p = { id: id(), season_id: Number(b.season_id), name: b.name || fail('Player name is required'), number: b.number || '' };
      db.players.push(p); return { id: p.id };
    }
    if ((m = /^\/players\/(\d+)$/.exec(path))) {
      const pid = Number(m[1]);
      if (method === 'PUT') { Object.assign(byId(db.players, pid), { name: b.name, number: b.number }); return { ok: true }; }
      db.players = db.players.filter(p => p.id !== pid);
      db.stats = db.stats.filter(s => s.player_id !== pid);
      return { ok: true };
    }
    if ((m = /^\/games\/(\d+)\/sheets$/.exec(path))) {
      const x = { id: id(), game_id: Number(m[1]), added_at: Date.now(), url: `data:${b.media_type || 'image/jpeg'};base64,${b.image}` };
      db.sheets.push(x); return copy(x);
    }
    if ((m = /^\/sheets\/(\d+)$/.exec(path))) { db.sheets = db.sheets.filter(x => x.id !== Number(m[1])); return { ok: true }; }
    if (path === '/games' || (m = /^\/games\/(\d+)$/.exec(path))) {
      const gid = m ? Number(m[1]) : null;
      if (method === 'DELETE') { db.games = db.games.filter(g => g.id !== gid); db.stats = db.stats.filter(s => s.game_id !== gid); return { ok: true }; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) fail('Game date is required');
      const num = v => v === '' || v == null ? null : Number(v);
      const info = { date: b.date, time: b.time || '', opponent: b.opponent || '', team_score: num(b.team_score), opp_score: num(b.opp_score), notes: b.notes || '' };
      let g;
      if (gid) g = Object.assign(byId(db.games, gid), info);
      else db.games.push(g = { id: id(), season_id: Number(b.season_id), ...info });
      db.stats = db.stats.filter(s => s.game_id !== g.id);
      for (const l of b.lines || []) db.stats.push({ game_id: g.id, player_id: Number(l.player_id), ...Object.fromEntries(COLS.map(c => [c, Number(l[c]) || 0])) });
      if (Array.isArray(b.present)) saveAttendance('game_attendance', 'game_id', g.id, b.present);
      return { id: g.id };
    }
    if (path === '/practices' || (m = /^\/practices\/(\d+)$/.exec(path))) {
      const pid = m ? Number(m[1]) : null;
      if (method === 'DELETE') { db.practices = db.practices.filter(p => p.id !== pid); return { ok: true }; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) fail('Practice date is required');
      const info = { date: b.date, time: b.time || '', notes: b.notes || '' };
      let pr;
      if (pid) pr = Object.assign(byId(db.practices, pid), info);
      else db.practices.push(pr = { id: id(), season_id: Number(b.season_id), ...info });
      if (Array.isArray(b.present)) saveAttendance('practice_attendance', 'practice_id', pr.id, b.present);
      return { id: pr.id };
    }
    if (path === '/users' || (m = /^\/users\/(\d+)$/.exec(path))) {
      if (method === 'GET') return copy(users);
      fail('Logins can\'t be changed in the demo.');
    }
    fail('Not available in the demo');
  }

  window.demoApi = async (path, opts = {}) => handle(path, opts.method || 'GET', opts.body ? copy(opts.body) : {});
})();
