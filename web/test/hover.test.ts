import { expect, test } from 'bun:test';
import { Matrix4 } from 'three/webgpu';
import type { Orbit } from '../src/camera';
import type { Cloud } from '../src/cloud';
import type { Labels } from '../src/labels';

test('taps and clicks select dots and labels, while drags and pinches do not', async () => {
  const canvas = Object.assign(new EventTarget(), { dataset: {} as { idx?: string } });
  const cloud = { settled: true, rest: new Float32Array([0, 0, 0]) };
  const orbit = { distance: 1, camera: { projectionMatrix: new Matrix4(), matrixWorldInverse: new Matrix4() } };
  const picks: number[] = [];
  const labels = { setHover: (i: number) => picks.push(i), hideHover: () => picks.push(-1) };
  const send = (type: string, x = 50, primary = true, pointerType = 'touch') =>
    canvas.dispatchEvent(Object.assign(new Event(type), { pointerType, button: 0, isPrimary: primary, clientX: x, clientY: 50 }));

  Object.assign(globalThis, { matchMedia: () => ({ matches: false }), innerWidth: 100, innerHeight: 100 });
  try {
    const { Hover } = await import('../src/hover');
    new Hover(canvas as HTMLElement, cloud as Cloud, orbit as Orbit, labels as unknown as Labels, (i) => picks.push(i));
    send('pointerdown');
    send('pointerup');
    send('pointerleave');
    expect(picks).toEqual([0]);
    send('pointerleave', 50, true, 'mouse');
    expect(picks).toEqual([0, -1]);

    picks.length = 0;
    send('pointerdown', 50, true, 'mouse');
    send('pointerup', 50, true, 'mouse');
    canvas.dataset.idx = '8';
    send('pointerdown');
    delete canvas.dataset.idx;
    send('pointerup');
    expect(picks).toEqual([0, 8]);

    picks.length = 0;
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
    send('pointerdown', 50, true, 'mouse');
    send('pointermove', 90, true, 'mouse');
    send('pointerup', 50, true, 'mouse');
    send('pointerdown', 5);
    send('pointerup', 5);
    cloud.settled = false;
    send('pointerdown');
    cloud.settled = true;
    send('pointerup');
    expect(picks).toEqual([]);
  } finally {
    for (const key of ['matchMedia', 'innerWidth', 'innerHeight']) Reflect.deleteProperty(globalThis, key);
  }
});
