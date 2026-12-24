// Everything drawn over the two maps: the crossing's arc, its ends, the nearest words and the lines down to the captions.
import { $, setAttributes, svg } from './core';

export type Point = [number, number];

const f = (n: number) => n.toFixed(1);

export interface Wires {
  draw: (crossing: Crossing) => void;
}

export interface Crossing {
  /** The chosen word on the first and the second map. */
  a: Point;
  b: Point;
  t: number;
  /** Its five nearest words on each map; a far one is drawn at the word itself. */
  nearA: Point[];
  nearB: Point[];
  /** Where the lines to the two captions end. */
  captions: [number, number];
  floor: number;
}

export function createWires(): Wires {
  const nearA = svg('g', { class: 'near-a' });
  const nearB = svg('g', { class: 'near-b' });
  const todo = svg('path', { class: 'todo' });
  const done = svg('path', { class: 'done', pathLength: 100 });
  const dropA = svg('path', { class: 'drop' });
  const dropB = svg('path', { class: 'drop' });
  const ringA = svg('circle', { r: 9, class: 'ring' });
  const ringB = svg('circle', { r: 9, class: 'ring gold' });
  const me = svg('circle', { r: 6.5, class: 'me' });
  for (const group of [nearA, nearB]) for (let i = 0; i < 5; i++) group.append(svg('line'), svg('circle', { r: 3.5 }));
  $('#d-wires').append(dropA, dropB, nearA, nearB, todo, done, ringA, ringB, me);

  const spokes = (group: SVGGElement, from: Point, ends: Point[]) => {
    ends.forEach((end, i) => {
      setAttributes(group.children[i * 2], { x1: f(from[0]), y1: f(from[1]), x2: f(end[0]), y2: f(end[1]) });
      setAttributes(group.children[i * 2 + 1], { cx: f(end[0]), cy: f(end[1]) });
    });
  };

  return {
    draw({ a, b, t, nearA: endsA, nearB: endsB, captions, floor }) {
      const { control, at } = arc(a, b, t);
      const d = `M${f(a[0])} ${f(a[1])}Q${f(control[0])} ${f(control[1])} ${f(b[0])} ${f(b[1])}`;
      setAttributes(todo, { d });
      setAttributes(done, { d });
      done.style.strokeDasharray = `${f(t * 100)} 200`;
      setAttributes(ringA, { cx: f(a[0]), cy: f(a[1]) });
      setAttributes(ringB, { cx: f(b[0]), cy: f(b[1]) });
      setAttributes(me, { cx: f(at[0]), cy: f(at[1]) });
      spokes(nearA, a, endsA);
      spokes(nearB, b, endsB);
      for (const [drop, from, x] of [
        [dropA, a, captions[0]],
        [dropB, b, captions[1]],
      ] as const) {
        const start = `M${f(from[0])} ${f(from[1] + 15)}`;
        setAttributes(drop, { d: Math.abs(from[0] - x) < 30 ? `${start}V${floor}` : `${start}V${floor - 16}H${f(x)}V${floor}` });
      }
      nearB.style.opacity = (0.25 + 0.75 * t).toFixed(3);
    },
  };
}

/** The arc the chosen word crosses on: its control point, and where the word is at t. */
export function arc(a: Point, b: Point, t: number): { control: Point; at: Point } {
  const mx = (a[0] + b[0]) / 2;
  const top = Math.max(-20, Math.min(a[1], b[1]) - Math.abs(b[0] - a[0]) * 0.62);
  const u = 1 - t;
  return { control: [mx, top], at: [u * u * a[0] + 2 * u * t * mx + t * t * b[0], u * u * a[1] + 2 * u * t * top + t * t * b[1]] };
}
