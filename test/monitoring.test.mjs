// Check 11 (monitoring): the keywords UptimeRobot looks for, as listed in docs/MONITORING.md, must really be
// in what each monitored address answers, or the monitors would report the site down (or never notice it is).
// Run: node --test (part of the normal test run).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const doc = fs.readFileSync(path.join(ROOT, 'docs/MONITORING.md'), 'utf8')

// Lines like: - `https://…/api/me` — … (keyword monitor: `needsSetup`; …)
const monitors = [...doc.matchAll(/`(https:\/\/[^`]+)`[^\n]*?keyword monitor: ["`]([^"`]+)["`]/g)]
  .map(([, url, keyword]) => ({ path: new URL(url).pathname, keyword }))

test('MONITORING.md lists the site and the API, each with a keyword', () => {
  assert.deepEqual(monitors.map((m) => m.path).sort(), ['/', '/api/me'])
})

test('the home page HTML (before any script runs) holds the site keyword', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8')
  for (const m of monitors.filter((x) => x.path === '/')) assert.ok(html.includes(m.keyword), `"${m.keyword}" not in index.html`)
})

test('/api/me answers signed out with the API keyword, before and after setup', async () => {
  const { PGlite } = require('@electric-sql/pglite')
  const { createHandler } = require('../lib/api')
  const pg = await PGlite.create() // in memory: nothing is written to disk
  const handle = createHandler({
    query: async (text, params) => (await pg.query(text, params)).rows,
    tx: (fn) => pg.transaction((t) => fn(async (text, params) => (await t.query(text, params)).rows)),
  })
  const call = async (method, url, body) => {
    const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v }, end(s) { this.body = s } }
    await handle({ method, headers: { cookie: '', 'x-forwarded-for': '10.9.9.9' }, body, socket: {} }, res, url)
    return res
  }
  const me = () => call('GET', '/api/me')
  const [api] = monitors.filter((x) => x.path === '/api/me')
  const before = await me()
  assert.equal(before.statusCode, 200)
  assert.ok(before.body.includes(api.keyword), 'keyword missing on a new database')
  assert.equal((await call('POST', '/api/setup', { username: 'coach', password: 'longpassword' })).statusCode, 200)
  const after = await me()
  assert.equal(after.statusCode, 200)
  assert.ok(after.body.includes(api.keyword), 'keyword missing once the main account exists')
})
