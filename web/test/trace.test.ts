import { expect, test } from 'bun:test';
import { WordIndex } from '../src/search';
import { traceWords } from '../src/trace';

const words = new WordIndex(['rain', 'falls', 'city', 'lights', 'can', 't']);

test('tracing preserves order and gaps while search keeps its fuzzy match', () => {
  expect(traceWords('Rain, falls! RAI … City lights. Rain', words)).toEqual({
    ids: [0, 1, -1, 2, 3, 0],
    missing: ['RAI'],
    limited: false,
  });
  expect(words.find('rai')).toBe(0);
  expect(traceWords('can’t, café, 123, 城市', words).ids).toEqual([-1, -1, -1, -1]);
  expect(traceWords('?!', words).ids).toEqual([]);
});

test('only ten slots are mapped, counting unknowns and repeats', () => {
  const result = traceWords('city lights over rain rain rain rain rain rain lights falls', words);
  expect(result.ids).toEqual([2, 3, -1, 0, 0, 0, 0, 0, 0, 3]);
  expect(result.limited).toBe(true);
  expect(result.missing).toEqual(['over']);
});
