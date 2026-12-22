// Site checks over the files in public/ (checklist standards 4 copy, 5 links/SEO, 10 privacy and security, 16 AI search).
// The browser half (third-party requests, headers as served, consent) is e2e/site.spec.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HYPE, EXCLAMATION, findAll, headInfo, isNoindex, checkJsonLd, internalRefs, ids } from '../scripts/site-checks/lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const HTML = fs.readdirSync(PUB).filter((f) => f.endsWith('.html'));
const INDEXED = HTML.filter((f) => !isNoindex(headInfo(read(f))));
const TEXT_FILES = [...HTML, 'main.js', 'demo.js', 'llms.txt'];

// ---------- 4. Copy ----------
// Interface text has no hype words and no exclamation marks. The only "!" left is the old default coach note,
// kept word for word so a saved copy of it is recognised and replaced with the new wording.
const ALLOWED_EXCLAMATION_LINES = [/^const OLD_NOTE(_2)? = 'Great season, Pups! /];
// Products we must never name or compare against (identify-only cases don't exist on this site).
const COMPETITORS = /\b(GameChanger|TeamSnap|iScore|Hudl|MaxPreps|ShotTracker|SportsEngine|Heja|LeagueApps)\b/gi;

test('copy: no hype words, exclamation marks or competitor names', () => {
  const hits = [];
  for (const f of TEXT_FILES) {
    const lines = read(f).split('\n');
    lines.forEach((line, i) => {
      for (const h of findAll(line, HYPE)) hits.push(`${f}:${i + 1} hype ${h}`);
      for (const h of findAll(line, COMPETITORS)) hits.push(`${f}:${i + 1} competitor ${h}`);
      if (ALLOWED_EXCLAMATION_LINES.some((re) => re.test(line.trim()))) return;
      // In scripts, only text inside quotes counts (code uses "!" as an operator).
      const text = f.endsWith('.js') ? (line.match(/(['"`])(?:\\.|(?!\1).)*\1/g) || []).join(' ') : line;
      for (const h of findAll(text, EXCLAMATION)) hits.push(`${f}:${i + 1} "!" ${h}`);
    });
  }
  assert.deepEqual(hits, []);
});

// ---------- 5. Links and SEO ----------
test('seo: every indexed page has a unique title and description, a share image that exists, a canonical URL and JSON-LD', () => {
  const titles = new Map(), descs = new Map(), problems = [];
  for (const f of INDEXED) {
    const info = headInfo(read(f));
    if (!info.title) problems.push(`${f}: no title`);
    if (!info.description || info.description.length < 50) problems.push(`${f}: description missing or short`);
    if (titles.has(info.title)) problems.push(`${f}: same title as ${titles.get(info.title)}`);
    if (descs.has(info.description)) problems.push(`${f}: same description as ${descs.get(info.description)}`);
    titles.set(info.title, f); descs.set(info.description, f);
    for (const img of [info.ogImage, info.twitterImage]) {
      const local = img && new URL(img).pathname;
      if (!local || !fs.existsSync(path.join(PUB, local))) problems.push(`${f}: share image ${img} missing`);
    }
    if (!info.canonical) problems.push(`${f}: no canonical`);
    if (!info.jsonLd.length) problems.push(`${f}: no JSON-LD`);
    for (const raw of info.jsonLd) for (const p of checkJsonLd(raw)) problems.push(`${f}: JSON-LD ${p}`);
  }
  assert.deepEqual(problems, []);
});

test('links: every internal link, script, stylesheet and #anchor resolves', () => {
  const broken = [];
  for (const f of HTML) {
    const html = read(f);
    for (const ref of internalRefs(html)) {
      const [file, hash] = ref.split('#');
      const clean = file.split('?')[0];
      if (!clean) { // same-page anchor; "#/..." are the app's own routes
        if (hash && !hash.startsWith('/') && !ids(html).has(hash)) broken.push(`${f}: #${hash}`);
        continue;
      }
      const target = clean === '/' ? 'index.html' : clean.replace(/^\//, '');
      if (!fs.existsSync(path.join(PUB, target))) broken.push(`${f}: ${ref}`);
    }
  }
  // Links inside the app's templates (main.js) that point at real files.
  for (const m of read('main.js').matchAll(/href="(\/[^"#?$]+)/g)) if (!fs.existsSync(path.join(PUB, m[1]))) broken.push(`main.js: ${m[1]}`);
  assert.deepEqual(broken, []);
});

// ---------- 16. AI search ----------
test('ai search: llms.txt, sitemap and robots.txt let AI search read the public pages', () => {
  const llms = read('llms.txt');
  assert.match(llms, /^# Hoops Stats\n\n> .{80,}/, 'llms.txt starts with the name and a one-paragraph summary');
  for (const m of llms.matchAll(/\]\((https:\/\/hoops-stats-hazel\.vercel\.app[^)]*)\)/g)) {
    const p = new URL(m[1]).pathname;
    assert.ok(p === '/' || fs.existsSync(path.join(PUB, p)), `llms.txt links to ${m[1]}, which doesn't exist`);
  }
  const sitemap = read('sitemap.xml');
  for (const f of INDEXED) assert.ok(sitemap.includes(f === 'index.html' ? 'vercel.app/</loc>' : `/${f}</loc>`), `${f} missing from sitemap.xml`);

  // robots.txt: group the rules by user agent, then check each AI crawler (or * if it has no group) may read "/".
  const groups = []; let cur = null, lastWasAgent = false;
  for (const raw of read('robots.txt').split('\n')) {
    const line = raw.replace(/#.*/, '').trim(); if (!line) continue;
    const [k, ...v] = line.split(':'); const key = k.trim().toLowerCase(), val = v.join(':').trim();
    if (key === 'user-agent') { if (!lastWasAgent) groups.push(cur = { agents: [], rules: [] }); cur.agents.push(val.toLowerCase()); lastWasAgent = true; }
    else { lastWasAgent = false; if (cur && (key === 'allow' || key === 'disallow')) cur.rules.push([key, val]); }
  }
  for (const bot of ['oai-searchbot', 'perplexitybot', 'claudebot', 'google-extended']) {
    const g = groups.find((x) => x.agents.includes(bot)) || groups.find((x) => x.agents.includes('*'));
    assert.ok(g, `no robots.txt rules apply to ${bot}`);
    assert.ok(!g.rules.some(([k, v]) => k === 'disallow' && (v === '/' || v === '/*')), `robots.txt blocks ${bot}`);
  }
  assert.match(read('robots.txt'), /^Sitemap: https:\/\/hoops-stats-hazel\.vercel\.app\/sitemap\.xml$/m);

  // The home page describes the app as a WebApplication, and says what it is in plain HTML (not only in scripts).
  const home = headInfo(read('index.html'));
  const types = home.jsonLd.flatMap((raw) => (JSON.parse(raw)['@graph'] || [JSON.parse(raw)]).map((n) => n['@type']));
  assert.ok(types.includes('WebApplication') && types.includes('WebSite'), `home JSON-LD types: ${types}`);
  assert.match(read('index.html'), /<noscript>[\s\S]*Stats for a youth basketball team[\s\S]*<\/noscript>/);
});

// ---------- 10. Privacy and security ----------
// Every outside service that gets user data, and how we know it's used. The privacy page must name each one in use
// and nothing that's gone. Browser-side domains are checked in e2e/site.spec.js (there are none today).
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const SERVICES = {
  Vercel: fs.existsSync(path.join(ROOT, 'vercel.json')), // hosting + server functions
  Sentry: fs.existsSync(path.join(ROOT, 'public/error-report.js')), // error reports from the browser (check 27)
  Neon: Boolean(pkg.dependencies.pg), // the Postgres database on Vercel (README: Storage → Neon)
  Anthropic: Boolean(pkg.dependencies['@anthropic-ai/sdk']), // reads stat sheet photos
};
// SDKs that would mean an outside service we haven't listed above.
const KNOWN_DEPS = ['pg', '@anthropic-ai/sdk'];

test('privacy: the privacy page names every outside service in use, and only those', () => {
  const unknown = Object.keys(pkg.dependencies).filter((d) => !KNOWN_DEPS.includes(d));
  assert.deepEqual(unknown, [], 'New dependency: if it sends user data anywhere, add it to SERVICES and the privacy page');
  const page = read('privacy.html');
  const section = page.split('<h2>Outside services</h2>')[1]?.split('<h2>')[0] || '';
  const named = [...section.matchAll(/<li><strong>([^<]+)<\/strong>/g)].map((m) => m[1]);
  assert.deepEqual(named.sort(), Object.keys(SERVICES).filter((k) => SERVICES[k]).sort());
  assert.match(page, /no analytics, advertising or tracking cookies/);
  // Every page links to the privacy page (the app's sign-in screen is built by main.js).
  assert.match(read('main.js'), /href="\/privacy\.html"/);
});

test('security: no secrets or keys in the code', () => {
  const files = execSync('git ls-files --cached --others --exclude-standard', { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((f) => f && !/\.(png|gif|jpe?g|svg|ico)$/.test(f) && !f.startsWith('docs/screenshots'));
  const SECRET = /(sk-ant-[a-z0-9-]{10,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(?:ql)?:\/\/[^\s:'"`]+:[^\s@'"`]{6,}@|ghp_[A-Za-z0-9]{30,}|xox[bap]-[A-Za-z0-9-]{10,})/;
  const hits = files.filter((f) => fs.existsSync(path.join(ROOT, f)) && SECRET.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  assert.deepEqual(hits, []);
});

test('security: vercel.json sends CSP (no inline script), HSTS, nosniff and Referrer-Policy on every path', () => {
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const all = v.headers.find((h) => h.source === '/(.*)');
  const h = Object.fromEntries(all.headers.map((x) => [x.key.toLowerCase(), x.value]));
  assert.match(h['content-security-policy'], /script-src 'self'(;|$)/);
  assert.match(h['content-security-policy'], /frame-ancestors 'none'/);
  assert.match(h['strict-transport-security'], /max-age=\d{8,}/);
  assert.equal(h['x-content-type-options'], 'nosniff');
  assert.ok(h['referrer-policy']);
  // Inline handlers would be blocked by that CSP.
  for (const f of [...HTML, 'main.js']) assert.doesNotMatch(read(f), /\son[a-z]+="/, `${f} has an inline on…= handler`);
});

// ---------- 13. Release check ----------
// A CSS or JS file that changed since the last commit must have a new ?v= on every page that loads it,
// so phones don't keep the old copy. (Manual release steps are in docs/RELEASE.md.)
test('release: changed CSS/JS files have their ?v= cache-busting number bumped', () => {
  const git = (args) => { try { return execSync(`git ${args}`, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
  if (git('rev-parse HEAD') === null) return; // not a git checkout
  const pages = [...HTML, 'main.js'];
  const problems = [];
  for (const asset of fs.readdirSync(PUB).filter((f) => /\.(css|js)$/.test(f))) {
    const before = git(`show HEAD:public/${asset}`);
    if (before === null || before === read(asset)) continue; // new or unchanged
    for (const page of pages) {
      const now = read(page).match(new RegExp(`/${asset.replace('.', '\\.')}\\?v=(\\d+)`))?.[1];
      const old = (git(`show HEAD:public/${page}`) || '').match(new RegExp(`/${asset.replace('.', '\\.')}\\?v=(\\d+)`))?.[1];
      if (now && old && Number(now) <= Number(old)) problems.push(`${asset} changed but ${page} still loads ?v=${now}`);
    }
  }
  assert.deepEqual(problems, []);
});
