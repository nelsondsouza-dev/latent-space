import { expect, test } from 'bun:test';
import { Matrix4 } from 'three/webgpu';
import type { Orbit } from '../src/camera';
import type { Cloud } from '../src/cloud';
import type { Labels } from '../src/labels';

test('finger lift keeps a tapped dot lit, mouse leave clears it, and gestures never pick a dot', async () => {
  const canvas = new EventTarget();
  const cloud = { settled: true, rest: new Float32Array([0, 0, 0]) };
  const orbit = { distance: 1, camera: { projectionMatrix: new Matrix4(), matrixWorldInverse: new Matrix4() } };
  const picks: number[] = [];
  const labels = { setHover: (i: number) => picks.push(i), hideHover: () => picks.push(-1) };
  const send = (type: string, x = 50, primary = true, pointerType = 'touch') =>
    canvas.dispatchEvent(Object.assign(new Event(type), { pointerType, isPrimary: primary, clientX: x, clientY: 50 }));

  Object.assign(globalThis, { matchMedia: () => ({ matches: false }), innerWidth: 100, innerHeight: 100 });
  try {
    const { Hover } = await import('../src/hover');
    new Hover(canvas as HTMLElement, cloud as Cloud, orbit as Orbit, labels as unknown as Labels);
    send('pointerdown');
    send('pointerup');
    send('pointerleave');
    expect(picks).toEqual([0]);
    send('pointerleave', 50, true, 'mouse');
    expect(picks).toEqual([0, -1]);

    send('pointerdown');
    send('pointermove', 70);
    send('pointerup'); // drag back to the starting point
    send('pointerdown');
    send('pointerdown', 60, false);
    send('pointerup', 60, false);
    send('pointerup');
    send('pointerdown');
    send('pointercancel');
    send('pointerup');
    expect(picks).toEqual([0, -1]);
  } finally {
    for (const key of ['matchMedia', 'innerWidth', 'innerHeight']) Reflect.deleteProperty(globalThis, key);
  }
});
