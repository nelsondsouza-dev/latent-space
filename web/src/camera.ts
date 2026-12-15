import { PerspectiveCamera } from 'three/webgpu';
import { wheelPixels } from './dom';
import { Spring } from './spring';

export const FOV = 45;
const MIN_DIST = 0.35;
const MAX_DIST = 12;
const HOME_DIST = 2.45;
const IDLE_SPEED = 0.05; // rad/s
// Measured about the median (our orbit centre), the 28 default clouds
// reach 1.467 units. Leave room for the breathing motion and dot radius.
const CLOUD_RADIUS = 1.52;

// Orbit camera: drag with inertia, wheel and pinch zoom, slow idle turn that
// ends for good at the first touch. Focus moves are springs, so they can be
// redirected mid-flight without a jump.
export class Orbit {
  readonly camera = new PerspectiveCamera(FOV, 1, 0.05, 20);
  yaw = 0.6;
  pitch = 0.28;
  private yawV = 0;
  private pitchV = 0;
  private dist = new Spring(HOME_DIST, HOME_DIST, 7);
  private target = [new Spring(0, 0, 6), new Spring(0, 0, 6), new Spring(0, 0, 6)];
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private size = { w: 1, h: 1 };
  private shiftY = new Spring(0, 0, 7);
  private lastMove = 0;
  private idle = 0;
  idling: boolean;
  private home = HOME_DIST;
  private framed = HOME_DIST;
  private homing = true;
  private homeCentre: [number, number, number] = [0, 0, 0]; // what the camera looks at when no word is focused
  dragging = false;
  /** True on frames where the view changed. */
  moved = true;

  constructor(
    private el: HTMLElement,
    reducedMotion: boolean,
    private onTouch: () => void,
    private onSideways: (dx: number) => void,
  ) {
    this.idling = !reducedMotion;
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
    el.addEventListener('wheel', this.wheel, { passive: false });
  }

  get distance(): number {
    return this.dist.x;
  }
  get overview(): boolean {
    return this.distance >= this.framed * 0.95;
  }
  get centre(): [number, number, number] {
    return [this.target[0].x, this.target[1].x, this.target[2].x];
  }

  /** Where the camera is heading: the distance it will settle at. */
  get goalDistance(): number {
    return this.dist.goal;
  }

  /** Restore a shared view exactly, with no travel; a restored view does not drift. */
  setView(yaw: number, pitch: number, distance: number): void {
    this.yaw = yaw;
    this.pitch = clampPitch(pitch);
    this.yawV = this.pitchV = 0;
    this.idling = false;
    this.idle = 0;
    this.homing = false;
    this.dist.goal = this.dist.x = Math.min(MAX_DIST, Math.max(MIN_DIST, distance));
    this.dist.v = 0;
  }

  setReducedMotion(on: boolean): void {
    if (on) this.stopIdle();
  }

  stopIdle(): void {
    this.idling = false;
    this.idle = 0;
  }

  /** The cloud's bounding sphere must fit the width, so narrow screens back off. */
  setAspect(w: number, h: number): void {
    this.size = { w, h };
    this.camera.aspect = w / h;
    this.applyView();
    const focal = h / 2 / Math.tan((FOV * Math.PI) / 360);
    const fit = CLOUD_RADIUS / Math.sin(Math.atan(w / 2 / focal));
    this.home = Math.max(HOME_DIST, fit);
    if (this.homing) this.dist.goal = this.dist.x = this.framed = this.home;
  }

  /** Move the view centre to this y (CSS px) so the cloud sits in the space the UI leaves free. */
  setCentreY(y: number, instant = false, height = Infinity): void {
    // Back off between the trace controls on short screens. Keep a user's own zoom.
    if (this.homing && (this.dist.goal === this.framed || this.dist.goal === this.home)) {
      this.dist.goal = this.framed = Math.min(MAX_DIST, Math.max(this.home, (2.75 * this.size.h) / Math.max(1, height)));
      if (instant) {
        this.dist.x = this.dist.goal;
        this.dist.v = 0;
      }
    }
    this.shiftY.goal = y - this.size.h / 2;
    if (instant && !this.shiftY.settled) {
      this.shiftY.x = this.shiftY.goal;
      this.shiftY.v = 0;
      this.applyView();
    }
  }

  // Window offset: a positive y moves the picture up by that many pixels.
  private applyView(): void {
    const { w, h } = this.size;
    this.camera.setViewOffset(w, h, 0, -this.shiftY.x, w, h);
  }

