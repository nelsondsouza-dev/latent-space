// Executes in Chromium. Check effective values after media queries and token resolution.
export function inspectUI() {
  const issues = [];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) > innerWidth + 1) issues.push('horizontal overflow');
  const viewport = document.querySelector('meta[name=viewport]')?.content ?? '';
  const maxScale = viewport.match(/maximum-scale\s*=\s*([\d.]+)/i);
  if (/user-scalable\s*=\s*(no|0)/i.test(viewport) || (maxScale && Number(maxScale[1]) < 2)) issues.push('zoom disabled');

  const visible = (el) => el.getClientRects().length && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const controls = [...document.querySelectorAll('button, a, select, summary, input, textarea')].filter(visible);
  const header = [];
  for (const el of controls) {
    const id = el.id || el.dataset.tab || el.className || el.localName;
    const css = getComputedStyle(el);
    if (matchMedia('(pointer: coarse)').matches && el.matches('input:is([type=text],[type=search]), textarea') && parseFloat(css.fontSize) < 16)
      issues.push(`${id}: small mobile input`);
    // Check direct feedback on frequent actions. Illustrative motion has its own review.
    const durations = css.transitionDuration.split(',').map(Number.parseFloat);
    const easings = css.transitionTimingFunction.split(/, (?![^()]*\))/);
    for (const [i, prop] of css.transitionProperty.split(', ').entries()) {
      const seconds = durations[i % durations.length];
      if (!seconds || prop === 'none') continue;
      if (prop === 'all') issues.push(`${id}: transition all`);
      if (seconds > 0.3) issues.push(`${id}: slow feedback on ${prop}`);
      if (easings[i % easings.length] === 'ease-in') issues.push(`${id}: ease-in delays feedback`);
      if (/^(width|height|top|left|right|bottom|margin|padding|gap)(-|$)/.test(prop)) issues.push(`${id}: animates layout via ${prop}`);
      if (reduced && ['transform', 'translate', 'scale', 'rotate'].includes(prop)) issues.push(`${id}: motion with reduced motion`);
    }
    if (!el.closest('.site-bar')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 44 || r.height < 44) issues.push(`${id}: small target`);
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) issues.push(`${id}: clipped`);
    if (!el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) issues.push(`${id}: obstructed`);
    for (const [other, s] of header) {
      if (Math.min(r.right, s.right) > Math.max(r.left, s.left) + 0.5 && Math.min(r.bottom, s.bottom) > Math.max(r.top, s.top) + 0.5)
        issues.push(`${id}: overlaps ${other}`);
    }
    header.push([id, r]);
  }
  const tabs = [...document.querySelectorAll('.site-bar nav a')];
  const menu = document.querySelector('#site-menu');
  const menuVisible = menu && visible(menu);
  const expectVisible = !menuVisible || menu.getAttribute('aria-expanded') === 'true';
  const current = tabs.filter((el) => el.matches('[aria-current=page]'));
  if (
    tabs.map((el) => el.textContent.trim()).join() !== 'Map,Journey,Compare,Learnings,Research' ||
    tabs.some((tab) => Boolean(visible(tab)) !== expectVisible) ||
    current.length !== 1 ||
    current[0].textContent.trim() !== document.body.dataset.page
  )
    issues.push('incorrect navigation');
  return { issues, layout: header.map(([id, r]) => [id, r.x, r.y, r.width, r.height]) };
}
