// Design-token guard (tally-web docs/TOKENS_PASS_CHECKLIST.md, section 4).
// Raw colours, sizes, weights, line heights, opacities, z-indexes and durations live only in
// public/tokens.css. Everywhere else (styles.css, <style> blocks, inline style="" in HTML and JS)
// must use var(--token). Allowed: @media lines (CSS can't read variables there) and comments.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC = path.join(__dirname, '..', 'public');
const RAW = [
  ['hex colour', /(?<![\w&])#[0-9a-fA-F]{3,8}\b/g],
  ['rgb/hsl colour', /\b(?:rgba?|hsla?)\(/g],
  ['length', /(?<![\w.-])-?\d*\.?\d+(?:px|r?em|in|pt|vh|vw)\b/g],
  ['font weight', /font-weight:\s*\d/g],
  ['line height', /line-height:\s*\d/g],
  ['opacity', /(?<![\w-])opacity:\s*\.?\d*\.\d/g],
  ['z-index', /z-index:\s*-?\d/g],
  ['duration', /(?:transition|animation)[\w-]*:[^;{}]*?(?<![\w.-])\d*\.?\d+m?s\b/g],
];

// The CSS a file holds: whole .css files, <style> blocks and style="" attributes in HTML/JS.
function cssOf(file, text) {
  if (file.endsWith('.css')) return text;
  const parts = [];
  for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) parts.push(m[1]);
  for (const m of text.matchAll(/style="([^"]*)"/g)) parts.push(m[1]);
  for (const m of text.matchAll(/\.style\.\w+\s*=\s*([^;\n]+)/g)) parts.push(m[1]);
  for (const m of text.matchAll(/\.style\.cssText\s*=\s*([^;\n]+)/g)) parts.push(m[1]);
  return parts.join('\n');
}

test('no raw design values outside public/tokens.css', () => {
  const hits = [];
  for (const name of fs.readdirSync(PUBLIC)) {
    if (!/\.(css|html|js)$/.test(name) || name === 'tokens.css') continue;
    const css = cssOf(name, fs.readFileSync(path.join(PUBLIC, name), 'utf8'))
      .replace(/\/\*[\s\S]*?\*\//g, '');
    css.split('\n').forEach((line) => {
      if (/@(media|container)/.test(line)) return; // neither can read a token
      for (const [kind, re] of RAW) for (const m of line.matchAll(re)) hits.push(`${name}: ${kind} "${m[0].slice(-40)}" in: ${line.trim().slice(0, 90)}`);
    });
  }
  assert.deepEqual(hits, [], `Use a token from public/tokens.css instead:\n${hits.join('\n')}`);
});

test('every var(--token) used is defined', () => {
  const files = fs.readdirSync(PUBLIC).filter((n) => /\.(css|html|js)$/.test(n))
    .map((n) => [n, fs.readFileSync(path.join(PUBLIC, n), 'utf8')]);
  const defined = new Set(files.flatMap(([, t]) => [...t.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1])));
  const missing = files.flatMap(([n, t]) => [...t.matchAll(/var\((--[\w-]+)(?![\w$-])/g)].map((m) => m[1]).filter((v) => !defined.has(v)).map((v) => `${n}: ${v}`));
  assert.deepEqual([...new Set(missing)], []);
});

test('tokens.css loads before styles.css on every page', () => {
  for (const name of fs.readdirSync(PUBLIC).filter((n) => n.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(PUBLIC, name), 'utf8');
    const t = html.indexOf('/tokens.css'), s = html.indexOf('/styles.css');
    assert.ok(t > -1 && t < s, `${name} must link /tokens.css before /styles.css`);
  }
});
