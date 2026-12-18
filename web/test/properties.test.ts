import { beforeEach, describe, expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { visualCentre } from '../src/centre';
import { Cloud } from '../src/cloud';
import { Camera, Mat4 } from '../src/math';
import { centralPoints, makeCentral, pickNearest } from '../src/pick';
import { readView, type View, writeView } from '../src/url';
import { checkNeighbours, checkPositions, NN } from '../src/validate';

const RUNS = 100;

const page = { pathname: '/', search: '', hash: '' };
beforeEach(() => {
  Object.assign(page, { pathname: '/', search: '', hash: '' });
  Object.assign(globalThis, {
    location: page,
    history: {
      replaceState: (_state: unknown, _title: string, url: string) => {
        const q = url.indexOf('?');
        const h = url.indexOf('#');
        page.search = q < 0 ? '' : url.slice(q, h < 0 ? undefined : h);
        page.hash = h < 0 ? '' : url.slice(h);
      },
    },
  });
});

function finiteFloat(min: number, max: number) {
  return fc.float({ min: Math.fround(min), max: Math.fround(max), noNaN: true, noDefaultInfinity: true });
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('URL / replay properties', () => {
  const optStr = fc.option(fc.string({ minLength: 1, maxLength: 24 }), { nil: null });
  const viewArb = fc.record<View>({
    m: optStr,
    vs: optStr,
    layer: optStr,
    w: optStr,
    v: fc.option(fc.tuple(finiteFloat(-100, 100), finiteFloat(-1.45, 1.45), finiteFloat(0.35, 12)), { nil: null }),
  });

  test('writeView / readView round-trips model, vs, layer, word, and camera within rounding tolerance', () => {
    fc.assert(
      fc.property(viewArb, (view) => {
        Object.assign(page, { pathname: '/', search: '', hash: '' });
        writeView(view);
        const got = readView();
        expect(got.m).toBe(view.m);
        expect(got.vs).toBe(view.vs);
        expect(got.layer).toBe(view.layer);
        expect(got.w).toBe(view.w);
        if (view.v === null) {
          expect(got.v).toBeNull();
        } else {
          expect(got.v).not.toBeNull();
          const gv = got.v as [number, number, number];
          for (let k = 0; k < 3; k++) {
            expect(Math.abs(gv[k] - view.v[k])).toBeLessThanOrEqual(0.0051);
          }
        }
      }),
      { numRuns: RUNS },
    );
  });

  test('readView never throws on arbitrary fuzz strings in location.search and location.hash', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 128 }), fc.string({ maxLength: 128 }), (search, hash) => {
        page.search = search.startsWith('?') ? search : `?${search}`;
        page.hash = hash.startsWith('#') ? hash : `#${hash}`;
        const got = readView();
        for (const key of ['m', 'vs', 'layer', 'w'] as const) {
          expect(got[key] === null || typeof got[key] === 'string').toBe(true);
        }
        if (got.v !== null) {
          expect(got.v).toHaveLength(3);
          expect(got.v.every(Number.isFinite)).toBe(true);
        }
      }),
      { numRuns: RUNS },
    );
  });
});

