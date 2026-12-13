import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const css = read('../src/design.css');
const themes = [...css.matchAll(/:root(?:\[data-theme="dark"\])?\s*\{([^}]*color-scheme:\s*(light|dark);[^}]*)\}/g)];

function hex(value: string) {
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) throw Error(`Expected sRGB, got ${value}`);
  return Array.from(value.slice(1).matchAll(/../g), ([part]) => Number.parseInt(part, 16));
}
function over(top: number[], base: number[], coverage = 1) {
  const a = (coverage * (top[3] ?? 255)) / 255;
  return base.slice(0, 3).map((v, i) => v * (1 - a) + top[i] * a);
}
function luminance(pixel: number[]) {
  const [r, g, b] = pixel.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: number[], b: number[]) {
  const x = luminance(a) + 0.05,
    y = luminance(b) + 0.05;
  return Math.max(x / y, y / x);
}
test('both palettes are measured and an unrounded near miss fails', () => {
  expect(themes.map((m) => m[2])).toEqual(['light', 'dark']);
  expect(contrast(hex('#000000'), hex('#ffffff'))).toBe(21);
  expect(contrast(hex('#777777'), hex('#ffffff'))).toBeLessThan(4.5);
  expect(contrast(hex('#767676'), hex('#ffffff'))).toBeGreaterThanOrEqual(4.5);
});
test('the shared first-paint script is authorized by its exact hash', () => {
  const hash = createHash('sha256').update(read('../theme-init.js').trim()).digest('base64');
  expect(read('../public/_headers')).toContain(`'sha256-${hash}'`);
});
test('the page-load beacon Cloudflare injects is the only third-party script allowed', () => {
  const scripts =
    read('../public/_headers')
      .match(/script-src ([^;]+);/)?.[1]
      .split(' ') ?? [];
  // The injected URL is /beacon.min.js/v<hash>, so the source needs its trailing slash to match.
  expect(scripts.filter((s) => s.startsWith('http'))).toEqual(['https://static.cloudflareinsights.com/beacon.min.js/']);
});
for (const [, block, theme] of themes) {
  const tokens = new Map([...block.matchAll(/--([\w-]+):\s*(#[\da-f]+);/gi)].map((m) => [m[1], hex(m[2])]));
  const t = (name: string) => {
    const v = tokens.get(name);
    if (!v) throw Error(`Missing ${name}`);
    return v;
  };
  const surfaces = new Map(['bg', 'panel', 'card', 'paper', 'tint', 'warm'].map((k) => [k, t(k)]));
  // All independent combinations of the two radial ramps, plus glass over black, white and app surfaces.
  for (let x = 0; x <= 16; x++) for (let y = 0; y <= 16; y++) surfaces.set(`sky ${x} halo ${y}`, over(t('halo'), over(t('sky'), t('bg'), x / 16), y / 16));
  for (const base of ['#000000', '#ffffff']) surfaces.set(`glass over ${base}`, over(t('glass'), hex(base)));
  for (const [name, base] of [...surfaces]) surfaces.set(`glass over ${name}`, over(t('glass'), base));
  const assert = (label: string, foreground: number[], background: number[], minimum: number) => {
    const ratio = contrast(foreground, background);
    expect(ratio, `${theme} ${label} ${ratio.toFixed(4)}:1`).toBeGreaterThanOrEqual(minimum);
  };
  for (const [group, names, minimum] of [
    ['text and button labels', ['ink', 'sub', 'ice', 'gold', 'hot'], 4.5],
    ['focus, outlines, active states and chart lines', ['edge', 'ice', 'sun', 'sea', 'orchid', 'thread'], 3],
  ] as const) {
    test(`${theme} ${group} on each surface`, () => {
      for (const [surface, bg] of surfaces) for (const role of names) assert(`${role} on ${surface}`, t(role), bg, minimum);
    });
  }
  test(`${theme} filled buttons, text highlights and hub`, () => {
    assert('primary label', t('bg'), t('ink'), 4.5);
    assert('goal label', hex('#242033'), t('prize'), 4.5);
    assert('suffix', hex('#18364b'), hex('#ffda75'), 4.5);
    for (const stop of ['#205175', '#112745', '#091b35']) assert('hub', hex('#eefaff'), hex(stop), 4.5);
    for (const [surface, base] of surfaces) {
      assert(`solid button on ${surface}`, t('ink'), base, 3);
      assert(`goal fill or border on ${surface}`, theme === 'light' ? t('gold') : t('prize'), base, 3);
    }
  });
}
