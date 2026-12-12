import { describe, expect, test } from 'bun:test';
import { rubberband, unrubberband } from '../src/rubber';

describe('rubberband', () => {
  test('follows a short pull by about half and a long pull by ever less', () => {
    const d = 640;
    expect(rubberband(10, d)).toBeCloseTo(5.4, 0);
    const shares = [10, 100, 400, 1600].map((x) => rubberband(x, d) / x);
    shares.slice(1).forEach((s, i) => {
      expect(s).toBeLessThan(shares[i]);
    });
  });

  test('grows with the pull but never reaches the dimension', () => {
    const d = 300;
    let prev = 0;
    for (const x of [1, 50, 500, 5000, 1e6]) {
      const y = rubberband(x, d);
      expect(y).toBeGreaterThan(prev);
      expect(y).toBeLessThan(d);
      prev = y;
    }
  });

  test('is odd: pulling the other way mirrors it', () => {
    expect(rubberband(-80, 400)).toBe(-rubberband(80, 400));
    expect(rubberband(0, 400)).toBe(0);
  });

  test('unrubberband undoes it', () => {
    for (const x of [-300, -12, 0, 7, 90, 800]) expect(unrubberband(rubberband(x, 500), 500)).toBeCloseTo(x, 6);
  });
});
