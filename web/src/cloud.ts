import type { Vec3 } from './math';
import { Spring } from './spring';

// Share of the morph spent staggering departures. Point i starts when the
// spring has covered delay_i * STAGGER and arrives together with the rest.
const STAGGER = 0.34;
const MORPH_OMEGA = 7.5;
// Bow the flight in the map plane. Both ends stay exact. The CPU samples
// the same curve and tangent once per interruption, never on every frame.
const ARC = 1.28;
const POINT_PX = 4;

// Match native-density phones without spending more than four megapixels on
// the extra samples. Keep the existing 2x ceiling for large viewports.
export function mapPixelRatio(dpr: number, w: number, h: number): number {
  return Math.min(dpr, 3, Math.max(2, Math.sqrt(4_000_000 / (w * h))));
}

export interface CloudOptions {
  count: number;
  colors: Float32Array; // linear rgb per point
  reducedMotion: boolean;
}

export class Cloud {
  readonly count: number;
  readonly spring = new Spring(1, 1, MORPH_OMEGA);
  /** Positions the cloud is travelling to, or rests at. */
  rest: Float32Array;

  readonly startData: Float32Array; // (from.xyz, delay)
  readonly targetData: Float32Array; // rest.xyz
  readonly tintData: Float32Array; // (color.rgb, glow)
  startVer = 0;
  targetVer = 0;
  tintVer = 0;

  private from: Float32Array;
  private delay: Float32Array;
  private noise: Float32Array;
  private inflight: Uint8Array;
  private len: Float32Array;
  private fade = 0;
  dirty = true;
  private fadeGoal = 1;
  private pendingSwap: Float32Array | null = null;

  readonly uDpr = { value: 1 };
  readonly uX = { value: 1 };
  readonly uTime = { value: 0 };
  readonly uDist = { value: 3 };
  readonly uPxScale = { value: 0.002 }; // world units per pixel at unit depth
  readonly uPx = { value: POINT_PX };
  readonly uFade = { value: 0 };
  readonly uDrift = { value: 1 };
  readonly uHover = { value: -1 };
  readonly uHoverMix = { value: 0 };
  readonly uFocus = { value: 0 };

  private hoverSpring = new Spring(0, 0, 16);
  private focusSpring = new Spring(0, 0, 7);
  reducedMotion: boolean;

  constructor(opts: CloudOptions) {
    const n = opts.count;
    this.count = n;
    this.reducedMotion = opts.reducedMotion;
    this.rest = new Float32Array(n * 3);
    this.from = new Float32Array(n * 3);
    this.delay = new Float32Array(n);
    this.noise = Float32Array.from({ length: n }, () => Math.random());
    this.inflight = new Uint8Array(n);
    this.len = new Float32Array(n);

    this.startData = new Float32Array(n * 4);
    this.targetData = new Float32Array(n * 3);
    this.tintData = new Float32Array(n * 4);
    for (let i = 0, j = 0; i < opts.colors.length; i += 3, j += 4) {
      this.tintData[j] = opts.colors[i];
      this.tintData[j + 1] = opts.colors[i + 1];
      this.tintData[j + 2] = opts.colors[i + 2];
    }
    this.tintVer++;
  }

  /** First model: points rise out of a shrunken, noisy copy of themselves. */
  enter(positions: Float32Array): void {
    this.rest = positions;
    if (this.reducedMotion) {
      this.from.set(positions);
    } else {
      this.delay.set(this.noise);
      for (let i = 0; i < this.count; i++) {
        for (let k = 0; k < 3; k++) this.from[i * 3 + k] = positions[i * 3 + k] * 0.18 + (this.noise[(i + k * 977) % this.count] - 0.5) * 0.08;
      }
      this.spring.x = 0;
      this.spring.v = 0;
    }
    this.markAll();
    this.fade = this.reducedMotion ? 1 : 0;
    this.fadeGoal = 1;
  }

