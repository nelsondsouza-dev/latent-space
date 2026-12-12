import { describe, expect, test } from 'bun:test';
import { challenges, choices, daily, distances, friendTarget, hint, invitation, query, resolveGame, restore, shortestPath } from '../src/journey';
import { mixedDistances } from '../src/journey-mix';
import { NN } from '../src/validate';

// 0 -> 1 -> 2 -> 3 -> 0, a shortcut from 1, and a one-way detour to an isolated component.
const rows = new Uint16Array(5 * NN);
for (const [i, next] of [1, 2, 3, 0, 4].entries()) rows.fill(next, i * NN, (i + 1) * NN);
rows[0] = 4;
rows[NN + 1] = 3;
const dist = distances(rows, 3);
const start = new Date('2026-12-12T00:00:00Z');
const game = daily(start);
describe('Semantic Journey', () => {
  test('follows directed edges and ignores dead ends and cycles', () => {
    expect([...dist]).toEqual([2, 1, 1, 0, -1]);
    expect([...distances(rows, 0)]).toEqual([0, 2, 2, 1, -1]);
    expect(choices(rows, 0).length).toBe(NN);
    expect(hint(rows, dist, 0)).toBe(1);
    expect(hint(rows, dist, 1)).toBe(3);
    expect(hint(rows, dist, 3)).toBeUndefined();
    expect(hint(rows, dist, 4)).toBeUndefined();
  });
  test('the UTC rotation visits all puzzles and keeps the day stable', () => {
    expect(daily(new Date('2026-12-12T23:59:59Z'))).toBe(game);
    const seen = new Set(challenges.map((_, i) => query(daily(new Date(start.getTime() + i * 86400000)))));
    expect(seen.size).toBe(challenges.length);
    expect(challenges.every((c) => seen.has(query(c)))).toBe(true);
    expect(daily(new Date(start.getTime() - 86400000))).toBe(challenges.at(-1));
  });
  test('links reopen the same challenge tomorrow and reject partial or unknown pairs', () => {
    for (const challenge of challenges) expect(resolveGame(query(challenge), game)).toBe(challenge);
    expect(resolveGame('?from=moon', game)).toBeUndefined();
    expect(resolveGame('?from=moon&to=ocean&m=bogus', game)).toBeUndefined();
    expect(resolveGame('?utm_source=friend', game)).toBe(game);
  });
  test('rechecks stored progress against the current graph', () => {
    const valid = { path: [0, 1, 3], hints: [0], best: 2 };
    expect(restore(JSON.stringify(valid), rows, dist, 0)).toEqual(valid);
    const empty = restore(null, rows, dist, 0);
    expect(restore('!', rows, dist, 0)).toEqual(empty);
    for (const bad of [{ path: [] }, { path: [1] }, { path: [0, 3] }, { path: [0, 1, 3, 0] }, { best: 1 }, { hints: [4] }]) {
      expect(restore(JSON.stringify({ ...valid, ...bad }), rows, dist, 0)).toEqual(empty);
    }
  });
  test('mixed progress checks the recorded model at every hop and keeps the original score separate', () => {
    const second = new Uint16Array(rows);
    second.fill(4, 0, NN);
    second.fill(3, 4 * NN);
    const graphs = [rows, second];
    const union = mixedDistances(graphs, 3);
    const mix = { active: 1, previous: 0, via: [0, 1] };
    const progress = { path: [0, 4, 3], hints: [], best: 2, mix };
    const read = (value: unknown) => restore(JSON.stringify({ ...progress, mix: value }), graphs, union, 0);
    expect(read(mix)).toEqual(progress);
    for (const invalid of [undefined, { via: [0, 0] }, { via: [1] }, { via: [0, 2] }, { active: -1 }, { previous: 2 }]) {
      expect(read(invalid && { ...mix, ...invalid })).toEqual(restore(null, graphs, union, 0));
    }
    expect(restore(JSON.stringify({ ...progress, path: [0, 1, 3] }), rows, dist, 0)).toEqual(restore(null, rows, dist, 0));
    expect(invitation(game, progress, true, `${query(game)}&mix=1`)).toContain('&mix=1&score=2');
  });
  test('only a finished challenge includes the score, and neither message leaks the route', () => {
    const progress = { path: [101, 102, 103, 104], best: 3, hints: [101] };
    for (const won of [true, false]) {
      const text = invitation(game, progress, won, query(game));
      expect(text.endsWith(query(game) + (won ? '&score=3' : ''))).toBe(true);
      expect(text.includes('3 hops · 1 hint')).toBe(won);
      expect(text.includes('102')).toBe(false);
    }
  });
  test('a revealed route reaches the goal in the exact shortest distance', () => {
    expect(shortestPath(rows, dist, 0)).toEqual([0, 1, 3]);
    expect(shortestPath(rows, dist, 3)).toEqual([3]);
    expect(shortestPath(rows, dist, 4)).toEqual([]);
  });
  test('a friend target cannot set an impossible or malformed score', () => {
    for (const score of ['1', '0', '-4', '3.5', '03', '9999999', 'bogus']) expect(friendTarget(`${query(game)}&score=${score}`, 3)).toBeNull();
    expect(friendTarget('?score=4', 3)).toBeNull();
    expect(friendTarget(`${query(game)}&score=3`, 3)).toBe(3);
    expect(friendTarget(`${query(game)}&score=5`, 3)).toBe(5);
  });
});
