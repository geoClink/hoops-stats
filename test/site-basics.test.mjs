// Check 5 (site basics), the same file in every site: icons, share images at 1200×630 with a Twitter card,
// a canonical address on the one live host, a real 404 page kept out of search, robots.txt and a sitemap.
// Settings at the top; the rest is shared. Run: node --test (part of the normal test run).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// ---------- settings for this site ----------
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SITE = path.join(ROOT, 'public') // the folder that is served
const HOST = 'https://hoops-stats-hazel.vercel.app' // the one live address, no trailing slash
const SKIP_DIRS = new Set(['node_modules', '.git', 'tests', 'test', 'e2e', 'scripts', 'tools', 'docs', 'fonts', '.claude', 'test-results', 'playwright-report'])
const NOT_PAGES = /^(google[0-9a-f]+\.html|.*-embed\.html)$/ // verification files and embeds aren't pages
// ---------------------------------------------

const walk = (dir, rel = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
  if (SKIP_DIRS.has(d.name)) return []
  const r = path.posix.join(rel, d.name)
  return d.isDirectory() ? walk(path.join(dir, d.name), r) : (d.name.endsWith('.html') && !NOT_PAGES.test(d.name) ? [r] : [])
})
const PAGES = walk(SITE).map((file) => ({ file, html: fs.readFileSync(path.join(SITE, file), 'utf8') }))
const attr = (html, re) => (html.match(re) || [])[1]
const meta = (html, key) => attr(html, new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)`, 'i'))
  || attr(html, new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i'))
const links = (html, rel) => [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((t) => new RegExp(`rel=["'][^"']*\\b${rel}\\b`, 'i').test(t)).map((t) => attr(t, /href=["']([^"']+)/i))
const noindex = (html) => /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html)
const INDEXED = PAGES.filter((p) => !noindex(p.html) && !/(^|\/)404\.html$/.test(p.file))

// A local file for an address on this site, or null for another site.
function localFile(href, from) {
  let p = href
  if (/^https?:/.test(href)) { if (!href.startsWith(HOST)) return null; p = new URL(href).pathname }
  p = p.split(/[?#]/)[0]
  const abs = p.startsWith('/') ? path.join(SITE, p) : path.join(SITE, path.posix.dirname(from), p)
  for (const c of [abs, abs + '.html', path.join(abs, 'index.html')]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
  return abs // missing: the caller reports it
}
// Width and height of a PNG, JPEG or WebP.
function size(file) {
  const b = fs.readFileSync(file)
  if (b.toString('ascii', 1, 4) === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)]
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16)
    if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]
    if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)] }
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i < b.length;) {
      if (b[i] !== 0xff) { i++; continue }
      const m = b[i + 1]
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]
      i += 2 + b.readUInt16BE(i + 2)
    }
  }
  return null
}

test('icons: every page links an icon and an apple-touch-icon that exist (180×180)', () => {
  const problems = []
  for (const { file, html } of PAGES) {
    const icons = links(html, 'icon').filter((h) => h && !/apple-touch/.test(h))
    if (!icons.length) problems.push(`${file}: no <link rel="icon">`)
    for (const h of icons) { const f = localFile(h, file); if (f && !fs.existsSync(f)) problems.push(`${file}: icon ${h} missing`) }
    const touch = links(html, 'apple-touch-icon')[0]
    if (!touch) problems.push(`${file}: no apple-touch-icon`)
    else {
      const f = localFile(touch, file)
      if (f && !fs.existsSync(f)) problems.push(`${file}: apple-touch-icon ${touch} missing`)
      else if (f) { const s = size(f); if (s && (s[0] < 180 || s[0] !== s[1])) problems.push(`${file}: apple-touch-icon is ${s.join('×')}, want 180×180`) }
    }
  }
  assert.deepEqual([...new Set(problems)], [])
})

test('share: every indexed page has a 1200×630 share image, its alt text and a Twitter card', () => {
  const problems = []
  for (const { file, html } of INDEXED) {
    const og = meta(html, 'og:image')
    if (!og) { problems.push(`${file}: no og:image`); continue }
    if (!/^https:\/\//.test(og)) problems.push(`${file}: og:image is not a full https address`)
    const f = localFile(og, file)
    if (f && !fs.existsSync(f)) problems.push(`${file}: og:image ${og} missing`)
    else if (f) { const s = size(f); if (s && (s[0] !== 1200 || s[1] !== 630)) problems.push(`${file}: og:image is ${s.join('×')}, want 1200×630`) }
    if (!meta(html, 'og:image:alt')) problems.push(`${file}: no og:image:alt`)
    if (!/summary_large_image/.test(meta(html, 'twitter:card') || '')) problems.push(`${file}: no twitter:card summary_large_image`)
  }
  assert.deepEqual(problems, [])
})

test('canonical: every indexed page names itself on the one live host', () => {
  const problems = []
  for (const { file, html } of INDEXED) {
    const c = links(html, 'canonical')[0]
    if (!c) problems.push(`${file}: no canonical`)
    else if (!c.startsWith(HOST + '/') && c !== HOST) problems.push(`${file}: canonical ${c} is not on ${HOST}`)
  }
  assert.deepEqual(problems, [])
})

test('404: a real not-found page exists and is kept out of search', () => {
  const f = path.join(SITE, '404.html')
  assert.ok(fs.existsSync(f), 'no 404.html')
  assert.ok(noindex(fs.readFileSync(f, 'utf8')), '404.html has no noindex')
})

test('robots.txt points at the sitemap, and the sitemap lists only this host', () => {
  const robots = fs.readFileSync(path.join(SITE, 'robots.txt'), 'utf8')
  const sm = (robots.match(/^Sitemap:\s*(\S+)/mi) || [])[1]
  assert.ok(sm, 'robots.txt has no Sitemap line')
  assert.ok(sm.startsWith(HOST + '/'), `robots.txt sitemap ${sm} is not on ${HOST}`)
  const xml = fs.readFileSync(localFile(sm, 'robots.txt'), 'utf8')
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  assert.ok(locs.length > 0, 'sitemap is empty')
  assert.deepEqual(locs.filter((l) => !l.startsWith(HOST)), [], 'sitemap addresses on another host')
})
