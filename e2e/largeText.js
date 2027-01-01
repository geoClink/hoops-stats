// Words broken in the middle ("PREC / ISION"): the page "fits" but reads badly. Web and email addresses may break, and
// words with a hyphen or slash may wrap there.
export const splitWords = (page) => page.evaluate(() => {
  const out = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode; const el = node.parentElement;
    if (!node.data.trim() || el.closest('script,style,noscript,svg,[hidden],[inert],[aria-hidden="true"],.sr-only,.visually-hidden') || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
    for (const m of node.data.matchAll(/[^\s\-\u2010-\u2015/\u00ad\u200b·]+/g)) {
      if (m[0].length < 3 || /[@.]\w/.test(m[0]) || /[\u0e00-\u0eff\u3000-\u9fff\uac00-\ud7af]/.test(m[0])) continue;
      const range = document.createRange(); range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      if (new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top / 4))).size > 1) out.add(`${el.tagName.toLowerCase()} "${m[0]}"`);
    }
  }
  return [...out].slice(0, 8);
});
// Text that ignores the reader's text size: everything visible must be about twice as big at 200%. Measure sizes before and
// after (wait ~150 ms after changing it). Capped headlines may grow less than double, but body text, labels, links and buttons must.
export const textSizes = (page) => page.evaluate(() => [...document.querySelectorAll('p,li,a,button,label,dt,dd,td,th,input')].filter((e) => e.getClientRects().length && (e.textContent.trim() || e.value)).map((e) => [e.tagName.toLowerCase() + ' "' + e.textContent.trim().slice(0, 24) + '"', parseFloat(getComputedStyle(e).fontSize)]));
// Which of those did not grow. Only reading text: headlines (24px and up) are capped so their longest word fits, and so are web addresses. 1.3 leaves room for lines capped at the screen's width (names in the top bar, web addresses).
export const ignoresTextSize = (before, after) => before.filter(([name, size], i) => size < 24 && !/\w\.(com|app|org)\b/.test(name) && after[i]?.[0] === name && after[i][1] < size * 1.3).map(([name]) => name).slice(0, 6);

// Buttons and links pushed out of a box that hides what doesn't fit: the reader can't see or tap them.
export const hiddenByBox = (page) => page.evaluate(() => [...document.querySelectorAll('button, a[href], summary, input, select')].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().height > 2 && !e.closest('[aria-hidden="true"]')).filter((e) => {
  const r = e.getBoundingClientRect();
  for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
    const flow = getComputedStyle(a).overflowY;
    if (/auto|scroll/.test(flow)) return false;
    const box = a.getBoundingClientRect();
    if (/hidden|clip/.test(flow) && (r.bottom > box.bottom + 2 || r.top < box.top - 2)) return true;
  }
  return false;
}).map((e) => `${e.tagName.toLowerCase()} "${(e.textContent || e.name || '').trim().slice(0, 30)}"`));

// A footer on a phone with doubled text: one left edge, links all on one line or each on its own (never two and one),
// and web or email addresses broken only after the @ or a dot. Words beside an icon, and words in a button, may sit further in.
export const untidyFooter = (page) => page.evaluate(() => {
  const footer = [...document.querySelectorAll('footer')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height > 40).pop();
  if (!footer) return [];
  const out = new Set(); const range = document.createRange(); const lines = []; const shown = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[aria-hidden="true"], .sr-only, .visually-hidden');
  const walk = document.createTreeWalker(footer, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode; const el = node.parentElement; if (!node.data.trim() || !shown(el)) continue;
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) if (r.width > 2) lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, el, text: node.data.trim().replace(/\s+/g, ' ').slice(0, 28) });
    for (const m of node.data.matchAll(/[\w.+-]*(?:@|\.)[\w.-]*\w/g)) for (let i = m.index + 1; i < m.index + m[0].length; i++) {
      range.setStart(node, i - 1); range.setEnd(node, i); const a = range.getBoundingClientRect(); range.setStart(node, i); range.setEnd(node, i + 1); const b = range.getBoundingClientRect();
      if (b.top > a.top + a.height / 2 && !'@.'.includes(node.data[i - 1])) out.add(`address broken mid-word: "${m[0].slice(0, 40)}"`);
    }
  }
  const marks = [...footer.querySelectorAll('img, svg')].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect());
  const words = lines.filter((l) => /[\p{L}\p{N}]/u.test(l.text)); const edge = Math.min(...words.map((l) => l.left));
  for (const l of words) {
    if (l.left <= edge + 4 || l.el.closest('button, [class*="btn"], [class*="button"], [class*="badge"], input, label')) continue;
    const beside = [...lines, ...marks].some((o) => o !== l && o.left < l.left - 2 && o.right <= l.left + 4 && o.top < l.bottom - 2 && o.bottom > l.top + 2);
    const besideTall = marks.some((m) => m.right <= l.left + 4 && m.bottom > l.top - l.bottom + l.top && m.left <= edge + 4 && Math.abs(m.top - l.top) < 120);
    if (!beside && !besideTall) out.add(`not on the left edge: "${l.text}"`);
  }
  for (const box of footer.querySelectorAll('ul, nav, div, p')) {
    const links = [...box.querySelectorAll('a[href], button')].filter((a) => shown(a) && !a.querySelector('img, svg'));
    if (links.length < 3 || [...box.querySelectorAll('ul, nav, div, p')].some((c) => c.querySelectorAll('a[href], button').length >= 3)) continue;
    if (/\p{L}{2}/u.test([...box.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(''))) continue; // a sentence with links in it
    const rows = new Set(links.map((a) => Math.round(a.getClientRects()[0].top / 8))).size;
    if (rows > 1 && rows < links.length) out.add(`uneven link rows: ${links.length} links on ${rows} lines, from "${links[0].textContent.trim().slice(0, 20)}"`);
  }
  return [...out];
});
