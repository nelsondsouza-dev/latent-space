import { describe, expect, test } from 'bun:test';
import { visualCentre } from '../src/centre';

describe('visualCentre', () => {
  test('is the median on each axis', () => {
    const pos = new Float32Array([0, 10, 5, 1, 20, 6, 2, 30, 7]);
    expect(visualCentre(pos)).toEqual([1, 20, 6]);
  });

  test('is not dragged by far outliers, unlike the middle of the bounding box', () => {
    const pos = new Float32Array([0.1, 0, 0, 0.2, 0, 0, 0.3, 0, 0, 0.2, 0, 0, 100, 0, 0]);
    expect(visualCentre(pos)[0]).toBeCloseTo(0.2);
  });

  test('is the origin for no points, and does not reorder its input', () => {
    expect(visualCentre(new Float32Array(0))).toEqual([0, 0, 0]);
    const pos = new Float32Array([3, 0, 0, 1, 0, 0, 2, 0, 0]);
    visualCentre(pos);
    expect([...pos].filter((_, i) => i % 3 === 0)).toEqual([3, 1, 2]);
  });
});
