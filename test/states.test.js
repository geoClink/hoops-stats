// Interaction-states guard (tally-web docs/TOKENS_PASS_CHECKLIST.md section 7). Static checks on the
// stylesheet and page script; e2e/states.spec.js checks focus rings in a real browser.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
const js = read('main.js');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));

test('hover: every class with a pointer cursor has a :hover rule', () => {
  const missing = new Set();
  for (const r of rules) {
    if (!/cursor:\s*pointer/.test(r.body)) continue;
    for (const sel of r.selector.split(',')) {
      const cls = [...sel.matchAll(/\.([\w-]+)/g)].map((m) => m[1]).at(-1);
      if (cls && !new RegExp(`\\.${cls}(?![\\w-])[^{]*:hover`).test(css)) missing.add(cls);
    }
  }
  assert.deepEqual([...missing], []);
});

test('pressed: buttons shrink by the press token, links dim', () => {
  assert.ok(rules.some((r) => /button:active/.test(r.selector) && /scale\(var\(--press-scale\)\)/.test(r.body)));
  assert.ok(rules.some((r) => /:is\(a, summary, \.link, \.tap-box\):active/.test(r.selector) && /opacity: var\(--/.test(r.body)));
});

test('focus: outline: none only where a box-shadow ring replaces it', () => {
  const OK = ['main:focus, h1:focus']; // the page itself takes focus after navigation, not a control
  const bad = rules.filter((r) => /outline:\s*(none|0)\b/.test(r.body) && !/box-shadow/.test(r.body) && !OK.includes(r.selector));
  assert.deepEqual(bad.map((r) => r.selector), []);
  assert.ok(rules.some((r) => r.selector.includes('[tabindex="0"]:focus-visible')), 'scroll regions show focus');
});

test('disabled looks different and keeps its size', () => {
  const r = rules.find((x) => x.selector.startsWith(':is(button, .button):disabled'));
  assert.ok(r && /opacity: var\(--opacity-disabled\)/.test(r.body) && !/padding|width|height/.test(r.body));
});

test('loading content shows a skeleton, not a spinner or loading text', () => {
  assert.match(js, /\$app\.innerHTML = skeleton\(\)/);
  assert.doesNotMatch(js + css, /spinner|class="loading"|>Loading…?</i);
});

test('empty lists say what, why and offer an action, never a bare "No … yet."', () => {
  assert.doesNotMatch(js, /<p class="muted">(No|Nothing)[^<]*<\/p>/);
});
