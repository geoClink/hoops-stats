#!/usr/bin/env node
// Package licence check (design checklist standard 25).
// Lists the licence of every package that ships (not dev-only) from
// package-lock.json and fails on any licence that is not on the allow-list.
// A failure is a flag for George to decide on, not a legal judgment.
//   node scripts/check-licences.mjs          -> summary, exit 1 on a flag
//   node scripts/check-licences.mjs --list   -> every package and its licence
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.LICENCE_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED = new Set([
  'MIT', 'MIT-0', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD',
  'CC0-1.0', 'Unlicense', 'BlueOak-1.0.0', 'Python-2.0',
]);
// licence-exceptions.json: { "allowed": { "name": "George's decision, date" },
//   "pending": { "name": "flagged on date, waiting for George" } }.
// "allowed" = George decided to ship it. "pending" = already flagged and shown
// on every run, so it doesn't block pushes while he decides. Anything new fails.
const exceptionsFile = join(root, 'licence-exceptions.json');
const X = existsSync(exceptionsFile) ? JSON.parse(readFileSync(exceptionsFile, 'utf8')) : {};
const OK = X.allowed || {};
const PENDING = X.pending || {};

function licenceOf(entry, path) {
  let lic = entry.license;
  if (!lic) {
    const pj = join(root, path, 'package.json');
    if (existsSync(pj)) {
      const p = JSON.parse(readFileSync(pj, 'utf8'));
      lic = p.license || (Array.isArray(p.licenses) ? p.licenses.map((l) => l.type || l).join(' OR ') : p.licenses);
    }
  }
  if (lic && typeof lic === 'object') lic = lic.type;
  return lic ? String(lic).trim() : 'UNKNOWN';
}

// Small SPDX reader: OR needs one allowed side, AND needs both.
function allowed(expr) {
  const e = expr.replace(/^\((.*)\)$/, '$1').trim();
  if (/ OR /i.test(e)) return e.split(/ OR /i).some((p) => allowed(p));
  if (/ AND /i.test(e)) return e.split(/ AND /i).every((p) => allowed(p));
  return ALLOWED.has(e.replace(/[()]/g, '').trim());
}

const lockPath = join(root, 'package-lock.json');
if (!existsSync(lockPath)) {
  console.log('Licence check: no package-lock.json, so no npm packages ship. OK.');
  process.exit(0);
}
const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
const pkgs = lock.packages || {};
const shipped = [];
for (const [path, entry] of Object.entries(pkgs)) {
  if (!path || entry.dev || entry.link) continue; // root, dev-only, workspace links
  const name = entry.name || path.split('node_modules/').pop();
  shipped.push({ name, version: entry.version, licence: licenceOf(entry, path) });
}

const counts = {};
const flagged = [];
for (const p of shipped) {
  counts[p.licence] = (counts[p.licence] || 0) + 1;
  if (!allowed(p.licence) && !OK[p.name] && !PENDING[p.name]) flagged.push(p);
}

if (process.argv.includes('--list')) {
  for (const p of shipped.sort((a, b) => a.name.localeCompare(b.name))) console.log(`${p.name}@${p.version}  ${p.licence}`);
}
console.log(`Licence check: ${shipped.length} shipped packages`);
for (const [l, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(`  ${l}: ${n}`);
for (const p of shipped.filter((q) => OK[q.name])) console.log(`  allowed by George: ${p.name} (${p.licence}): ${OK[p.name]}`);
const waiting = shipped.filter((q) => PENDING[q.name] && !allowed(q.licence));
if (waiting.length) {
  console.log(`\nWaiting for George's decision (${waiting.length}; a flag, not legal advice):`);
  for (const p of waiting) console.log(`  ${p.name}@${p.version}  ${p.licence}  - ${PENDING[p.name]}`);
}
if (flagged.length) {
  console.error('\nNot on the allow-list (needs George\'s decision before shipping; this is a flag, not legal advice):');
  for (const p of flagged) console.error(`  ${p.name}@${p.version}  ${p.licence}`);
  process.exit(1);
}
console.log(waiting.length ? 'No new licence outside the allow-list.' : 'All shipped packages are on the allow-list.');