  flyTo(p: [number, number, number] | null, distance = this.home, instant = false): void {
    this.homing = p === null;
    const to = p ?? this.homeCentre;
    for (let k = 0; k < 3; k++) this.target[k].goal = to[k];
    this.dist.goal = Math.min(MAX_DIST, Math.max(MIN_DIST, distance));
    if (instant) {
      for (const s of [...this.target, this.dist]) {
        s.x = s.goal;
        s.v = 0;
      }
    }
  }

  /** The point the home view looks at and turns about: the cloud's visual centre. Eases there unless `instant`. */
  setHomeCentre(c: [number, number, number], instant = false): void {
    this.homeCentre = c;
    if (this.homing) this.flyTo(null, this.dist.goal, instant);
  }

  /** Jump the focus goal along with a moving point without a restart. */
  follow(p: [number, number, number]): void {
    for (let k = 0; k < 3; k++) this.target[k].goal = p[k];
  }

  update(dt: number): void {
    if (!this.dragging) {
      if (this.idling) this.idle += (IDLE_SPEED - this.idle) * (1 - Math.exp(-dt * 1.2));
      this.yaw += (this.yawV + this.idle) * dt;
      this.pitch = clampPitch(this.pitch + this.pitchV * dt);
      const decay = Math.exp(-dt * 4.5);
      this.yawV *= decay;
      this.pitchV *= decay;
      if (Math.abs(this.yawV) < 1e-3) this.yawV = 0;
      if (Math.abs(this.pitchV) < 1e-3) this.pitchV = 0;
    }
    this.dist.step(dt);
    if (!this.shiftY.settled) {
      this.shiftY.step(dt);
      this.applyView();
    }
    for (const s of this.target) s.step(dt);

    const c = this.camera;
    const r = this.dist.x;
    const t = this.centre;
    c.position.set(t[0] + r * Math.cos(this.pitch) * Math.sin(this.yaw), t[1] + r * Math.sin(this.pitch), t[2] + r * Math.cos(this.pitch) * Math.cos(this.yaw));
    c.lookAt(t[0], t[1], t[2]);
    c.updateMatrixWorld();
    this.moved =
      this.idling || this.dragging || this.yawV !== 0 || this.pitchV !== 0 || !this.dist.settled || !this.shiftY.settled || this.target.some((s) => !s.settled);
  }

  private touch(): void {
    this.stopIdle();
    this.onTouch();
  }

  private down = (e: PointerEvent) => {
    this.el.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.touch();
    this.yawV = 0;
    this.pitchV = 0;
    this.dragging = true;
    if (this.pointers.size === 2) this.pinch = this.spread();
  };

  private move = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pointers.size >= 2) {
      const s = this.spread();
      if (this.pinch > 0 && s > 0) this.zoomBy(this.pinch / s);
      this.pinch = s;
      return;
    }
    const k = 5.2 / Math.max(this.el.clientHeight, 300);
    this.yaw -= dx * k;
    this.pitch = clampPitch(this.pitch + dy * k);
    const now = performance.now();
    const dt = Math.max((now - this.lastMove) / 1000, 0.004);
    this.lastMove = now;
    // velocity of the last few moves, smoothed, becomes the release inertia
    this.yawV = clampSpin(this.yawV + (-(dx * k) / dt - this.yawV) * 0.4);
    this.pitchV = clampSpin(this.pitchV + ((dy * k) / dt - this.pitchV) * 0.4);
  };

  private up = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) {
      this.dragging = false;
      if (performance.now() - this.lastMove > 90) {
        this.yawV = 0;
        this.pitchV = 0;
      }
    } else if (this.pointers.size === 1) {
      this.yawV = 0;
      this.pitchV = 0;
    }
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    // a sideways swipe changes model; the camera is left alone
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return this.onSideways(wheelPixels(e, e.deltaX));
    this.touch();
    this.zoomBy(Math.exp(wheelPixels(e, e.deltaY) * (e.ctrlKey ? 0.01 : 0.0013)));
  };

  private zoomBy(factor: number): void {
    this.dist.goal = Math.min(MAX_DIST, Math.max(MIN_DIST, this.dist.goal * factor));
  }

  private spread(): number {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
}

function clampPitch(p: number): number {
  return Math.min(1.45, Math.max(-1.45, p));
}

function clampSpin(v: number): number {
  return Math.min(6, Math.max(-6, v));
}
