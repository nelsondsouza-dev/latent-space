// The light over the lake: night when you are far away, dusk on the way, dawn when you arrive.
import { $ } from './core';
import { type Water, water } from './water';

const LIGHT: Record<string, string[]> = {
  sky1: ['#060a1a', '#121535', '#2a2d60'],
  sky2: ['#141838', '#3b2a5c', '#80497a'],
  sky3: ['#332a52', '#a14e68', '#ffb469'],
  peak: ['#252c56', '#523c6b', '#b16a7b'],
  snow: ['#4d578a', '#a76f8a', '#ffdcb4'],
  ridge: ['#1a2044', '#372a52', '#6d4566'],
  face: ['#2b3262', '#5a416e', '#c67d73'],
  spur: ['#111732', '#231f40', '#3c3153'],
  wood: ['#0a1025', '#12142f', '#1c1b38'],
  ground: ['#060a18', '#080c1d', '#0d1024'],
};
const SEA = {
  sky: ['#27285a', '#5c3c66', '#c98a72'],
  deep: ['#080d20', '#0c1027', '#181a38'],
  glint: ['#7488cc', '#e6917f', '#ffd590'],
};

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

let lakeWater: Water | null = null;

/** Lights the lake: 0 is night, 1 is dawn. */
export function light(t: number): void {
  const lake = $('#lake');
  const k = t * 2;
  const i = Math.min(1, k | 0);
  const f = k - i;
  const at = (colours: string[]) => {
    const a = rgb(colours[i]);
    const b = rgb(colours[i + 1]);
    return a.map((v, j) => Math.round(v + (b[j] - v) * f));
  };
  for (const [name, colours] of Object.entries(LIGHT)) lake.style.setProperty(`--${name}`, `rgb(${at(colours)})`);
  lake.style.setProperty('--t', t.toFixed(3));
  lakeWater ??= water($<HTMLCanvasElement>('#water'));
  lakeWater.to(at(SEA.sky), at(SEA.deep), at(SEA.glint), t);
}
