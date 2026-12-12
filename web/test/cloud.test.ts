import { expect, test } from 'bun:test';
import { Cloud, mapPixelRatio } from '../src/cloud';

test('small screens keep native density and larger screens bound the extra resolution', () => {
  expect(mapPixelRatio(1, 1358, 1154)).toBe(1);
  expect(mapPixelRatio(3, 390, 844)).toBe(3);
  expect(mapPixelRatio(4, 844, 390)).toBe(3);
  expect(mapPixelRatio(3, 1280, 720) ** 2 * 1280 * 720).toBeCloseTo(4_000_000);
  expect(mapPixelRatio(3, 1920, 1080)).toBe(2);
});

test('dots grow on approach and settle on their hit targets at close range', () => {
  const cloud = new Cloud({ count: 1, colors: new Float32Array(3), reducedMotion: false });
  cloud.update(1 / 60, 1, 2.45);
  expect(cloud.uDrift.value).toBe(1);
  const home = cloud.uPx.value;
  cloud.update(1 / 60, 2, 1.725);
  expect(cloud.uDrift.value).toBeCloseTo(0.5);
  cloud.update(1 / 60, 3, 0.52);
  expect(cloud.uDrift.value).toBe(0);
  const close = cloud.uPx.value;
  expect(close).toBeGreaterThan(2 * home);
  cloud.update(1 / 60, 4, 0.35);
  expect(cloud.uPx.value).toBeGreaterThan(close);
  expect(cloud.uDrift.value).toBe(0);
  cloud.reducedMotion = true;
  cloud.update(1 / 60, 5, 2.45);
  expect(cloud.uDrift.value).toBe(0);
});
