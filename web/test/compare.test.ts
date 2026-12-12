import { describe, expect, test } from 'bun:test';
import { topMovers } from '../src/compare';

/** Positions for `n` words, all at the origin, with the given words moved. */
function moved(n: number, shifts: Record<number, [number, number, number]>): [Float32Array, Float32Array] {
  const a = new Float32Array(n * 3);
  const b = new Float32Array(n * 3);
  for (const [w, s] of Object.entries(shifts)) b.set(s, Number(w) * 3);
  return [a, b];
}

describe('topMovers', () => {
  test('lists the words that moved most, largest first, with their 3D distance', () => {
    const [a, b] = moved(6, { 1: [0.3, 0, 0], 3: [0, 0.4, 0.3], 4: [0.1, 0, 0] });
    const top = topMovers(a, b, 2);
    expect(top.map((m) => m.word)).toEqual([3, 1]);
    expect(top[0].dist).toBeCloseTo(0.5);
    expect(top[1].dist).toBeCloseTo(0.3);
  });

  test('leaves out words that did not move, even when fewer than k moved', () => {
    const [a, b] = moved(5, { 2: [0.2, 0, 0] });
    expect(topMovers(a, b, 3)).toEqual([{ word: 2, dist: expect.closeTo(0.2) }]);
    expect(topMovers(a, a, 3)).toEqual([]);
  });

  test('agrees with sorting every word by distance', () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return (seed / 2147483648) * 2 - 1;
    };
    const n = 500;
    const a = Float32Array.from({ length: n * 3 }, rnd);
    const b = Float32Array.from({ length: n * 3 }, rnd);
    const dist = (i: number) => Math.hypot(a[i * 3] - b[i * 3], a[i * 3 + 1] - b[i * 3 + 1], a[i * 3 + 2] - b[i * 3 + 2]);
    const expected = Array.from({ length: n }, (_, i) => dist(i)).sort((x, y) => y - x);
    const top = topMovers(a, b, 7);
    expect(top).toHaveLength(7);
    top.forEach((m, k) => {
      expect(m.dist).toBeCloseTo(expected[k], 5);
      expect(dist(m.word)).toBeCloseTo(m.dist, 5);
    });
  });

  test('returns at most k words, and none for an empty cloud', () => {
    const [a, b] = moved(4, { 0: [1, 0, 0], 1: [2, 0, 0], 2: [3, 0, 0], 3: [4, 0, 0] });
    expect(topMovers(a, b, 2).map((m) => m.word)).toEqual([3, 2]);
    expect(topMovers(new Float32Array(0), new Float32Array(0), 7)).toEqual([]);
  });
});