describe('Spatial pick exactness properties', () => {
  function brutePick(pos: Float32Array, m: Float32Array, camDist: number, px: number, py: number, w: number, h: number, radius: number): number {
    const n = pos.length / 3;
    const hw = w / 2;
    const hh = h / 2;
    const r2 = radius * radius;
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      const x = pos[j];
      const y = pos[j + 1];
      const z = pos[j + 2];
      const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (cw < 0.05) continue;
      const sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw) * hw + hw;
      const sy = hh - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / cw) * hh;
      const dx = sx - px;
      const dy = sy - py;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const score = d2 * (0.55 + 0.45 * (cw / camDist));
      if (score < bestScore || (score === bestScore && i < best)) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  function bruteCentral(pos: Float32Array, m: Float32Array, cx: number, cy: number, w: number, h: number, radius: number, maxDepth: number, k: number) {
    const n = pos.length / 3;
    const out = makeCentral(k);
    const hw = w / 2;
    const hh = h / 2;
    const r2 = radius * radius;
    let count = 0;
    let kept = 0;
    for (let i = 0; i < n; i++) {
      const idx = i * 3;
      const x = pos[idx];
      const y = pos[idx + 1];
      const z = pos[idx + 2];
      const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (cw < 0.05 || cw > maxDepth) continue;
      const sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw) * hw + hw;
      const sy = hh - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / cw) * hh;
      const dx = sx - cx;
      const dy = sy - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      count++;
      if (kept === k && (d2 > out.d2[k - 1] || (d2 === out.d2[k - 1] && i > out.idx[k - 1]))) continue;
      let j = kept < k ? kept++ : k - 1;
      for (; j > 0 && (out.d2[j - 1] > d2 || (out.d2[j - 1] === d2 && out.idx[j - 1] > i)); j--) {
        out.idx[j] = out.idx[j - 1];
        out.x[j] = out.x[j - 1];
        out.y[j] = out.y[j - 1];
        out.d2[j] = out.d2[j - 1];
      }
      out.idx[j] = i;
      out.x[j] = dx + cx;
      out.y[j] = dy + cy;
      out.d2[j] = d2;
    }
    out.n = kept;
    return { count, out };
  }

  test('pickNearest and centralPoints with SpatialGrid match brute-force projection 100%', () => {
    const viewProj = new Mat4();
    fc.assert(
      fc.property(
        fc.integer({ min: 512, max: 900 }),
        fc.integer({ min: 0, max: 0x7fffffff }),
        finiteFloat(0.25, 4),
        fc.integer({ min: 320, max: 1440 }),
        fc.integer({ min: 320, max: 1024 }),
        finiteFloat(0.4, 8),
        finiteFloat(-Math.PI, Math.PI),
        finiteFloat(-1.4, 1.4),
        finiteFloat(-0.6, 0.6),
        finiteFloat(-0.6, 0.6),
        finiteFloat(-0.6, 0.6),
        finiteFloat(0, 1),
        finiteFloat(0, 1),
        finiteFloat(8, 120),
        finiteFloat(0.6, 10),
        fc.integer({ min: 1, max: 20 }),
        (n, seed, scale, w, h, dist, yaw, pitch, tx, ty, tz, rx, ry, radius, maxDepth, k) => {
          const rand = mulberry32(seed);
          const pos = new Float32Array(n * 3);
          for (let i = 0; i < pos.length; i++) pos[i] = (rand() - 0.5) * 2 * scale;

          const cam = new Camera(45, w / h, 0.05, 20);
          cam.position.set(tx + dist * Math.cos(pitch) * Math.sin(yaw), ty + dist * Math.sin(pitch), tz + dist * Math.cos(pitch) * Math.cos(yaw));
          cam.lookAt(tx, ty, tz);
          viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
          const m = viewProj.elements;

          const px = rx * w;
          const py = ry * h;
          expect(pickNearest(pos, m, dist, px, py, w, h, radius)).toBe(brutePick(pos, m, dist, px, py, w, h, radius));

          const gotCentral = makeCentral(k);
          const gotCount = centralPoints(pos, m, w / 2, h / 2, w, h, radius, maxDepth, gotCentral);
          const ref = bruteCentral(pos, m, w / 2, h / 2, w, h, radius, maxDepth, k);
          expect(gotCount).toBe(ref.count);
          expect(gotCentral.n).toBe(ref.out.n);
          expect([...gotCentral.idx.subarray(0, gotCentral.n)]).toEqual([...ref.out.idx.subarray(0, ref.out.n)]);
        },
      ),
      { numRuns: RUNS },
    );
  });
});

describe('Quickselect median properties', () => {
  const coordArb = fc.oneof(fc.constant(0), fc.constant(-0), fc.constant(0.25), finiteFloat(-1e5, 1e5));

  test('visualCentre matches sorted[n >> 1] on every axis and preserves input', () => {
    fc.assert(
      fc.property(fc.array(coordArb, { maxLength: 300 }), (raw) => {
        const n = Math.floor(raw.length / 3);
        const pos = new Float32Array(raw.slice(0, n * 3));
        const snapshot = new Float32Array(pos);
        const got = visualCentre(pos);
        expect(pos).toEqual(snapshot);
        if (n === 0) {
          expect(got).toEqual([0, 0, 0]);
          return;
        }
        for (let k = 0; k < 3; k++) {
          const axis = new Float32Array(n);
          for (let i = 0; i < n; i++) axis[i] = pos[i * 3 + k];
          axis.sort();
          expect(got[k] === axis[n >> 1]).toBe(true);
        }
      }),
      { numRuns: RUNS },
    );
  });
});

