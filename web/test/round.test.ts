import { afterEach, expect, test } from 'bun:test';
import { challenges, query } from '../src/journey';
import data from '../src/ladder.json';
import { loadLadder, readLadder, roundFor } from '../src/round';

const tiers = readLadder(data);
const start = Date.UTC(2026, 11, 12);
const day = (i: number) => new Date(start + i * 86400000);

test('Next pair visits each pair at the same difficulty before repeating with a different model', () => {
  for (const pool of [challenges, ...tiers]) {
    const visited = new Set<string>();
    const pairs = new Set<string>();
    let game = pool[0];
    for (let i = 0; i < pool.length; i++) {
      const round = roundFor(query(game), day(0), tiers);
      if (!round) throw Error('Unknown pair');
      expect(pool).toContain(round.another);
      expect(round.another.from).not.toBe(game.from);
      visited.add(query(game));
      if (i < pool.length / 4) pairs.add(`${game.from}:${game.to}`);
      game = round.another;
    }
    expect(pairs.size).toBe(pool.length / 4);
    expect(visited.size).toBe(pool.length);
    expect(game).toBe(pool[0]);
  }
});

test('120 days cover all pairs and models in each tier, one Easy opener per UTC day', () => {
  const visited = new Set<string>();
  for (let i = 0; i < 120; i++) {
    const easy = roundFor('', day(i), tiers);
    if (!easy) throw Error('Missing opener');
    expect(easy.game).toBe(roundFor('', new Date(day(i + 1).getTime() - 1), tiers)?.game);
    expect(easy.opener).toBe(true);
    const medium = roundFor(query(easy.next), day(i), tiers);
    if (!medium) throw Error('Missing Medium');
    const hard = roundFor(query(medium.next), day(i), tiers);
    if (!hard) throw Error('Missing Hard');
    expect([easy.level, medium.level, hard.level]).toEqual(['Easy', 'Medium', 'Hard']);
    expect(roundFor(query(hard.next), day(i), tiers)?.level).toBe('Easy');
    for (const round of [easy, medium, hard]) {
      visited.add(query(round.game));
      expect(round.daily).toBe(true);
      expect(round.variants.length).toBe(4);
      expect(round.other.m).not.toBe(round.game.m);
      const shared = roundFor(`${query(round.game)}&score=8&mix=1`, day(i + 1), tiers);
      expect(shared?.game).toBe(round.game);
      expect(shared?.next).toBe(round.next);
    }
  }
  expect(visited.size).toBe(360);
});

test('older links to built-in pairs keep their model order and lead to the daily opener', () => {
  for (const game of challenges) {
    const direct = roundFor(query(game), day(0), tiers);
    expect(direct?.game).toBe(game);
    expect(direct?.variants).toEqual(challenges.filter((c) => c.from === game.from && c.to === game.to));
    expect(direct?.next).toBe(tiers[0][0]);
  }
  expect(roundFor('?m=unknown', day(0), tiers)).toBeUndefined();
  expect(() => readLadder({ ...data, version: 2 })).toThrow();
});

test('a ladder without a hidden-word list is refused', () => {
  expect(() => readLadder({ ...data, hidden: undefined as never })).toThrow();
});

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
const serve = (make: () => Response | Promise<Response>) => {
  globalThis.fetch = (() => Promise.resolve().then(make)) as typeof fetch;
};

test('the ladder, and so the hidden-word list, is required: a failed load never yields a game', async () => {
  serve(() => Response.json(data));
  expect((await loadLadder()).hidden).toEqual(data.hidden);
  serve(() => {
    throw new TypeError('network');
  });
  await expect(loadLadder()).rejects.toThrow();
  serve(() => new Response('missing', { status: 404 }));
  await expect(loadLadder()).rejects.toThrow();
  serve(() => Response.json({ ...data, hidden: undefined }));
  await expect(loadLadder()).rejects.toThrow();
});
