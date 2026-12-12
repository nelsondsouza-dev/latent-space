import { describe, expect, test } from 'bun:test';
import type { Model, Models, Words } from '../src/data';
import { checkModels, checkNeighbours, checkPositions, checkWords, NN } from '../src/validate';

const words = (over: Partial<Words> = {}): Words => ({
  words: ['a', 'b', 'c'],
  category: [0, 1, 1],
  categories: ['noun.x', 'verb.y'],
  senses: [[], [0], []],
  ...over,
});

const model = (id: string): Model => ({
  id,
  name: id,
  lab: 'lab',
  family: 'f',
  kind: 'base',
  params: 1e9,
  layer: 1,
  pos: [0, 0],
  file: `${id}.bin`,
  nn: `${id}.nn.bin`,
});
const models = (over: Partial<Models> = {}): Models => ({
  models: [model('a'), model('b')],
  similarity: [
    [1, 0.5],
    [0.5, 1],
  ],
  shared_neighbours: [
    [1, 0.4],
    [0.4, 1],
  ],
  ...over,
});

describe('checkWords', () => {
  test('accepts consistent arrays', () => {
    expect(() => checkWords(words())).not.toThrow();
  });

  test('rejects arrays of different lengths, naming the file', () => {
    expect(() => checkWords(words({ category: [0, 1] }), 'words.json')).toThrow(/words\.json.*category/);
    expect(() => checkWords(words({ senses: [[]] }), 'words.json')).toThrow(/words\.json.*senses/);
  });

  test('rejects a category index outside the categories', () => {
    expect(() => checkWords(words({ category: [0, 2, 1] }))).toThrow(/word 1/);
    expect(() => checkWords(words({ category: [0, -1, 1] }))).toThrow(/word 1/);
    expect(() => checkWords(words({ category: [0, Number.NaN, 1] }))).toThrow(/word 1/);
  });
});

describe('checkModels', () => {
  test('accepts square matrices', () => {
    expect(() => checkModels(models())).not.toThrow();
  });

  test('rejects a matrix that is not M by M, naming the file and the matrix', () => {
    expect(() => checkModels(models({ similarity: [[1, 0.5]] }), 'models.json')).toThrow(/models\.json.*similarity/);
    expect(() => checkModels(models({ shared_neighbours: [[1], [1, 2]] }), 'models.json')).toThrow(/models\.json.*shared_neighbours/);
  });

  test('rejects a missing shared_neighbours', () => {
    const { shared_neighbours: _, ...rest } = models();
    expect(() => checkModels(rest as Models)).toThrow(/shared_neighbours/);
  });

  test('rejects an empty model list', () => {
    expect(() => checkModels(models({ models: [], similarity: [], shared_neighbours: [] }))).toThrow(/no models/);
  });
});

describe('checkPositions', () => {
  test('accepts words * 3 Int16 and returns them', () => {
    const buf = new Int16Array([1, -2, 3, 4, 5, 6]).buffer;
    expect([...checkPositions(buf, 2, 'm.bin')]).toEqual([1, -2, 3, 4, 5, 6]);
  });

  test('rejects a buffer of the wrong length, naming the file', () => {
    expect(() => checkPositions(new ArrayBuffer(10), 2, 'm.bin')).toThrow(/m\.bin/);
    expect(() => checkPositions(new ArrayBuffer(14), 2, 'm.bin')).toThrow(/m\.bin/);
  });

  test('rejects an odd byte count instead of letting the typed array throw', () => {
    expect(() => checkPositions(new ArrayBuffer(13), 2, 'm.bin')).toThrow(/m\.bin: 13 bytes/);
  });

  test('rejects an empty or HTML body', () => {
    expect(() => checkPositions(new ArrayBuffer(0), 2, 'm.bin')).toThrow(/m\.bin/);
    expect(() => checkPositions(new TextEncoder().encode('<!doctype html>').buffer as ArrayBuffer, 2, 'm.bin')).toThrow(/m\.bin/);
  });
});

describe('checkNeighbours', () => {
  const rows = (n: number, fill: (i: number) => number) => Uint16Array.from({ length: n * NN }, (_, i) => fill(i)).buffer;

  test('depth rows span all layers but word indices are local to one layer', () => {
    const valid = rows(8, (i) => i % 4);
    expect(checkNeighbours(valid, 4, 'depth', 2)).toHaveLength(80);
    expect(() => checkNeighbours(valid, 4, 'depth', 3)).toThrow(/bytes/);
    new Uint16Array(valid)[79] = 4;
    expect(() => checkNeighbours(valid, 4, 'depth', 2)).toThrow(/entry 79/);
  });

  test('accepts words * 10 Uint16 with every index below the word count', () => {
    expect(
      checkNeighbours(
        rows(4, (i) => i % 4),
        4,
        'm.nn.bin',
      ),
    ).toHaveLength(40);
  });

  test('rejects a buffer of the wrong length, naming the file', () => {
    expect(() =>
      checkNeighbours(
        rows(3, () => 0),
        4,
        'm.nn.bin',
      ),
    ).toThrow(/m\.nn\.bin/);
  });

  test('rejects an index equal to or above the word count', () => {
    expect(() =>
      checkNeighbours(
        rows(4, (i) => (i === 17 ? 4 : 0)),
        4,
        'm.nn.bin',
      ),
    ).toThrow(/m\.nn\.bin: entry 17/);
    expect(() =>
      checkNeighbours(
        rows(4, (i) => (i === 39 ? 65535 : 0)),
        4,
        'm.nn.bin',
      ),
    ).toThrow(/entry 39/);
  });
});
