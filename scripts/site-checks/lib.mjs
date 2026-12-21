// Shared helpers for the copy check (standard 4) and the link + SEO check (standard 5) in
// docs/TOKENS_PASS_CHECKLIST.md section 8. No dependencies: plain Node, regex-level HTML reading, which is enough for
// pages we write ourselves. The same file is copied into each of George's site repos; only the per-repo test files
// differ.
import fs from 'node:fs'
import path from 'node:path'

// ---------- reading pages ----------

export function listHtml(root, { skip = [] } = {}) {
  const out = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name)
      const rel = path.relative(root, full).split(path.sep).join('/')
      if (skip.some((s) => (s instanceof RegExp ? s.test(rel) : rel === s || rel.startsWith(s + '/')))) continue
      if (e.isDirectory()) walk(full)
      else if (e.name.endsWith('.html')) out.push(rel)
    }
  }
  walk(root)
  return out.sort()
}

const decode = (s) => s
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&rsquo;|&lsquo;/g, "'")
  .replace(/&ldquo;|&rdquo;/g, '"').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&hellip;/g, '…')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))

// Visible text of a page, plus the text people read outside the body: title, meta description, alt, aria-label,
// title and placeholder attributes. <code>/<pre> are left out (they hold code, where "!" is an operator).
// { quotes: false } also leaves out what other people said, word for word: <blockquote>, <q> and “curly quotes”.
export function pageText(html, { quotes = true } = {}) {
  if (!quotes) html = html.replace(/<(blockquote|q)\b[\s\S]*?<\/\1>/gi, ' ').replace(/“[^”<]*”/g, ' ')
  const attrs = []
  for (const m of html.matchAll(/\s(?:alt|aria-label|title|placeholder)="([^"]*)"/g)) attrs.push(m[1])
  for (const m of html.matchAll(/<meta\s+(?:name|property)="(?:description|og:title|og:description|twitter:title|twitter:description)"\s+content="([^"]*)"/g)) attrs.push(m[1])
  const body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|code|pre|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
  return decode([body, ...attrs].join(' \n ')).replace(/[ \t]+/g, ' ')
}

// ---------- standard 4: copy ----------

export const HYPE = /\b(supercharg\w*|seamless\w*|unlock\w*|revolutioni[sz]\w*|game[- ]chang\w*|magic(?:al|ally)?)\b/gi

// "!" that ends a sentence or phrase. Leaves "!=" and "!important" and code alone.
export const EXCLAMATION = /[^\s!]!(?=[\s"'”’)\]]|$)|¡/g

export function findAll(text, re, { context = 40 } = {}) {
  const hits = []
  for (const m of text.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))) {
    const at = m.index
    hits.push(`"${m[0].trim()}" in …${text.slice(Math.max(0, at - context), at + m[0].length + context).replace(/\s+/g, ' ').trim()}…`)
  }
  return hits
}

// Every key in `base` (a flat or nested object) that `other` is missing or leaves empty.
export function missingKeys(base, other, prefix = '') {
  const out = []
  for (const [k, v] of Object.entries(base)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) out.push(...missingKeys(v, other?.[k] ?? {}, key))
    else if (other?.[k] === undefined || other?.[k] === '') out.push(key)
  }
  return out
}

// ---------- standard 5: SEO ----------

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))?.[1]

export function headInfo(html) {
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0])
  const meta = (key) => {
    const t = metas.find((m) => attr(m, 'name') === key || attr(m, 'property') === key)
    return t ? decode(attr(t, 'content') ?? '').trim() : undefined
  }
  return {
    title: decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim(),
    description: meta('description'),
    ogImage: meta('og:image'),
    twitterImage: meta('twitter:image'),
    robots: meta('robots') ?? '',
    canonical: [...html.matchAll(/<link\b[^>]*rel="canonical"[^>]*>/gi)].map((m) => attr(m[0], 'href'))[0],
    jsonLd: [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]),
  }
}

export const isNoindex = (info) => /noindex/i.test(info.robots)

