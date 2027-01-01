// Contrast of every word against the real pixels behind it. axe skips words over photos, gradients and video; this
// photographs the page with its words hidden and compares each word's colour with what is there.
// Needs 4.5:1, or 3:1 for large text (24px and up, or bold from 18.66px). Returns the words that are too faint.
// Open the page with reducedMotion: 'reduce' so nothing moves between measuring and photographing.
// Words showing on the screen right now, with their place on the screen.
const collect = () => {
  const words = []; const skip = 'script,style,noscript,svg,[aria-hidden=true],[inert],:disabled,option';
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const range = document.createRange();
  // A bar or button pinned to the screen that covers part of a line: the reader scrolls on and sees it at the next stop
  const pinned = [...document.querySelectorAll('body *')].filter((e) => /fixed|sticky/.test(getComputedStyle(e).position) && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .flatMap((bar) => [bar, ...bar.querySelectorAll('img, svg, a, button')].map((part) => [bar, part.getBoundingClientRect(), part !== document.body && getComputedStyle(part).boxShadow !== 'none' && part.offsetHeight < innerHeight / 3 ? 24 : 0])); // a logo can hang out of its bar, and a button's shadow falls around it
  const covered = (el, r) => pinned.some(([bar, b, shade]) => {
    if (shade && !bar.contains(el) && r.right > b.left - shade && r.left < b.right + shade && r.bottom > b.top - shade && r.top < b.bottom + shade) return true;
    const [left, top, right, bottom] = [Math.max(r.left, b.left), Math.max(r.top, b.top), Math.min(r.right, b.right), Math.min(r.bottom, b.bottom)];
    if (right - left < 1 || bottom - top < 1 || bar.contains(el)) return false;
    const over = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    return !!over && bar.contains(over);
  });
  while (walk.nextNode()) {
    const node = walk.currentNode; const el = node.parentElement;
    if (!/[\p{L}\p{N}]/u.test(node.data)) continue;
    range.selectNodeContents(node);
    let boxes = [...range.getClientRects()].filter((r) => r.width > 2 && r.height > 2 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth);
    if (!boxes.length || el.closest(skip) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const style = getComputedStyle(el); let opacity = 1; let clipped = false; const windows = [];
    for (let a = el; a; a = a.parentElement) {
      const s = getComputedStyle(a); opacity *= Number(s.opacity);
      if (a !== document.body && a !== document.documentElement && /hidden|clip|auto|scroll/.test(s.overflowX + s.overflowY)) windows.push(a.getBoundingClientRect());
      if (s.clipPath !== 'none' && a.clientWidth <= 2) clipped = true;
    }
    // Words filled with a gradient have no single colour to compare
    if (clipped || opacity < 0.05 || style.webkitTextFillColor === 'rgba(0, 0, 0, 0)') continue;
    // Words scrolled out of a small scrolling area are not showing
    boxes = boxes.filter((r) => windows.every((b) => r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1))
      .filter((r) => !covered(el, r)).map((r) => [r.left, r.top, r.width, r.height]);
    if (boxes.length) words.push({ text: node.data.trim().replace(/\s+/g, ' ').slice(0, 40), el: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`, color: style.color, opacity, size: parseFloat(style.fontSize), weight: Number(style.fontWeight), boxes });
  }
  return words;
};

const compare = async ({ png, words }) => {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
  const canvas = new OffscreenCanvas(image.width, image.height); const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(image, 0, 0);
  const one = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const light = (c) => [0.2126, 0.7152, 0.0722].reduce((sum, k, i) => { const v = c[i] / 255; return sum + k * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
  const faint = [];
  for (const w of words) {
    one.clearRect(0, 0, 1, 1); one.fillStyle = w.color; one.fillRect(0, 0, 1, 1);
    const ink = one.getImageData(0, 0, 1, 1).data; const alpha = (ink[3] / 255) * w.opacity; const ratios = [];
    for (const [x, y, width, height] of w.boxes) {
      if (y < 0 || x < 0 || y + height > image.height || x + width > image.width) continue; // off the screen, like a skip link before it has focus
      const left = Math.max(0, Math.round(x + 1)); const top = Math.max(0, Math.round(y + height * 0.2));
      const wide = Math.min(image.width - left, Math.round(width - 2)); const tall = Math.min(image.height - top, Math.round(height * 0.6));
      if (wide < 1 || tall < 1) continue;
      const pixels = ctx.getImageData(left, top, wide, tall).data;
      for (let row = 0; row < tall; row += 2) for (let col = 0; col < wide; col += Math.max(1, Math.floor(wide / 60))) {
        const i = (row * wide + col) * 4; const back = [pixels[i], pixels[i + 1], pixels[i + 2]];
        const [dark, bright] = [light(back), light(back.map((b, k) => ink[k] * alpha + b * (1 - alpha)))].sort((a, b) => a - b);
        ratios.push((bright + 0.05) / (dark + 0.05));
      }
    }
    if (ratios.length < 4) continue;
    ratios.sort((a, b) => a - b);
    const ratio = ratios[Math.floor(ratios.length / 20)]; // the faintest 5% of the word, so one stray pixel does not count
    const needs = w.size >= 24 || (w.size >= 18.66 && w.weight >= 700) ? 3 : 4.5;
    if (ratio < needs - 0.02) faint.push(`${w.el} "${w.text}" ${ratio.toFixed(1)} (needs ${needs})`);
  }
  return faint;
};

export const faintWords = async (page) => {
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation-play-state:paused!important}' });
  // Scroll through once so lazy pictures load and sections that appear on scroll are showing
  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 25)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 200)); });
  await page.addStyleTag({ content: '.words-hidden *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;text-decoration-color:transparent!important;caret-color:transparent!important}' });
  const { screen, height } = await page.evaluate(() => ({ screen: innerHeight, height: document.documentElement.scrollHeight }));
  const blank = await page.context().newPage(); const found = []; let checked = 0;
  try {
    // One screen at a time, measured where it stands: whole-page pictures are slow, come out blank past about
    // 16,000px, and miss scenes that move as the page scrolls. The overlap keeps every line whole in one picture.
    for (let y = 0; y === 0 || y < height - screen * 0.3; y += Math.round(screen * 0.7)) {
      await page.evaluate(async (to) => { scrollTo({ top: to, behavior: 'instant' }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, y);
      const words = await page.evaluate(collect);
      await page.evaluate(() => document.documentElement.classList.add('words-hidden'));
      if (words.length) { checked += words.length; found.push(...await blank.evaluate(compare, { png: (await page.screenshot()).toString('base64'), words })); }
      await page.evaluate(() => document.documentElement.classList.remove('words-hidden'));
    }
    if (!checked) throw new Error('found no words to check');
    return [...new Set(found)];
  } finally { await blank.close(); }
};