describe('Cloud morph finiteness properties', () => {
  type Action =
    | { type: 'enter'; seed: number }
    | { type: 'retarget'; seed: number }
    | { type: 'update'; dt: number; time: number; camDist: number }
    | { type: 'setFocus'; indices: number[]; weights: number[] }
    | { type: 'setHover'; index: number }
    | { type: 'setViewport'; heightCss: number; fovDeg: number; pixelRatio: number };

  const positionsFromSeed = (count: number, seed: number) => {
    const rand = mulberry32(seed);
    const out = new Float32Array(count * 3);
    for (let i = 0; i < out.length; i++) out[i] = (rand() - 0.5) * 4;
    return out;
  };

  test('arbitrary sequences of enter/retarget/update/setFocus/setHover/setViewport stay finite and velocity-bounded', () => {
    const count = 16;
    const actionArb: fc.Arbitrary<Action> = fc.oneof(
      fc.record({ type: fc.constant('enter' as const), seed: fc.integer({ min: 0, max: 0x7fffffff }) }),
      fc.record({ type: fc.constant('retarget' as const), seed: fc.integer({ min: 0, max: 0x7fffffff }) }),
      fc.record({
        type: fc.constant('update' as const),
        dt: finiteFloat(0, 0.5),
        time: finiteFloat(0, 1000),
        camDist: finiteFloat(0.35, 12),
      }),
      fc.record({
        type: fc.constant('setFocus' as const),
        indices: fc.array(fc.integer({ min: 0, max: count - 1 }), { maxLength: 10 }),
        weights: fc.array(finiteFloat(0, 1), { minLength: 10, maxLength: 10 }),
      }),
      fc.record({ type: fc.constant('setHover' as const), index: fc.integer({ min: -1, max: count - 1 }) }),
      fc.record({
        type: fc.constant('setViewport' as const),
        heightCss: finiteFloat(100, 2000),
        fovDeg: finiteFloat(10, 120),
        pixelRatio: finiteFloat(1, 3),
      }),
    );

    fc.assert(
      fc.property(
        fc.boolean(),
        fc.integer({ min: 0, max: 0x7fffffff }),
        fc.array(actionArb, { minLength: 1, maxLength: 40 }),
        (reducedMotion, initSeed, actions) => {
          const colors = new Float32Array(count * 3).fill(0.5);
          const cloud = new Cloud({ count, colors, reducedMotion });
          cloud.enter(positionsFromSeed(count, initSeed));

          for (const a of actions) {
            switch (a.type) {
              case 'enter':
                cloud.enter(positionsFromSeed(count, a.seed));
                break;
              case 'retarget':
                cloud.retarget(positionsFromSeed(count, a.seed));
                break;
              case 'update':
                cloud.update(a.dt, a.time, a.camDist);
                break;
              case 'setFocus':
                cloud.setFocus(a.indices, a.weights.slice(0, a.indices.length));
                break;
              case 'setHover':
                cloud.setHover(a.index);
                break;
              case 'setViewport':
                cloud.setViewport(a.heightCss, a.fovDeg, a.pixelRatio);
                break;
            }

            expect(cloud.startData.every(Number.isFinite)).toBe(true);
            expect(cloud.targetData.every(Number.isFinite)).toBe(true);
            expect(cloud.tintData.every(Number.isFinite)).toBe(true);
            expect(Number.isFinite(cloud.spring.v)).toBe(true);
            expect(Math.abs(cloud.spring.v)).toBeLessThanOrEqual(cloud.spring.omega + 1e-6);
            for (const uniform of [cloud.uX, cloud.uHoverMix, cloud.uFocus, cloud.uFade, cloud.uPx, cloud.uDrift, cloud.uPxScale]) {
              expect(Number.isFinite(uniform.value)).toBe(true);
            }
          }
        },
      ),
      { numRuns: RUNS },
    );
  });
});

describe('Binary validator soundness properties', () => {
  test('checkPositions accepts exact words*3 Int16 buffers and rejects any other byte length', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 200 }), fc.integer({ min: -64, max: 64 }), (words, delta) => {
        const expected = words * 3 * 2;
        const ok = new ArrayBuffer(expected);
        expect(checkPositions(ok, words, 'p.bin')).toHaveLength(words * 3);

        if (delta !== 0) {
          const badLen = Math.max(0, expected + delta);
          if (badLen !== expected) {
            expect(() => checkPositions(new ArrayBuffer(badLen), words, 'p.bin')).toThrow(/p\.bin/);
          }
        }
      }),
      { numRuns: RUNS },
    );
  });

  test('checkNeighbours accepts valid buffers and rejects wrong byte lengths or out-of-range IDs >= words', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 80 }),
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 0, max: 0x7fffffff }),
        fc.integer({ min: 1, max: 32 }),
        fc.integer({ min: 0, max: 65535 }),
        (words, steps, seed, byteDelta, rawBadId) => {
          const totalEntries = words * NN * steps;
          const rand = mulberry32(seed);
          const valid = new Uint16Array(totalEntries);
          for (let i = 0; i < totalEntries; i++) valid[i] = Math.floor(rand() * words);

          const out = checkNeighbours(valid.buffer, words, 'n.nn.bin', steps);
          expect(out).toHaveLength(totalEntries);

          // Wrong byte length always rejected (both shorter and longer)
          const shorter = Math.max(0, valid.byteLength - byteDelta);
          expect(() => checkNeighbours(new ArrayBuffer(shorter), words, 'n.nn.bin', steps)).toThrow(/n\.nn\.bin/);
          expect(() => checkNeighbours(new ArrayBuffer(valid.byteLength + byteDelta), words, 'n.nn.bin', steps)).toThrow(/n\.nn\.bin/);

          // Any entry >= words always rejected
          const badPos = Math.floor(rand() * totalEntries);
          const badId = words + (rawBadId % (65536 - words));
          valid[badPos] = badId;
          expect(() => checkNeighbours(valid.buffer, words, 'n.nn.bin', steps)).toThrow(/n\.nn\.bin/);
        },
      ),
      { numRuns: RUNS },
    );
  });
});
