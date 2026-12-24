// The shape of the crossing: where the stones and the words on offer sit, and the arcs and arrows between them.
import { $, all, clamp, svg } from './core';

export interface Berth {
  row: number;
  x: number;
  y: number;
  /** The widest the word may be. */
  max: number;
  /** On a phone: which side of the stem it hangs, -1 or 1. */
  side: number;
}

export interface Layout {
  w: number;
  h: number;
  sky: number;
  y: number;
  berths: Berth[];
  small: boolean;
  slot: number;
  at: (stone: number) => number;
}

/** A word the visitor can hop to. */
export interface Option {
  button: HTMLButtonElement;
  word: number;
  berth: Berth;
}

// where everything sits: the crossing along the waterline, then the words you can hop to, in two staggered rows
export function layout(stones: number, offers: number): Layout {
  const course = $('#course');
  const w = course.clientWidth;
  const h = course.clientHeight;
  const small = w < 760;
  const sky = small ? Math.round(clamp(h * 0.3, 196, 226)) : Math.round(h * (h < 690 ? 0.37 : 0.415));
  const y = sky + (small ? 24 : 42);
  const pad = small ? 46 : Math.max(w * 0.13, 130);
  const floor = h - $('.helm').offsetHeight;
  const berths: Berth[] = [];
  if (small) {
    const top = y + 92;
    const gap = Math.min(58, (floor - 26 - top) / 4);
    for (let i = 0; i < offers; i++) berths.push({ side: i % 2 ? 1 : -1, row: i >> 1, x: 0, y: top + gap * (i >> 1), max: w * 0.5 - 60 });
  } else {
    const margin = Math.max(28, w * 0.036, (w - 1560) / 2);
    const column = (w - margin * 2) / Math.max(offers, 1);
    const one = y + (floor - y) * 0.56;
    const two = y + (floor - y) * 0.86;
    const first = Math.ceil(offers / 2);
    for (let i = 0; i < offers; i++) {
      const row = i < first ? 0 : 1;
      const q = i - row * first;
      berths.push({ side: 0, row, x: margin + column * (q * 2 + (row ? 1.5 : 0.5)), y: row ? two : one, max: column * 1.72 });
    }
  }
  const slot = (w - pad * 2) / Math.max(stones - 1, 1);
  return { w, h, sky, y, berths, small, slot, at: (i) => pad + slot * i };
}

const path = (kind: string, d: string, attributes: Record<string, number> = {}) => svg('path', { class: kind, d, ...attributes });

/** The hops are arcs from stone to stone: solid once made, faint while still to make. Below, an arrow falls to each word on offer. */
export function drawArrows(B: Layout, made: number, stones: number, options: Option[]): void {
  const rays = $<SVGSVGElement>('#rays');
  const out: SVGElement[] = [];
  const y = B.y - (B.small ? 6 : 9);
  const r = B.small ? 7 : 13;
  const lead = $('#j-lead');
  const rise = Math.min(B.slot * 0.5, B.small ? 56 : 128, Math.max(44, y - lead.offsetTop - lead.offsetHeight - 16));
  rays.setAttribute('viewBox', `0 0 ${B.w} ${B.h}`);
  for (let i = 0; i < stones - 1; i++) {
    const a = B.at(i) + r;
    const z = B.at(i + 1) - r;
    const kind = i < made ? 'done' : i === made ? 'next' : 'later';
    out.push(path(`arc ${kind}`, `M${a} ${y}Q${(a + z) / 2} ${y - rise * 2} ${z} ${y}`, { pathLength: 1 }));
  }
  if (options.length) {
    const fan = svg('g', { class: 'fan' });
    const o = { x: B.at(made), y: B.y + (B.small ? 36 : 66) };
    const first = options[0].berth;
    const c = B.w / 2;
    const bend = first.y - 22;
    const stem = (to: number) => `M${o.x} ${o.y}C${o.x} ${bend} ${c} ${o.y - 4} ${c} ${bend + 6}V${to}`;
    if (B.small) fan.append(path('stem', stem(options[options.length - 1].berth.y - 14)));
    for (const { button, berth: s } of options) {
      const ray = svg('g', { class: `ray${button.matches('.good') ? ' good' : ''}` });
      if (B.small) {
        const x = c + s.side * 24;
        const v = s.y + 2;
        ray.append(
          path('stem-lit', stem(v - 12)),
          path('line', `M${c} ${v - 14}Q${c} ${v} ${c + s.side * 13} ${v}H${x}`),
          path('tip', `M${x - s.side * 5} ${v - 4.5}L${x} ${v}L${x - s.side * 5} ${v + 4.5}`),
        );
      } else {
        const one = first.y - 34;
        const ty = s.y - 32;
        const d = one - o.y;
        ray.append(
          path('line', `M${o.x} ${o.y}C${o.x} ${o.y + d * 0.62} ${s.x} ${o.y + d * 0.3} ${s.x} ${one}${s.row ? `V${ty}` : ''}`),
          path('tip', `M${s.x - 5.5} ${ty - 6.5}L${s.x} ${ty}L${s.x + 5.5} ${ty - 6.5}`),
        );
      }
      fan.append(ray);
    }
    out.push(fan);
  }
  rays.replaceChildren(...out);
}

/** Lights the ray to option i and nothing else; -1 puts them all out. */
export function lightRay(i: number): void {
  all('.ray', $('#rays')).forEach((ray, k) => {
    ray.classList.toggle('lit', k === i);
  });
}