  /**
   * Glide to a new model. Where every point is right now becomes the new
   * origin, and the spring's velocity is carried over so a click in mid-flight
   * bends the motion instead of restarting it.
   */
  retarget(next: Float32Array): void {
    if (this.reducedMotion) {
      this.pendingSwap = next;
      this.fadeGoal = 0;
      return;
    }
    const { from, rest, delay, count: n, spring, inflight, len } = this;
    const xdot = spring.v / (1 - STAGGER);
    let num = 0;
    let den = 0;
    let maxLen = 1e-6;
    for (let i = 0; i < n; i++) {
      const u = (spring.x - delay[i] * STAGGER) / (1 - STAGGER);
      const e = Math.min(1, Math.max(0, u));
      const moving = u > 0 && u < 1;
      let d2 = 0;
      let dot = 0;
      const j0 = i * 3;
      const dx = rest[j0] - from[j0];
      const dy = rest[j0 + 1] - from[j0 + 1];
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k;
        const a = from[j];
        const b = rest[j];
        const arc = (k === 0 ? -dy : k === 1 ? dx : 0) * ARC;
        const cur = a + (b - a) * e + arc * e * (1 - e);
        const p = next[j] - cur;
        if (moving) dot += (b - a + arc * (1 - 2 * e)) * xdot * p;
        d2 += p * p;
        from[j] = cur;
      }
      len[i] = Math.sqrt(d2);
      if (len[i] > maxLen) maxLen = len[i];
      if (moving) {
        inflight[i] = 1;
        num += dot;
        den += d2;
      } else {
        inflight[i] = 0;
      }
    }
    for (let i = 0; i < n; i++) {
      // Far travellers leave first, near ones trail; points already moving keep going.
      delay[i] = inflight[i] ? 0 : Math.min(1, 0.72 * (1 - Math.sqrt(len[i] / maxLen)) + 0.28 * this.noise[i]);
    }
    this.rest = next;
    this.markAll();
    spring.x = 0;
    spring.v = den > 0 ? Math.min(MORPH_OMEGA, Math.max(0, (num / den) * (1 - STAGGER))) : 0;
  }

  /** Follow the same stagger and arc as the shader for the few labelled points in flight. */
  position(i: number, point: Vec3) {
    const j = i * 3;
    const { from, rest, spring } = this;
    if (spring.settled) return point.fromArray(rest, j);
    const t = Math.max(0, Math.min(1, (spring.x - this.delay[i] * STAGGER) / (1 - STAGGER)));
    const bend = ARC * t * (1 - t);
    const dx = rest[j] - from[j];
    const dy = rest[j + 1] - from[j + 1];
    return point.set(from[j] + dx * t - dy * bend, from[j + 1] + dy * t + dx * bend, from[j + 2] + (rest[j + 2] - from[j + 2]) * t);
  }

  setViewport(heightCss: number, fovDeg: number, pixelRatio: number): void {
    this.dirty = true;
    this.uDpr.value = pixelRatio;
    this.uPxScale.value = (2 * Math.tan((fovDeg * Math.PI) / 360)) / heightCss;
  }

  /** index < 0 clears hover. */
  setHover(index: number): void {
    this.dirty = true;
    if (index >= 0) this.uHover.value = index;
    this.hoverSpring.goal = index >= 0 ? 1 : 0;
  }

  /** Highlight a set of points and dim the rest; empty clears. */
  setFocus(indices: number[], weights: number[]): void {
    this.dirty = true;
    const { tintData } = this;
    for (let i = 3; i < tintData.length; i += 4) tintData[i] = 0;
    for (let k = 0; k < indices.length; k++) {
      tintData[indices[k] * 4 + 3] = weights[k];
    }
    this.tintVer++;
    this.focusSpring.goal = indices.length ? 1 : 0;
  }

  get settled(): boolean {
    return this.spring.settled && this.pendingSwap === null && this.fadeGoal === 1;
  }

  get still(): boolean {
    return this.reducedMotion && this.settled && this.fade > 0.999 && this.focusSpring.settled && this.hoverSpring.settled;
  }

  update(dt: number, time: number, camDist: number): void {
    this.uTime.value = time;
    this.uDist.value = camDist;
    this.uPx.value = POINT_PX * Math.min(2.75, Math.max(0.6, (2.45 / camDist) ** 0.57));
    this.spring.step(dt);
    this.uX.value = this.spring.x;
    const feedback = this.reducedMotion ? 2 : dt;
    this.hoverSpring.step(feedback);
    this.uHoverMix.value = this.hoverSpring.x;
    this.focusSpring.step(feedback);
    this.uFocus.value = this.focusSpring.x;
    // At close range even a small world-space drift puts the visible dot
    // outside its projected label and hit target. Ease it out as we approach.
    const drift = Math.min(1, Math.max(0, (camDist - 1) / 1.45));
    this.uDrift.value = this.reducedMotion ? 0 : drift * drift * (3 - 2 * drift);

    const rate = this.fadeGoal > this.fade ? 7 : 22;
    this.fade += (this.fadeGoal - this.fade) * (1 - Math.exp(-dt * rate));
    this.uFade.value = this.fade;
    if (this.pendingSwap && this.fade < 0.03) {
      this.from.set(this.pendingSwap);
      this.rest = this.pendingSwap;
      this.spring.x = 1;
      this.spring.v = 0;
      this.markAll();
      this.pendingSwap = null;
      this.fadeGoal = 1;
    }
  }

  private markAll(): void {
    const { from, delay, startData, count } = this;
    for (let i = 0, j = 0, k = 0; i < count; i++, j += 3, k += 4) {
      startData[k] = from[j];
      startData[k + 1] = from[j + 1];
      startData[k + 2] = from[j + 2];
      startData[k + 3] = delay[i];
    }
    this.targetData.set(this.rest);
    this.startVer++;
    this.targetVer++;
    this.dirty = true;
  }
}
