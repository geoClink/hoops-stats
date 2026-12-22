// Standard 25: every shipped package's licence is on the allow-list (scripts/check-licences.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('shipped package licences are on the allow-list', () => {
  const script = fileURLToPath(new URL('../scripts/check-licences.mjs', import.meta.url));
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
