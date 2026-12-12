import { expect, test } from 'bun:test';
import { draft, endings, evidence, type Finding, key, link, unpack } from '../src/findings';

const finding: Finding = { word: 'sicily', track: 'sicilian', version: 'edition', models: ['a', 'b'] };
const index = {
  words: ['sicily', 'sicilian', 'sickly', 'italy', 'july', 'crane'],
  version: 'edition',
  models: ['a', 'b', 'c'].map((id, i) => ({ id, name: id, layer: 10 + i })),
};
const rows = [
  [2, 1],
  [1, 3],
  [3, 4],
];
test('a finding derives all ranks and prevalence from the selected direction', () => {
  expect(evidence(index, rows, finding)).toEqual({ finding, layers: [10, 11], ranks: [2, 1], shared: 1, seen: 2, first: 1 });
  expect(evidence(index, rows, { ...finding, track: 'sickly' }).ranks).toEqual([1, 0]);
  expect(endings(index.words, rows[0])).toBe(1);
});
test('a model swap is a duplicate but reversing the word pair is a new question', () => {
  expect(key(finding)).toBe(key({ ...finding, models: ['b', 'a'] }));
  expect(key(finding)).not.toBe(key({ ...finding, word: 'sicilian', track: 'sicily' }));
});
test('ignore no extra fields, stale editions, unknown IDs or out-of-list targets', () => {
  for (const field of [
    { ranks: [1, 1] },
    { memo: 'secret' },
    { version: 'old' },
    { word: 'absent' },
    { track: 'crane' },
    { track: 'july' },
    { models: ['a', 'a'] },
    { models: ['a', 'x'] },
    { models: ['a'] },
    { models: 'ab' },
    { track: 'sicily' },
  ]) {
    expect(() => evidence(index, rows, { ...finding, ...field })).toThrow();
  }
});
test('a public draft carries only a replay link and a reviewable record', () => {
  const url = new URL(draft(finding));
  const body = url.searchParams.get('body') ?? '';
  expect(body).toContain(new URL(link(finding), 'https://adaptiveweights.com').href);
  expect(JSON.parse(body.split('\n').at(-1) ?? '')).toEqual(finding);
  expect(() => draft({ ...finding, ...{ memo: 'secret' } })).toThrow();
});
test('word-major offsets preserve each ordered ten across models', () => {
  const block = Uint16Array.from({ length: 60 }, (_, i) => i);
  expect(unpack(block, 1, 3)).toEqual([
    [30, 31, 32, 33, 34, 35, 36, 37, 38, 39],
    [40, 41, 42, 43, 44, 45, 46, 47, 48, 49],
    [50, 51, 52, 53, 54, 55, 56, 57, 58, 59],
  ]);
});