// Required properties per schema.org type, following Google's structured-data rules for the types we use.
const REQUIRED = {
  Organization: ['name', 'url'],
  WebSite: ['name', 'url'],
  WebPage: ['name'],
  SoftwareApplication: ['name', 'applicationCategory'],
  MobileApplication: ['name', 'operatingSystem'],
  WebApplication: ['name', 'applicationCategory'],
  VideoGame: ['name'],
  FAQPage: ['mainEntity'],
  Question: ['name', 'acceptedAnswer'],
  Answer: ['text'],
  BreadcrumbList: ['itemListElement'],
  ListItem: ['position'],
  Article: ['headline'],
  BlogPosting: ['headline'],
  HowTo: ['name', 'step'],
  HowToStep: ['text'],
  Person: ['name'],
  Offer: ['priceCurrency'],
  VideoObject: ['name', 'description', 'thumbnailUrl', 'uploadDate'],
  ItemList: ['itemListElement'],
  Place: ['name'],
  TouristAttraction: ['name'],
  Product: ['name'],
}

// Problems in one JSON-LD block: bad JSON, no schema.org context, a node without @type, a type missing its required
// properties, or ratings/reviews (a claim we can't back up unless they come from a real, linked source).
export function checkJsonLd(raw) {
  let data
  try { data = JSON.parse(raw) } catch (e) { return [`invalid JSON: ${e.message}`] }
  const problems = []
  const roots = Array.isArray(data) ? data : [data]
  for (const r of roots) {
    if (!/^https?:\/\/schema\.org\/?$/.test(r?.['@context'] ?? '')) problems.push(`@context is ${JSON.stringify(r?.['@context'])}, not schema.org`)
  }
  const visit = (node, where) => {
    if (Array.isArray(node)) return node.forEach((n, i) => visit(n, `${where}[${i}]`))
    if (!node || typeof node !== 'object') return
    if (node['@graph']) return visit(node['@graph'], `${where}.@graph`)
    const types = [].concat(node['@type'] ?? [])
    const isRef = Object.keys(node).every((k) => k === '@id' || k === '@type')
    if (!types.length && !isRef && where !== '$') problems.push(`${where}: node without @type`)
    for (const t of types) {
      for (const p of REQUIRED[t] ?? []) {
        const v = node[p]
        if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) problems.push(`${where} (${t}): missing ${p}`)
      }
    }
    if (types.includes('Offer') && node.price === undefined && !node.priceSpecification) problems.push(`${where} (Offer): missing price or priceSpecification`)
    for (const p of ['aggregateRating', 'review']) if (node[p]) problems.push(`${where}: has ${p} (a rating claim)`)
    for (const [k, v] of Object.entries(node)) if (v && typeof v === 'object' && !k.startsWith('@context')) visit(v, `${where}.${k}`)
  }
  visit(data, '$')
  return problems
}

// ---------- standard 5: links ----------

// href/src values on a page that point inside the site (no scheme, no //host, not mailto/tel/javascript/data).
export function internalRefs(html) {
  const out = []
  const clean = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|code|pre)\b[\s\S]*?<\/\1>/gi, '')
  for (const m of clean.matchAll(/<(a|link|img|source|script|iframe|video|audio)\b[^>]*>/gi)) {
    const tag = m[0]
    const rel = attr(tag, 'rel') ?? ''
    if (/preconnect|dns-prefetch/.test(rel)) continue
    for (const a of ['href', 'src', 'poster']) {
      const v = attr(tag, a)
      if (v !== undefined) out.push(decode(v))
    }
    const srcset = attr(tag, 'srcset')
    if (srcset) for (const part of srcset.split(',')) out.push(decode(part.trim().split(/\s+/)[0]))
  }
  return out.filter((v) => v !== '' && !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(v) && !v.includes('${') && !v.includes('{{'))
}

export function externalRefs(html) {
  const out = new Set()
  // Preconnect and dns-prefetch hints name a host, not a page, so they're left out.
  const clean = html.replace(/<link\b[^>]*rel="(?:preconnect|dns-prefetch)"[^>]*>/gi, '')
  for (const m of clean.matchAll(/\s(?:href|src)="(https?:\/\/[^"]+)"/gi)) out.add(decode(m[1]))
  return [...out]
}

export const ids = (html) => new Set([...html.matchAll(/\s(?:id|name)="([^"]+)"/g)].map((m) => m[1]))
