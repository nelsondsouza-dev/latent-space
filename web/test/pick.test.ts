import { describe, expect, test } from 'bun:test';
import { centralPoints, makeCentral, pickNearest } from '../src/pick';

// A 200 x 100 px screen. Identity matrix: a point's x, y are normalised device coordinates and its depth (clip w) is 1,
// so (0, 0) lands at pixel (100, 50) and x = 1 at pixel 200.
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// Depth equals the point's z, and screen x, y are divided by it (a perspective camera at the origin looking down +z).
const PERSPECTIVE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0];
const [W, H] = [200, 100];

describe('pickNearest', () => {
  const pos = new Float32Array([0, 0, 0, 0.5, 0, 0, -0.5, 0.5, 0]); // pixels (100, 50), (150, 50), (50, 25)

  test('returns the point nearest the pointer in screen space', () => {
    expect(pickNearest(pos, IDENTITY, 1, 140, 52, W, H, 30)).toBe(1);
    expect(pickNearest(pos, IDENTITY, 1, 55, 30, W, H, 30)).toBe(2);
    expect(pickNearest(pos, IDENTITY, 1, 98, 50, W, H, 30)).toBe(0);
  });

  test('returns -1 when no point is within the radius', () => {
    expect(pickNearest(pos, IDENTITY, 1, 5, 95, W, H, 30)).toBe(-1);
  });

  test('the radius is exclusive and measured in pixels', () => {
    expect(pickNearest(pos, IDENTITY, 1, 110, 50, W, H, 10)).toBe(-1); // exactly 10 px from point 0, 40 px from point 1
    expect(pickNearest(pos, IDENTITY, 1, 110, 50, W, H, 10.5)).toBe(0);
  });

  test('ignores points behind the camera', () => {
    // Both would draw at pixel 100 + 0.1 * 100 / z; the one at z = -1 is behind the camera and exactly under the pointer.
    const two = new Float32Array([0.1, 0, -1, 0.12, 0, 1]);
    expect(pickNearest(two, PERSPECTIVE, 2, 90, 50, W, H, 30)).toBe(1);
  });

  test('of two points at the same place on screen, prefers the nearer to the camera', () => {
    const two = new Float32Array([0.2, 0, 2, 0.1, 0, 1]); // both at screen x 0.1: pixel 110
    expect(pickNearest(two, PERSPECTIVE, 2, 100, 50, W, H, 30)).toBe(1);
    expect(pickNearest(new Float32Array([0.1, 0, 1, 0.2, 0, 2]), PERSPECTIVE, 2, 100, 50, W, H, 30)).toBe(0);
  });

  test('returns -1 for an empty cloud', () => {
    expect(pickNearest(new Float32Array(0), IDENTITY, 1, 100, 50, W, H, 30)).toBe(-1);
  });
});

describe('centralPoints', () => {
  // Pixels: 0 at (100, 50), 1 at (120, 50), 2 at (100, 70), 3 at (140, 50), 4 at (190, 50), 5 at (101, 50) but at depth 5.
  const pos = new Float32Array([0, 0, 1, 0.2, 0, 1, 0, -0.4, 1, 0.4, 0, 1, 0.9, 0, 1, 0.1, 0, 5]);
  // Depth is z; the screen position divides by it, so point 5 projects to pixel (102, 50).
  const m = PERSPECTIVE;

  test('keeps the k points nearest the centre, nearest first, with their screen positions', () => {
    const out = makeCentral(3);
    centralPoints(pos, m, 100, 50, W, H, 45, 10, out);
    expect(out.n).toBe(3);
    expect([...out.idx]).toEqual([0, 5, 1]); // 0 px, 2 px, 20 px away
    expect(out.x[2]).toBeCloseTo(120);
    expect(out.y[2]).toBeCloseTo(50);
    expect(out.d2[2]).toBeCloseTo(400);
  });

  test('counts every point inside the disc, not only the k kept', () => {
    const out = makeCentral(2);
    expect(centralPoints(pos, m, 100, 50, W, H, 45, 10, out)).toBe(5); // 0, 1, 2, 3 and 5 are within 45 px; 4 is 90 px away
    expect(out.n).toBe(2);
  });

  test('leaves out points deeper than maxDepth and points behind the camera', () => {
    const out = makeCentral(6);
    expect(centralPoints(pos, m, 100, 50, W, H, 45, 4, out)).toBe(4); // point 5 is at depth 5
    expect([...out.idx.subarray(0, out.n)]).not.toContain(5);
    const behind = new Float32Array([0, 0, -1]);
    expect(centralPoints(behind, m, 100, 50, W, H, 45, 10, makeCentral(1))).toBe(0);
  });
});
