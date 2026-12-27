// Standard 24: a public accessibility statement exists, says the right things, and is linked
// wherever the privacy page is linked (the footer on every page).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = 'public/accessibility.html';
const DIRS = ["public"];
const PRIVACY_LINK = /href="\/privacy\.html"/;
const A11Y_LINK = /href="\/accessibility\.html"/;

function htmlFiles(dir) {
  const out = [];
  for (const f of readdirSync(join(root, dir))) {
    const p = join(dir, f);
    if (statSync(join(root, p)).isDirectory()) continue;
    if (/\.(html|js|jsx)$/.test(f) && !/\.test\./.test(f)) out.push(p);
  }
  return out;
}
const text = (s) => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('the accessibility statement exists and says the right things', () => {
  assert.ok(existsSync(join(root, PAGE)), `${PAGE} is missing`);
  const t = text(readFileSync(join(root, PAGE), 'utf8'));
  for (const must of ['Accessibility', 'WCAG 2.2', 'level AA', 'What is tested', 'Known gaps', 'Report a problem', 'within 5 working days']) {
    assert.ok(t.includes(must), `statement should say "${must}"`);
  }
  assert.ok(!/fully (compliant|accessible)|100% accessible|guarantee/i.test(t), 'no claim of full compliance');
});

test('the accessibility and privacy pages say how to reach us, not only through a coach', () => {
  for (const p of [PAGE, 'public/privacy.html']) assert.match(readFileSync(join(root, p), 'utf8'), /href="mailto:[^"@]+@[^"]+"/, p);
});

test('every page that links to the privacy page also links to the accessibility statement', () => {
  const pages = DIRS.flatMap(htmlFiles);
  let checked = 0;
  for (const p of pages) {
    const html = readFileSync(join(root, p), 'utf8');
    if (!PRIVACY_LINK.test(html)) continue;
    checked++;
    assert.ok(A11Y_LINK.test(html), `${p} links to privacy but not to the accessibility statement`);
  }
  assert.ok(checked > 0, 'no page links to privacy: the footer check found nothing');
});
