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

  test('matches sort()[n >> 1] on random arrays and duplicate-heavy clouds', () => {
    let seed = 0x9e3779b9;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    for (const n of [1, 2, 17, 100, 1025]) {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < pos.length; i++) pos[i] = i % 7 === 0 ? 0.25 : (rand() - 0.5) * 4;
      const got = visualCentre(pos);
      for (let k = 0; k < 3; k++) {
        const axis = new Float32Array(n);
        for (let i = 0; i < n; i++) axis[i] = pos[i * 3 + k];
        axis.sort();
        expect(got[k]).toBe(axis[n >> 1]);
      }
    }
  });
});
