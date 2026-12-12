import { describe, expect, test } from 'bun:test';
import { feed, type Swipe, swipeRows } from '../src/journey-wheel';

/** Feed a stream of [delta, ms since the previous event] and count the gestures it makes, committing each after it. */
function gestures(stream: [number, number][]) {
  let swipe: Swipe | undefined;
  let t = 0;
  const made: Swipe[] = [];
  for (const [d, gap] of stream) {
    t += gap;
    if (swipe && !swipe.done && gap > 100) swipe.done = true; // the wheel commits after a quiet period
    const next = feed(swipe, d, t);
    if (next && next !== swipe) made.push(next);
    if (next) swipe = next;
  }
  return made;
}

/** A trackpad swipe: a ramp, then an inertial tail decaying by a tenth per frame, its last events 130 ms apart. */
function trackpad(total: number, dir = 1): [number, number][] {
  const shape = [2, 5, 9, 12, 12, ...Array.from({ length: 40 }, (_, i) => 0.9 ** (i + 1) * 6)];
  const sum = shape.reduce((a, b) => a + b, 0);
  return shape.map((s, i) => [dir * Math.max(1, Math.round((s / sum) * total)), i > 36 ? 130 : 16]);
}

describe('wheel gestures', () => {
  test('a trackpad swipe with its inertial tail, gaps included, is one gesture', () => {
    expect(gestures(trackpad(600))).toHaveLength(1);
    expect(gestures(trackpad(2500))).toHaveLength(1);
  });

  test('a deliberate swipe moves one model, a hard flick at most four, any gesture at least one', () => {
    const [swipe] = gestures(trackpad(600));
    expect(swipeRows(swipe.sum)).toBe(1);
    expect(swipeRows(gestures(trackpad(5000))[0].sum)).toBe(4);
    expect(swipeRows(gestures([[100, 0]])[0].sum)).toBe(1);
  });

  test('a mouse notch after a pause is its own gesture; notches in quick succession add up', () => {
    expect(
      gestures([
        [100, 0],
        [100, 250],
        [100, 250],
      ]),
    ).toHaveLength(3);
    expect(
      gestures([
        [100, 0],
        [100, 40],
        [100, 40],
        [100, 40],
        [100, 150],
      ]),
    ).toHaveLength(2);
  });

  test('a reversal or a new swipe during the tail starts a new gesture', () => {
    const tail = trackpad(600).slice(0, 25);
    expect(gestures([...tail, ...trackpad(600, -1)])).toHaveLength(2);
    const late = trackpad(600).slice(0, 37);
    expect(gestures([...late, [1, 200], [3, 16], [6, 16], [9, 16], [12, 16]])).toHaveLength(2);
  });
});
