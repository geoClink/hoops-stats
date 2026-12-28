// Style guide page script (kept out of the HTML so the Content-Security-Policy can block inline script).
    const css = getComputedStyle(document.documentElement);
    const val = t => css.getPropertyValue('--' + t).trim();
    // data-token="property:token ..." on a sample is set here: the policy blocks style="" attributes, not styles set by script.
    const fill = (id, html) => {
      const box = document.getElementById(id);
      box.innerHTML = html;
      box.querySelectorAll('[data-token]').forEach(el => el.dataset.token.split(' ').forEach(pair => {
        const [prop, token] = pair.split(':');
        el.style.setProperty(prop, `var(--${token})`);
      }));
    };

    const COLORS = {
      Base: { ink: 'Main text', muted: 'Labels and secondary text', line: 'Borders', 'line-strong': 'Borders on hover', bg: 'Page', card: 'Cards and fields', 'surface-2': 'Table header and totals', hover: 'Table row on hover' },
      Brand: { brand: 'Top bar, links, selected', 'on-brand': 'Text on a dark fill', 'on-brand-muted': 'Small text on navy', accent: 'Decoration only, not text', 'accent-strong': 'Main button, orange text', 'accent-hover': 'Main button on hover', 'ball-line': 'Lines on the ball' },
      Status: { good: 'Wins, improvement', 'good-soft': 'Made, present', 'good-line': 'Border for made', bad: 'Losses, errors, delete', 'bad-soft': 'Error background', 'bad-line': 'Error border', 'miss-soft': 'Missed shot', 'miss-line': 'Border for missed', warn: 'Warning text', 'warn-soft': 'Warning background', 'warn-line': 'Warning border', 'warn-strong': 'Box to check' },
      Badges: { gold: 'Big-game medal', purple: 'Team medal' },
    };
    fill('colors', Object.entries(COLORS).map(([group, set]) => `<h3>${group}</h3><div class="swatches">${Object.entries(set).map(([t, use]) =>
      `<div class="swatch"><i data-token="background:${t}"></i><div><code>--${t}</code><span>${val(t)}</span>${use}</div></div>`).join('')}</div>`).join(''));

    const lum = hex => {
      const h = hex.slice(1), full = h.length === 3 ? [...h].map(c => c + c).join('') : h;
      const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    };
    const ratio = (a, b) => { const [x, y] = [lum(val(a)), lum(val(b))].sort((m, n) => n - m); return (x + .05) / (y + .05); };
    fill('contrast', [['ink', 'bg'], ['muted', 'bg'], ['muted', 'card'], ['brand', 'bg'], ['on-brand', 'brand'], ['on-brand-muted', 'brand'], ['on-brand', 'accent-strong'], ['accent-strong', 'card'], ['on-brand', 'good'], ['good', 'good-soft'], ['on-brand', 'bad'], ['bad', 'bad-soft'], ['bad', 'bg'], ['muted', 'miss-soft'], ['warn', 'bg'], ['ink', 'warn-soft']]
      .map(([f, b]) => { const r = ratio(f, b); return `<tr><td class="left"><span data-token="color:${f} background:${b}">${f} on ${b}</span></td><td>${(Math.floor(r * 100) / 100).toFixed(2)}</td><td>${r >= 4.5 ? 'Pass' : '<b class="danger">Fail</b>'}</td></tr>`; }).join(''));

    const spec = (t, use, sample) => `<div class="spec"><div><code>--${t}</code><small>${val(t)} · ${use}</small></div>${sample}</div>`;
    fill('types', Object.entries({ 'text-2xl': 'Scoreboard', 'text-xl': 'Page title', 'text-stat': 'Number in a tile', 'text-lg': 'Section title', 'text-md': 'Small heading, phone buttons', 'text-sm': 'Form labels, notes', 'text-xs': 'Table headers, captions' })
      .map(([t, use]) => spec(t, use, `<span data-token="font-size:${t}">Hawks 24, Lakeside 18</span>`)).join(''));
    fill('spaces', ['Label to field, tight gaps', 'Between buttons', 'Between tiles', 'Inside cards', 'Page edge, columns', 'Login card', 'Empty pages']
      .map((use, i) => spec('space-' + (i + 1), use, `<div class="bar" data-token="width:space-${i + 1}"></div>`)).join(''));
    fill('corners', Object.entries({ 'r-sm': 'Fields', 'r-md': 'Buttons', radius: 'Cards', 'r-lg': 'Login card', 'r-pill': 'Filters' })
      .map(([t, use]) => `<div><i data-token="border-radius:${t}"></i><code>--${t}</code><br><span class="muted small">${use}</span></div>`).join(''));

    // Let the toggles toggle, so both states can be seen.
    document.addEventListener('click', e => {
      const b = e.target.closest('[aria-pressed]'); if (!b) return;
      const set = (x, on) => { x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); };
      if (b.matches('.pick')) return set(b, !b.classList.contains('on'));
      b.parentElement.querySelectorAll('[aria-pressed]').forEach(x => set(x, x === b));
    });
