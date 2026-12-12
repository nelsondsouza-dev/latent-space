import { describe, expect, test } from 'bun:test';
import { railOrder, stepFrom } from '../src/order';

const m = (family: string, params: number, x: number) => ({ family, params, pos: [x, 0] as [number, number] });

describe('railOrder', () => {
  test('families run left to right by the mean map x of their models', () => {
    const models = [m('b', 1, 0.8), m('a', 1, 0.5), m('c', 1, -0.9), m('a', 2, 0.1)]; // a: 0.3, b: 0.8, c: -0.9
    expect(railOrder(models).map((i) => models[i].family)).toEqual(['c', 'a', 'a', 'b']);
  });

  test('inside a family the smallest model comes first, whatever its map x', () => {
    const models = [m('a', 7e9, -0.5), m('a', 1e9, 0.5), m('a', 3e9, 0)];
    expect(railOrder(models)).toEqual([1, 2, 0]);
  });

  test('a family stays together even when another family sits between its members on the map', () => {
    const models = [m('a', 1, -1), m('b', 1, 0), m('a', 2, 1)]; // a's mean is 0, tied with b's
    expect(railOrder(models).map((i) => models[i].family)).toEqual(['a', 'a', 'b']);
  });

  test('families with the same mean x are ordered by name', () => {
    const models = [m('zed', 1, 0.2), m('alpha', 1, 0.2)];
    expect(railOrder(models)).toEqual([1, 0]);
  });

  test('every model appears exactly once, and the input is not reordered', () => {
    const models = [m('b', 2, 0.1), m('a', 1, 0.5), m('b', 1, 0.3)];
    const copy = structuredClone(models);
    expect([...railOrder(models)].sort()).toEqual([0, 1, 2]);
    expect(models).toEqual(copy);
  });
});

describe('stepFrom', () => {
  const order = [2, 0, 3, 1];
  test('moves one place along the rail in either direction', () => {
    expect(stepFrom(order, 0, 1)).toBe(3);
    expect(stepFrom(order, 0, -1)).toBe(2);
  });

  test('wraps at both ends', () => {
    expect(stepFrom(order, 1, 1)).toBe(2);
    expect(stepFrom(order, 2, -1)).toBe(1);
  });
});
