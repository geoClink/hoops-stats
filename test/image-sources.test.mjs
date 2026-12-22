// Fails when an image file in this repo has no row in docs/IMAGE_SOURCES.md.
// Every image needs a recorded source and licence before it ships (see that file).
// Runs with `node --test <this file>` or plain `node <this file>`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const IMAGE = /\.(png|jpe?g|webp|gif|svg|avif|ico|heic)$/i;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.vercel', 'test-results', 'playwright-report', '.claude', 'coverage']);

let root = dirname(fileURLToPath(import.meta.url));
while (!existsSync(join(root, 'docs', 'IMAGE_SOURCES.md')) && dirname(root) !== root) root = dirname(root);

function listImages() {
  try {
    const out = execFileSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 64 << 20 });
    return out.split('\0').filter((f) => IMAGE.test(f) && existsSync(join(root, f)));
  } catch {
    const found = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        if (SKIP_DIRS.has(name)) continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (IMAGE.test(name)) found.push(relative(root, p).split('\\').join('/'));
      }
    };
    walk(root);
    return found;
  }
}

test('every image has a row in docs/IMAGE_SOURCES.md', () => {
  const doc = readFileSync(join(root, 'docs', 'IMAGE_SOURCES.md'), 'utf8');
  const listed = new Set([...doc.matchAll(/^\| `([^`]+)` \|/gm)].map((m) => m[1].replace(/\\\|/g, '|')));
  const missing = listImages().filter((f) => !listed.has(f));
  assert.deepEqual(missing, [], `Add these images to docs/IMAGE_SOURCES.md with their source and licence:\n${missing.join('\n')}`);
});
