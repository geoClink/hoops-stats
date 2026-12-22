/* Error reports to Sentry (check 27). Same file on every site; only the settings block differs.
 *
 * What is sent, and only when something on the page breaks: the error message, where in the code it
 * happened, the browser type, and the page address without anything after "?" or "#". No name, email,
 * IP address (also switched off in the Sentry project), cookies, storage or anything the visitor typed.
 * No Sentry code is downloaded: one small report is posted straight to Sentry's ingest address.
 * Runs only on the live site over https, at most 5 reports per page, never for browser extensions.
 * Sites with a consent banner set CONSENT_KEY: then nothing is sent until the visitor has pressed Accept
 * (that key in localStorage says granted); errors before that, or after Decline, are dropped.
 * A <script data-release="..."> attribute overrides RELEASE (the Vite sites put the git commit there).
 */
(function () {
  /* settings */
  var DSN = 'https://f0732cd509bdd91833cd43190010f7cc@o4511623280066560.ingest.us.sentry.io/4512647498432512';
  var RELEASE = 'hoops@2026-12-22';
  var HOSTS = ['hoops-stats-hazel.vercel.app'];
  var SITE = 'hoops-stats';
  var CONSENT_KEY = '';
  /* end settings */

  var MAX_REPORTS = 5;
  var me = document.currentScript;
  if (me && me.getAttribute('data-release') && me.getAttribute('data-release').indexOf('%') < 0) RELEASE = me.getAttribute('data-release');

  var dsn = /^https:\/\/([0-9a-f]+)@([a-z0-9.-]+)\/(\d+)$/.exec(DSN);
  if (!dsn || HOSTS.indexOf(location.hostname) < 0 || location.protocol !== 'https:') return;
  var endpoint = 'https://' + dsn[2] + '/api/' + dsn[3] + '/envelope/?sentry_key=' + dsn[1] + '&sentry_version=7';
  var sent = 0;

  function clean(u) {
    try { var x = new URL(u, location.href); return x.origin + x.pathname; } catch (e) { return ''; }
  }

  function frames(stack) {
    var out = [];
    String(stack || '').split('\n').forEach(function (line) {
      var m = /^\s*at (?:(.*?) \()?(.*?):(\d+):(\d+)\)?\s*$/.exec(line) || /^\s*(.*?)@(.*?):(\d+):(\d+)\s*$/.exec(line);
      if (m && /^https?:/.test(m[2])) out.push({ function: m[1] || '?', filename: clean(m[2]), lineno: +m[3], colno: +m[4], in_app: true });
    });
    return out.reverse(); // Sentry wants the oldest call first
  }

  function id() {
    var h = '';
    for (var i = 0; i < 32; i++) h += Math.floor(Math.random() * 16).toString(16);
    return h;
  }

  function consented() {
    if (!CONSENT_KEY) return true; // no banner on this site
    try { var v = localStorage.getItem(CONSENT_KEY) || ''; } catch (e) { return false; }
    return v === 'granted' || /"analytics"\s*:\s*"granted"/.test(v);
  }

  function report(err, file) {
    if (sent >= MAX_REPORTS || !consented()) return;
    if (!(err instanceof Error)) err = new Error(typeof err === 'string' ? err : 'Non-error rejection');
    var where = (file || '') + '\n' + (err.stack || '');
    if (/(chrome|moz|safari(-web)?)-extension:\/\//.test(where)) return; // a browser extension, not ours
    sent += 1;
    var eventId = id();
    var event = {
      event_id: eventId,
      timestamp: Date.now() / 1000,
      platform: 'javascript',
      level: 'error',
      environment: 'production',
      release: RELEASE || undefined,
      tags: { site: SITE },
      user: { ip_address: null },
      request: { url: clean(location.href), headers: { 'User-Agent': navigator.userAgent } },
      exception: { values: [{ type: err.name || 'Error', value: String(err.message).slice(0, 500), stacktrace: { frames: frames(err.stack) } }] },
    };
    var body = JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() }) + '\n'
      + JSON.stringify({ type: 'event' }) + '\n' + JSON.stringify(event);
    try {
      fetch(endpoint, { method: 'POST', body: body, keepalive: true, credentials: 'omit', headers: { 'Content-Type': 'text/plain;charset=UTF-8' } })
        .catch(function () {});
    } catch (e) { /* reporting must never break the page */ }
  }

  addEventListener('error', function (e) {
    if (!e || (!e.error && /^Script error/.test(e.message || ''))) return; // another site's script: no details to fix
    if (e.error || e.message) report(e.error || new Error(e.message), e.filename);
  });
  addEventListener('unhandledrejection', function (e) { report(e && e.reason); });
})();
