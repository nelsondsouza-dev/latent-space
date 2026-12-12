import { describe, expect, test } from 'bun:test';
import { choices, distances, hint } from '../src/journey';
import { hideWords, mixedDistances } from '../src/journey-mix';
import { NN } from '../src/validate';

// A graph of n words where every neighbour of word i is next[i].
function graph(next: number[]): Uint16Array {
  const rows = new Uint16Array(next.length * NN);
  for (const [i, to] of next.entries()) rows.fill(to, i * NN, (i + 1) * NN);
  return rows;
}

describe('mixed-model distances', () => {
  // Words 0..5, goal 3. Graph a: 0 -> 1 -> 2 -> 3. Graph b: 0 -> 4 -> 5 -> 3, and 1 -> 5.
  // Alone, each needs three hops from 0. Mixed, 4 and 5 stay on b, and 1 can cross to b.
  const a = graph([1, 2, 3, 3, 4, 5]);
  const b = graph([4, 5, 2, 3, 5, 3]);

  test('one graph gives the single-model distances', () => {
    expect([...mixedDistances([a], 3)]).toEqual([...distances(a, 3)]);
    expect([...mixedDistances([b], 3)]).toEqual([...distances(b, 3)]);
  });

  test('a mixed route can be shorter than every single graph', () => {
    // Graph c: 0 -> 2. Graph d: 2 -> 3. Neither reaches 3 from 0 alone; together it takes two hops.
    const c = graph([2, 1, 2, 3, 4, 5]);
    const d = graph([0, 1, 3, 3, 4, 5]);
    expect(distances(c, 3)[0]).toBe(-1);
    expect(distances(d, 3)[0]).toBe(-1);
    expect(mixedDistances([c, d], 3)[0]).toBe(2);
    // Graph e needs three hops from 0, graph f needs three; switching once needs two.
    const e = graph([1, 2, 3, 3, 4, 5]);
    const f = graph([4, 3, 2, 3, 5, 3]);
    expect(distances(e, 3)[0]).toBe(3);
    expect(distances(f, 3)[0]).toBe(3);
    expect(mixedDistances([e, f], 3)[0]).toBe(2);
  });

  test('ties keep the shared shortest distance', () => {
    const mixed = mixedDistances([a, b], 3);
    expect(distances(a, 3)[0]).toBe(3);
    expect(distances(b, 3)[0]).toBe(3);
    expect([...mixed]).toEqual([3, 2, 1, 0, 2, 1]);
  });

  test('cycles end and never shorten a distance', () => {
    // 0 -> 1 -> 0 in one graph, 1 -> 2 -> 1 in the other, goal 2.
    const loop = graph([1, 0, 2]);
    const exit = graph([0, 2, 1]);
    expect([...mixedDistances([loop, exit], 2)]).toEqual([2, 1, 0]);
  });

  test('a word no graph leads on from stays unreachable', () => {
    // Word 2 points only to itself in both graphs; the goal is 0.
    const first = graph([0, 0, 2]);
    const second = graph([1, 0, 2]);
    expect([...mixedDistances([first, second], 0)]).toEqual([0, 1, -1]);
  });

  test('the order of the graphs does not matter', () => {
    expect([...mixedDistances([a, b], 3)]).toEqual([...mixedDistances([b, a], 3)]);
  });
});

describe('hidden words', () => {
  // Word 0 lists 1 and 2, and 1 and 2 both lead to goal 3. Hiding 1 leaves 2 as the only way through.
  const rows = graph([0, 1, 2, 3]);
  rows.set([1, 2], 0);
  rows.set([3, 3], NN);
  rows.set([3, 3], 2 * NN);

  test('a hidden neighbour becomes a self-link and the input is untouched', () => {
    const shown = hideWords(rows, new Set([1]));
    expect([...choices(shown, 0).slice(0, 2)]).toEqual([0, 2]);
    expect([...choices(rows, 0).slice(0, 2)]).toEqual([1, 2]);
    expect([...hideWords(rows, new Set())]).toEqual([...rows]);
  });

  test('a self-link is never a hint and never shortens a route', () => {
    const shown = hideWords(rows, new Set([1, 2]));
    expect(distances(shown, 3)[0]).toBe(-1);
    expect(hint(shown, distances(shown, 3), 0)).toBeUndefined();
    const one = hideWords(rows, new Set([1]));
    expect(distances(one, 3)[0]).toBe(2);
    expect(hint(one, distances(one, 3), 0)).toBe(2);
  });
});
