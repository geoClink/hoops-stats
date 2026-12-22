// Check 27 (error tracking). Runs the site's error-report.js in a fake browser (node:vm) and checks what
// it would send; never talks to the real Sentry. Same test on every site; only CONFIG differs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = {
  reporter: "public/error-report.js",
  csp: ["vercel.json"],
  privacy: ["public/privacy.html"],
  pages: "public",
};
const INGEST = 'o4511623280066560.ingest.us.sentry.io';
const FAKE_DSN = `https://0123abcd@${INGEST}/42`;

const source = readFileSync(join(ROOT, CONFIG.reporter), 'utf8');
const setting = (name) => (new RegExp(`var ${name} = ([^;]+);`).exec(source) || [])[1];
const HOSTS = JSON.parse(setting('HOSTS').replace(/'/g, '"'));
const HOST = HOSTS[0] || 'live.example'; // sites not live yet have no host

const CONSENT_KEY = (setting('CONSENT_KEY') || "''").slice(1, -1);

function run({ dsn = FAKE_DSN, url = `https://${HOST}/page?token=secret#x`, release = null, consent = 'granted' } = {}) {
  const code = source.replace(/var DSN = '[^']*';/, `var DSN = '${dsn}';`).replace(/var HOSTS = [^;]+;/, `var HOSTS = ['${HOST}'];`);
  const listeners = {};
  const sent = [];
  const script = { getAttribute: (k) => (k === 'data-release' ? release : null) };
  const ctx = {
    document: { currentScript: script },
    localStorage: { getItem: (k) => (k === CONSENT_KEY && consent != null ? consent : null) }, location: new URL(url), navigator: { userAgent: 'TestBrowser/1' },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    fetch: (to, opts) => { sent.push({ to, opts }); return Promise.resolve(); },
    URL, Error, Date, Math, JSON, String,
  };
  vm.runInNewContext(code, ctx);
  const fire = (type, e) => listeners[type] && listeners[type](e);
  return { sent, fire, listening: Object.keys(listeners) };
}

const stack = `TypeError: x is undefined\n    at go (https://${HOST}/assets/app.js?v=3:10:5)\n    at https://${HOST}/assets/app.js?v=3:2:1`;
const boom = () => Object.assign(new TypeError('x is undefined'), { stack });

test('settings are filled in', (t) => {
  assert.match(setting('SITE'), /^'[a-z0-9-]+'$/, 'SITE names the site');
  if (!HOSTS.length) return t.skip('not live yet: add the live host names to HOSTS');
  if (setting('DSN') === "''") return t.skip('DSN not set yet: create the Sentry project and paste its DSN');
  assert.match(setting('DSN'), new RegExp(`^'https://[0-9a-f]+@${INGEST.replace(/\./g, '\\.')}/\\d+'$`));
});

test('one clean report per error, nothing personal', () => {
  const { sent, fire } = run({ release: 'abc1234' });
  fire('error', { error: boom(), filename: `https://${HOST}/assets/app.js?v=3` });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, `https://${INGEST}/api/42/envelope/?sentry_key=0123abcd&sentry_version=7`);
  assert.equal(sent[0].opts.credentials, 'omit');
  const [, , json] = sent[0].opts.body.split('\n');
  const event = JSON.parse(json);
  assert.equal(event.request.url, `https://${HOST}/page`);
  assert.equal(event.release, 'abc1234');
  assert.equal(event.environment, 'production');
  assert.deepEqual(event.user, { ip_address: null });
  assert.equal(event.exception.values[0].value, 'x is undefined');
  assert.equal(event.exception.values[0].stacktrace.frames.at(-1).function, 'go');
  assert.doesNotMatch(sent[0].opts.body, /token|secret|\?v=|#x|cookie/i);
});

test('at most 5 reports per page', () => {
  const { sent, fire } = run();
  for (let i = 0; i < 8; i++) fire('unhandledrejection', { reason: boom() });
  assert.equal(sent.length, 5);
});

test('browser extensions and other sites\' scripts are ignored', () => {
  const { sent, fire } = run();
  fire('error', { error: Object.assign(new Error('ext'), { stack: 'Error: ext\n    at chrome-extension://abc/x.js:1:1' }) });
  fire('error', { message: 'Script error.', error: null });
  assert.equal(sent.length, 0);
});

test('waits for Accept on the consent banner', { skip: !CONSENT_KEY && 'no consent banner on this site' }, () => {
  for (const consent of [null, 'denied']) {
    const { sent, fire } = run({ consent });
    fire('error', { error: boom() });
    assert.equal(sent.length, 0, `nothing sent when consent is ${consent}`);
  }
  const { sent, fire } = run({ consent: 'granted' });
  fire('error', { error: boom() });
  assert.equal(sent.length, 1);
});

test('off on localhost, over http, and with no DSN', () => {
  for (const opts of [{ url: 'https://localhost/' }, { url: `http://${HOST}/` }, { dsn: '' }]) {
    const { listening } = run(opts);
    assert.deepEqual(listening, [], JSON.stringify(opts));
  }
});

test('Content-Security-Policy lets reports through', () => {
  for (const f of CONFIG.csp) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    const policies = [...text.matchAll(/connect-src[^;"]*/g)].map((m) => m[0]);
    for (const p of policies) assert.ok(p.includes(`https://${INGEST}`), `${f}: ${p.slice(0, 80)}…`);
  }
});

test('privacy page names Sentry and what it gets', () => {
  for (const f of CONFIG.privacy) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    assert.match(text, /Sentry/, f);
    assert.match(text, /Error reports/, f);
  }
});

test('every page loads the reporter first', { skip: !CONFIG.pages }, () => {
  const walk = (d) => readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    if (/node_modules|test-results|snapshots|^\./.test(n)) return [];
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') ? [p] : [];
  });
  const missing = walk(join(ROOT, CONFIG.pages)).filter((p) => {
    const html = readFileSync(p, 'utf8');
    if (!/<head/i.test(html)) return false; // verification files and fragments
    const mine = html.search(/<script[^>]*src="[^"]*error-report\.js[^"]*"/);
    const first = html.search(/<script[^>]*\ssrc=/);
    return mine < 0 || mine !== first;
  });
  assert.deepEqual(missing.map((p) => p.slice(ROOT.length + 1)), []);
});
