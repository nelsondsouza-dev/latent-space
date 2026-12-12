import { describe, expect, test } from 'bun:test';
import { Spring } from '../src/spring';

describe('Spring', () => {
  test('converges to its goal and reports settled', () => {
    const s = new Spring(0, 1, 8);
    expect(s.settled).toBe(false);
    for (let i = 0; i < 600 && !s.settled; i++) s.step(1 / 60);
    expect(s.settled).toBe(true);
    expect(s.x).toBe(1);
    expect(s.v).toBe(0);
  });

  test('is already settled when it starts on its goal', () => {
    expect(new Spring(3, 3, 8).settled).toBe(true);
  });

  test('never overshoots from rest (critically damped)', () => {
    const s = new Spring(0, 1, 12);
    let peak = 0;
    for (let i = 0; i < 600; i++) {
      s.step(1 / 60);
      peak = Math.max(peak, s.x);
    }
    expect(peak).toBeLessThanOrEqual(1);
  });

  test('the same time gives the same place whatever the frame rate', () => {
    const coarse = new Spring(0, 1, 6);
    const fine = new Spring(0, 1, 6);
    coarse.step(0.5);
    for (let i = 0; i < 50; i++) fine.step(0.01);
    expect(fine.x).toBeCloseTo(coarse.x, 6);
    expect(fine.v).toBeCloseTo(coarse.v, 6);
  });

  test('a larger omega arrives sooner', () => {
    const slow = new Spring(0, 1, 4);
    const quick = new Spring(0, 1, 16);
    slow.step(0.3);
    quick.step(0.3);
    expect(quick.x).toBeGreaterThan(slow.x);
  });

  test('keeps its velocity when the goal moves', () => {
    const s = new Spring(0, 1, 8);
    s.step(0.1);
    const v = s.v;
    expect(v).toBeGreaterThan(0);
    s.goal = 2;
    s.step(0);
    expect(s.v).toBe(v);
    s.step(0.1);
    expect(s.x).toBeGreaterThan(0.1);
  });

  test('a goal behind it turns it around', () => {
    const s = new Spring(1, 0, 10);
    s.step(0.2);
    expect(s.x).toBeLessThan(1);
    expect(s.v).toBeLessThan(0);
  });
});
