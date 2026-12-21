// Strict accessibility checks shared by George's sites. No baseline: any problem fails, old ones too.
// What a page must meet, at every size it's tested:
//   1. axe-core, WCAG 2.0–2.2 A and AA rules (contrast, names, labels, landmarks, target size…).
//   2. Touch targets at least 44×44 CSS px (Apple HIG and WCAG 2.5.5). A control smaller than that
//      passes if a label or link around it is big enough. Links inside a sentence are exempt
//      (WCAG 2.5.5 "inline" exception): they can't be 44px tall without breaking the text.
//   3. Visible text at least 12px (Apple HIG's smallest style is 11pt; 12px keeps a margin on the web).
//   4. Nothing wider than the window (no sideways scrolling at phone width).
// Keep this file the same in every repo; change the numbers only here.
import AxeBuilder from '@axe-core/playwright';

export const MIN_TARGET = 44;
export const MIN_FONT = 12;
export const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
];

export async function strictProblems(page, { exclude = [] } = {}) {
  let axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
  for (const sel of ['iframe', ...exclude]) axe = axe.exclude(sel);
  const { violations } = await axe.analyze();
  const problems = violations.flatMap((v) =>
    v.nodes.slice(0, 5).map((n) => `axe ${v.id}: ${v.help} — ${n.target.join(' ')}`));

  problems.push(...await page.evaluate(({ MIN_TARGET, MIN_FONT, exclude }) => {
    const out = [];
    const skip = (el) => exclude.some((s) => el.closest(s));
    const visible = (el) => {
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return false;
      if (el.closest('[hidden], [aria-hidden="true"], [inert], details:not([open]) > :not(summary)')) return false;
      // visually hidden (sr-only) text and controls
      if (r.width <= 1 || r.height <= 1 || /rect\(0|inset\(50%/.test(cs.clip + cs.clipPath)) return false;
      return true;
    };
    const name = (el) => {
      const t = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.getAttribute('alt') || '').trim().replace(/\s+/g, ' ');
      const id = el.id ? `#${el.id}` : '';
      const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/)[0] : '';
      return `${el.tagName.toLowerCase()}${id}${cls} "${t.slice(0, 40)}"`;
    };
    const big = (r) => r.width >= MIN_TARGET - 0.5 && r.height >= MIN_TARGET - 0.5;
    const inlineInText = (el) => {
      if (el.tagName !== 'A' || getComputedStyle(el).display !== 'inline') return false;
      const block = el.parentElement.closest('p, li, td, dd, figcaption, blockquote, label, span, small, div');
      if (!block) return false;
      const own = (el.textContent || '').trim();
      const all = (block.textContent || '').replace(/\s+/g, ' ').trim();
      return all.length > own.length + 3;
    };

    // 2. touch targets
    const seen = new Set();
    const controls = document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], [tabindex]:not([tabindex="-1"])');
    for (const el of controls) {
      if (seen.has(el) || skip(el) || el.disabled) continue;
      seen.add(el);
      const label = el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`));
      if (!visible(el)) {
        // a hidden input whose visible label is the target
        if (label && visible(label) && !big(label.getBoundingClientRect())) out.push(`target ${name(label)} for ${name(el)} is ${Math.round(label.getBoundingClientRect().width)}×${Math.round(label.getBoundingClientRect().height)}px, under ${MIN_TARGET}px`);
        continue;
      }
      if (inlineInText(el)) continue;
      const r = el.getBoundingClientRect();
      if (big(r)) continue;
      const wrap = label || el.parentElement.closest('a[href], button, [role="button"]');
      if (wrap && big(wrap.getBoundingClientRect())) continue;
      out.push(`target ${name(el)} is ${Math.round(r.width)}×${Math.round(r.height)}px, under ${MIN_TARGET}px`);
    }

    // 3. text size
    const fonts = new Map();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      const el = n.parentElement;
      if (!el || skip(el) || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName) || el.closest('svg') || !visible(el)) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < MIN_FONT - 0.01) {
        const key = `${name(el)} ${size}px`;
        if (!fonts.has(key)) fonts.set(key, `text ${name(el)} is ${Math.round(size * 10) / 10}px, under ${MIN_FONT}px`);
      }
    }
    out.push(...fonts.values());

    // 4. sideways scroll
    const over = document.documentElement.scrollWidth - window.innerWidth;
    if (over > 1) out.push(`page is ${over}px wider than the ${window.innerWidth}px window`);
    return out;
  }, { MIN_TARGET, MIN_FONT, exclude }));

  return problems;
}
