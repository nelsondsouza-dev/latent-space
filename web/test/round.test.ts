import { expect, test } from 'bun:test';
import { challenges, query } from '../src/journey';
import data from '../src/ladder.json';
import { readLadder, roundFor } from '../src/round';

const tiers = readLadder(data);
const start = Date.UTC(2026, 11, 12);
const day = (i: number) => new Date(start + i * 86400000);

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

test('older links retain their model order with and without the daily list', () => {
  for (const game of challenges) {
    const direct = roundFor(query(game), day(0), tiers);
    const offline = roundFor(query(game), day(0), []);
    expect(direct?.game).toBe(game);
    expect(direct?.variants).toEqual(offline?.variants);
    expect(direct?.next).toBe(tiers[0][0]);
  }
  expect(roundFor('', day(0), [])?.daily).toBe(false);
  expect(roundFor(query(tiers[0][0]), day(0), [])).toBeUndefined();
  expect(roundFor('?m=unknown', day(0), tiers)).toBeUndefined();
  expect(() => readLadder({ ...data, version: 2 })).toThrow();
});

test('a ladder without a hidden-word list is refused', () => {
  expect(() => readLadder({ ...data, hidden: undefined as never })).toThrow();
});
