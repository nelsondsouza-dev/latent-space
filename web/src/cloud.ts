import {
  cameraViewMatrix,
  clamp,
  exp,
  float,
  hash,
  length,
  mix,
  negate,
  positionGeometry,
  select,
  sin,
  smoothstep,
  textureLoad,
  uniform,
  vec2,
  vec3,
  vec4,
  vertexIndex,
} from 'three/tsl';
import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DataTexture,
  FloatType,
  Mesh,
  OneFactor,
  OneMinusSrcColorFactor,
  RGBAFormat,
  SpriteNodeMaterial,
  type Vector3,
} from 'three/webgpu';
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

// One indexed mesh avoids the per-instance work of drawing thousands of
// individual sprites on software renderers. Keep the same two triangles per dot.
function dotGeometry(n: number): BufferGeometry {
  const quad = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
  const corners = new Float32Array(n * 12);
  const indices = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const v = i * 4;
    corners.set(quad, i * 12);
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(corners, 3)).setIndex(new BufferAttribute(indices, 1));
}

// Store each word once, shared by all four corners. Each texel holds three
// coordinates or colour channels plus a scalar (departure delay or glow).
const ROW_BITS = 8;
const ROW_WIDTH = 1 << ROW_BITS;

class WordTexture {
  readonly data: Float32Array;
  readonly texture: DataTexture;

  constructor(n: number) {
    const rows = Math.ceil(n / ROW_WIDTH);
    this.data = new Float32Array(rows * ROW_WIDTH * 4);
    this.texture = new DataTexture(this.data, ROW_WIDTH, rows, RGBAFormat, FloatType);
  }

  write(values: Float32Array, extra?: Float32Array) {
    for (let i = 0, j = 0; i < values.length; i += 3) {
      this.data[j++] = values[i];
      this.data[j++] = values[i + 1];
      this.data[j++] = values[i + 2];
      this.data[j++] = extra?.[i / 3] ?? 0;
    }
    this.texture.needsUpdate = true;
  }
}

export class Cloud {
  readonly sprite: Mesh;
  readonly spring = new Spring(1, 1, MORPH_OMEGA);
  /** Positions the cloud is travelling to, or rests at. */
  rest: Float32Array;

  private from: Float32Array;
  private delay: Float32Array;
  private noise: Float32Array;
  private start: WordTexture;
  private target: WordTexture;
  private tint: WordTexture;
  private fade = 0;
  dirty = true;
  private fadeGoal = 1;
  private pendingSwap: Float32Array | null = null;

  readonly uDpr = uniform(1);
  readonly uX = uniform(1);
  readonly uTime = uniform(0);
  readonly uDist = uniform(3);
  readonly uPxScale = uniform(0.002); // world units per pixel at unit depth
  readonly uPx = uniform(POINT_PX);
  readonly uFade = uniform(0);
  readonly uDrift = uniform(1);
  readonly uHover = uniform(-1);
  readonly uHoverMix = uniform(0);
  readonly uFocus = uniform(0);

  private hoverSpring = new Spring(0, 0, 16);
  private focusSpring = new Spring(0, 0, 7);
  reducedMotion: boolean;
  private n: number;

