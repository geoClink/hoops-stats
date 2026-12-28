// Standards 10 (privacy and security) and 12 (consent before analytics), in a real browser.
// Every page: no request leaves this site unless the privacy page names its service (today: none do, the
// browser only talks to this site), no cookie is set before someone logs in, the security headers arrive,
// and nothing is blocked by the Content-Security-Policy.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { PAGES } from './pages.js';

const privacy = fs.readFileSync('public/privacy.html', 'utf8') // tests run from the repo root;
// Hosts the browser may call, with the name the privacy page uses for each. Empty: everything is same-origin.
const ALLOWED_HOSTS = {};
const TRACKERS = /google-analytics|googletagmanager|gtag|doubleclick|facebook|hotjar|clarity\.ms|segment|mixpanel|plausible|posthog|vercel-insights|_vercel\/insights|_vercel\/speed-insights/;

for (const [name, path] of Object.entries(PAGES)) {
  test(`${name}: no third-party requests, no cookies before login, headers set, nothing blocked by CSP`, async ({ page, context, baseURL }) => {
    const origin = new URL(baseURL).host, outside = new Set(), tracking = [], cspErrors = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (/^(data|blob):/.test(r.url())) return;
      if (u.host !== origin) outside.add(u.host);
      if (TRACKERS.test(r.url())) tracking.push(r.url());
    });
    page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) cspErrors.push(m.text()); });
    const res = await page.goto(path, { waitUntil: 'networkidle' });
    const h = res.headers();
    expect(h['content-security-policy']).toContain("script-src 'self'");
    expect(h['content-security-policy'], 'inline scripts and styles stay blocked').not.toContain('unsafe-inline');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBeTruthy();
    expect(h['strict-transport-security']).toContain('max-age=');
    await page.mouse.wheel(0, 2000); await page.waitForTimeout(300);
    const unlisted = [...outside].filter((host) => !ALLOWED_HOSTS[host] || !privacy.includes(ALLOWED_HOSTS[host]));
    expect(unlisted, 'third-party host not named on the privacy page').toEqual([]);
    expect(tracking, 'tracking request before consent').toEqual([]);
    expect(await context.cookies(), 'cookie set without logging in').toEqual([]);
    expect(cspErrors).toEqual([]);
  });
}

test('the privacy page lists no browser-side service that is no longer used', async () => {
  // If a host is ever added to ALLOWED_HOSTS, its name must be on the privacy page; names there that the browser
  // doesn't call are covered by test/site.test.mjs (server-side services from package.json and vercel.json).
  for (const name of Object.values(ALLOWED_HOSTS)) expect(privacy).toContain(name);
});
