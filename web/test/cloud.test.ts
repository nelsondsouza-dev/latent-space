import { expect, test } from 'bun:test';
import { Vector3 } from 'three/webgpu';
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

test('an interrupted flight starts on the drawn arc and lands on the latest word positions', () => {
  const cloud = new Cloud({ count: 2, colors: new Float32Array(6), reducedMotion: false });
  const { from: origin, delay: delays } = cloud as unknown as { from: Float32Array; delay: Float32Array };
  const a = Float32Array.of(0, 0, 0, 0.6, -0.2, 0.5);
  const b = Float32Array.of(1, 0, 0, 0.2, 0.3, -0.3);
  cloud.enter(a);
  cloud.update(3, 3, 2.4);
  cloud.retarget(b);
  // Select the middle of the first dot's staggered flight.
  cloud.spring.x = 0.33 + 0.34 * delays[0];
  const pin = cloud.position(0, new Vector3());
  cloud.retarget(a);
  expect(pin.x).toBeCloseTo(origin[0]);
  expect(pin.y).toBeCloseTo(origin[1]);
  expect(origin[0]).toBeCloseTo(0.5);
  expect(origin[1]).toBeCloseTo(0.32);
  for (let i = 0; i < 60; i++) {
    cloud.update(1 / 60, i / 60, 2.4);
    cloud.retarget(i % 2 ? b : a);
    expect(origin.every(Number.isFinite)).toBeTrue();
    expect(cloud.spring.v).toBeGreaterThanOrEqual(0);
    expect(cloud.spring.v).toBeLessThanOrEqual(cloud.spring.omega);
  }
  cloud.update(3, 5, 2.4);
  expect(cloud.rest).toBe(b);
  expect(cloud.settled).toBeTrue();
  expect(cloud.position(1, pin).toArray()).toEqual(Array.from(b.slice(3)));
  cloud.retarget(a);
  expect(origin).toEqual(b);
});
test('reduced motion fades directly to the newest selection without travel', () => {
  const cloud = new Cloud({ count: 1, colors: new Float32Array(3), reducedMotion: true });
  const { from: origin } = cloud as unknown as { from: Float32Array };
  const a = Float32Array.of(1, 0, 0);
  cloud.enter(a);
  cloud.update(2, 2, 2.4);
  cloud.retarget(Float32Array.of(0, 1, 0));
  cloud.retarget(a);
  cloud.update(0.2, 2.2, 2.4);
  expect(cloud.rest).toBe(a);
  expect(cloud.uX.value).toBe(1);
  expect(origin).toEqual(a);
});

test('a still reduced-motion cloud wakes for changes even when focus stays active', () => {
  const cloud = new Cloud({ count: 2, colors: new Float32Array(6), reducedMotion: true });
  cloud.enter(new Float32Array(6));
  cloud.update(1 / 60, 0, 2.4);
  expect(cloud.still).toBeTrue();
  for (const index of [0, 1]) {
    cloud.dirty = false;
    cloud.setFocus([index], [1]);
    expect(cloud.dirty).toBeTrue();
    cloud.update(1 / 60, 1, 2.4);
    expect(cloud.uFocus.value).toBe(1);
    expect(cloud.still).toBeTrue();
  }
  for (const index of [0, 1, -1]) {
    cloud.dirty = false;
    cloud.setHover(index);
    expect(cloud.dirty).toBeTrue();
    cloud.update(1 / 60, 2, 2.4);
    expect(cloud.uHoverMix.value).toBe(index < 0 ? 0 : 1);
  }
  cloud.dirty = false;
  cloud.setViewport(844, 45, 2);
  expect(cloud.dirty).toBeTrue();
  cloud.retarget(new Float32Array(6));
  expect(cloud.still).toBeFalse();
  cloud.update(1, 3, 2.4);
  cloud.update(1, 4, 2.4);
  expect(cloud.still).toBeTrue();
  cloud.reducedMotion = false;
  expect(cloud.still).toBeFalse();
});
