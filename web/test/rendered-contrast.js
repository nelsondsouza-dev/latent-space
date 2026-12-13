// Run inside the preview via site.sh. The token test covers both background ramps.
// Measure settled, displayed DOM content in each state, including disabled controls.
(() => {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (value) => {
    if (value.startsWith('oklch(')) {
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
    }
    if (!value.startsWith('rgb')) throw Error(`Unsupported colour ${value}`);
    return value.match(/[\d.]+/g).map(Number);
  };
  const mix = (a, b, opacity = 1) => b.slice(0, 3).map((v, i) => v + (a[i] - v) * (a[3] ?? 1) * opacity);
  const lum = (c) =>
    c
      .slice(0, 3)
      .map((v) => v / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0.05);
  const contrast = (x, y) => Math.max(lum(x) / lum(y), lum(y) / lum(x));
  const issues = new Set();
  const totals = { text: 0, icon: 0, boundary: 0, focus: 0 };
  function check(el, kind, ratio) {
    totals[kind]++;
    if (ratio < (kind === 'text' ? 4.5 : 3)) issues.add(`${kind} ${el.localName}#${el.id}.${el.getAttribute('class') ?? ''} ${ratio.toFixed(3)}`);
  }
  const root = getComputedStyle(document.documentElement);
  const base = rgb(root.backgroundColor);
  function surface(el) {
    if (!el || el === document.documentElement) return base;
    const style = getComputedStyle(el);
    if (el.matches('#hub')) return [32, 81, 117]; // brightest stop, also checked by the palette test
    if (el.matches('.site-bar nav [aria-current]')) return rgb(getComputedStyle(el.querySelector('.lens')).backgroundColor);
    return mix(rgb(style.backgroundColor), surface(el.parentElement));
  }
  for (const el of document.querySelectorAll('body *')) {
    if (!el.getClientRects().length || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const s = getComputedStyle(el);
    const inside = surface(el),
      outside = surface(el.parentElement);
    let opacity = 1;
    for (let p = el; p; p = p.parentElement) opacity *= Number(getComputedStyle(p).opacity);
    const ink = (colour, alpha = 1) => contrast(mix(rgb(colour), inside, alpha * opacity), inside);
    const text = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    if (text || el.matches('input:not([type=range]),select,textarea')) check(el, 'text', ink(s.color));
    if (el.matches('input[placeholder],textarea[placeholder]')) {
      const placeholder = getComputedStyle(el, '::placeholder');
      check(el, 'text', ink(placeholder.color, Number(placeholder.opacity)));
    }
    if (el.matches('button svg, a svg, .lookup svg, .chev, #chart g, .meter .match, .ranks .in, input[type=range], input[type=checkbox]')) {
      if (el.matches('.meter .match, .ranks .in')) check(el, 'icon', contrast(inside, outside));
      else if (el.matches('input[type=range], input[type=checkbox]')) check(el, 'icon', ink(s.accentColor));
      else check(el, 'icon', ink(s.color));
    }
    if (el.matches(':focus-visible') && s.outlineStyle !== 'none') check(el, 'focus', contrast(rgb(s.outlineColor), outside));
    // A filled or outlined control must separate from the surface. A text-only action
    // has no perimeter. Its label or icon must distinguish it from the background.
    const painted = el.matches(
      'button, #watch-intro, .primary, .solid, textarea, select, #search input, .models, .top, .lens, #examples button, .choices [aria-pressed=true], #chart [aria-pressed=true]',
    );
    if (!painted) continue;
    const hasBorder = Number.parseFloat(s.borderTopWidth) > 0 && rgb(s.borderTopColor)[3] !== 0;
    const shadow = s.boxShadow.match(/rgba?\([^)]+\) [^,]+/g)?.find((v) => /0px 0px 0px 1(?:\.5)?px/.test(v));
    if (!hasBorder && !shadow && rgb(s.backgroundColor)[3] === 0) continue;
    const under = el.matches('.lens') ? surface(el.parentElement.parentElement) : outside;
    const edge = hasBorder ? mix(rgb(s.borderTopColor), inside) : inside;
    let best = Math.max(contrast(under, edge), contrast(under, inside));
    if (shadow) best = Math.max(best, contrast(under, mix(rgb(shadow.split(')')[0]), inside)));
    check(el, 'boundary', best);
  }
  if (!totals.text) throw Error('No text measured');
  if (issues.size) throw Error(`${document.body.dataset.page} ${document.documentElement.dataset.theme} ${[...issues].join(', ')}`);
  return totals;
})();