  constructor(opts: CloudOptions) {
    const n = opts.count;
    this.n = n;
    this.reducedMotion = opts.reducedMotion;
    this.rest = new Float32Array(n * 3);
    this.from = new Float32Array(n * 3);
    this.delay = new Float32Array(n);
    this.noise = Float32Array.from({ length: n }, () => Math.random());

    this.start = new WordTexture(n);
    this.target = new WordTexture(n);
    this.tint = new WordTexture(n);
    this.tint.write(opts.colors);
    // The low two vertex bits select the corner. The rest give the original word index.
    const word = vertexIndex.shiftRight(2);
    const at = vec2(word.bitAnd(ROW_WIDTH - 1), word.shiftRight(ROW_BITS));
    const a = textureLoad(this.start.texture, at);
    const from = a.xyz;
    const to = textureLoad(this.target.texture, at).xyz;
    const delay = a.w;
    const shade = textureLoad(this.tint.texture, at).toVarying();
    const glow = shade.w;
    const color = shade.xyz;

    // The whole morph lives here: one scalar spring on the CPU, a per-point
    // offset into it on the GPU.
    const e = clamp(this.uX.sub(delay.mul(STAGGER)).div(1 - STAGGER), 0, 1);
    const t = this.uTime;
    const id = float(word);
    const phase = vec3(hash(id), hash(id.add(7919)), hash(id.add(104729))).mul(6.2831853);
    const drift = vec3(sin(t.mul(0.31).add(phase.x)), sin(t.mul(0.27).add(phase.y)), sin(t.mul(0.37).add(phase.z))).mul(this.uDrift.mul(0.006));
    const breath = this.uDrift.mul(sin(t.mul(0.35)).mul(0.008)).add(1);
    const flight = e.mul(float(1).sub(e));
    const delta = to.sub(from);
    const bend = vec3(negate(delta.y), delta.x, 0).mul(flight.mul(ARC));
    const position = mix(from, to, e).add(bend).mul(breath).add(drift);

    // Everything the fragment stage needs is computed once per vertex.
    const depth = negate(cameraViewMatrix.mul(vec4(position, 1)).z);
    const near = float(1)
      .sub(smoothstep(this.uDist.sub(0.95), this.uDist.add(1.05), depth))
      .toVarying();
    const hovered = select(id.equal(this.uHover), float(1), float(0)).mul(this.uHoverMix);
    const focus = this.uFocus;
    const sizeGlow = mix(float(1), mix(float(0.75), float(2.4), glow), focus);
    const px = this.uPx.mul(flight.mul(1.1).add(1)).mul(near.mul(0.75).add(0.6)).mul(sizeGlow).mul(hovered.mul(1.6).add(1));
    const bright = mix(float(1), mix(float(0.35), float(2.4), glow), focus)
      .add(hovered.mul(2.0))
      .toVarying();

    const material = new SpriteNodeMaterial();
    material.sizeAttenuation = false;
    material.positionNode = position;
    material.scaleNode = vec2(px.mul(this.uPxScale));
    const uv = positionGeometry.xy.add(0.5).toVarying();
    const d = length(uv.sub(0.5)).mul(2);
    // Give the core a one-device-pixel transition, even on a magnified word.
    // A small minimum diameter keeps the far side of the cloud readable.
    const aa = clamp(float(1.12).div(px.mul(this.uDpr)), 0.02, 0.55).toVarying();
    const radius = clamp(float(1.26).div(px), 0.435, 0.56).toVarying();
    const core = float(1).sub(smoothstep(radius.sub(aa), radius.add(aa), d));
    const power = near.mul(0.57).add(0.41);
    // Reserve the halo for the hovered word and the active neighbourhood.
    const selected = clamp(glow.mul(focus).add(hovered.toVarying()), 0, 1);
    const halo = exp(d.mul(d).mul(-3.6))
      .mul(float(1).sub(smoothstep(0.8, 1, d)))
      .mul(selected);
    const alpha = clamp(core.mul(power).add(halo.mul(0.48)), 0, 1).mul(this.uFade);
    const highlight = exp(d.mul(d).mul(-19)).mul(selected).mul(0.66);
    const tint = mix(color, vec3(1, 1, 1), highlight);
    material.colorNode = vec4(tint.mul(bright).mul(alpha), alpha);
    material.transparent = true;
    material.depthWrite = false;
    material.depthTest = false;
    // Screen blend: 1 - (1 - src)(1 - dst). Overlaps brighten and glow but each
    // channel saturates at the sprite's own colour instead of summing to white.
    material.blending = CustomBlending;
    material.blendEquation = AddEquation;
    material.blendSrc = OneFactor;
    material.blendDst = OneMinusSrcColorFactor;

    this.sprite = new Mesh(dotGeometry(n), material);
    this.sprite.frustumCulled = false;
  }

  /** First model: points rise out of a shrunken, noisy copy of themselves. */
  enter(positions: Float32Array): void {
    this.rest = positions;
    if (this.reducedMotion) {
      this.from.set(positions);
    } else {
      this.delay.set(this.noise);
      for (let i = 0; i < this.n; i++) {
        for (let k = 0; k < 3; k++) this.from[i * 3 + k] = positions[i * 3 + k] * 0.18 + (this.noise[(i + k * 977) % this.n] - 0.5) * 0.08;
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
    const { from, rest, delay, n, spring } = this;
    const xdot = spring.v / (1 - STAGGER);
    const inflight = new Uint8Array(n);
    const len = new Float32Array(n);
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
  position(i: number, point: Vector3) {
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
    const { data, texture } = this.tint;
    for (let i = 3; i < data.length; i += 4) data[i] = 0;
    indices.forEach((idx, k) => {
      data[idx * 4 + 3] = weights[k];
    });
    texture.needsUpdate = true;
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
    this.start.write(this.from, this.delay);
    this.target.write(this.rest);
    this.dirty = true;
  }
}
