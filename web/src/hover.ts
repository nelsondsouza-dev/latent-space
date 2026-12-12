import { Matrix4 } from 'three/webgpu';
import type { Orbit } from './camera';
import type { Cloud } from './cloud';
import type { Labels } from './labels';
import { pickNearest } from './pick';

const RADIUS = { mouse: 16, touch: 30 }; // px; how far from a point the pointer may be and still pick it
const TAP_MOVE = 8; // px; a touch that moves farther is a drag
const TAP_MS = 350; // a touch held longer is not a tap
const hoverQuery = matchMedia('(hover: hover) and (pointer: fine)');

/** Pointer to word: a hovering mouse or a tap names the nearest point; `update` runs once per frame. */
export class Hover {
  private pointer = { x: 0, y: 0, inside: false, dirty: false };
  private down: { x: number; y: number; t: number } | null = null;
  private viewProj = new Matrix4();

  constructor(
    canvas: HTMLElement,
    private cloud: Cloud,
    private orbit: Orbit,
    private labels: Labels,
  ) {
    canvas.addEventListener('pointermove', (e) => {
      if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > TAP_MOVE) this.down = null;
      if (e.pointerType !== 'mouse' || !hoverQuery.matches) return;
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
      this.pointer.inside = true;
      this.pointer.dirty = true;
    });
    canvas.addEventListener('pointerleave', (e) => {
      // A finger leaves immediately after pointerup. Keep the word it just picked.
      if (e.pointerType !== 'mouse') return;
      this.pointer.inside = false;
      labels.hideHover();
    });
    // touch: a tap shows the nearest word, until the next tap or drag
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      this.pointer.inside = false;
      // A second contact cancels the tap for both fingers of a pinch.
      this.down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    });
    canvas.addEventListener('pointercancel', () => {
      this.down = null;
    });
    canvas.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse' || !this.down) return;
      const { x, y, t } = this.down;
      this.down = null;
      if (Math.hypot(e.clientX - x, e.clientY - y) > TAP_MOVE || performance.now() - t > TAP_MS) return;
      labels.setHover(this.pick(e.clientX, e.clientY, RADIUS.touch));
    });
  }

  /** Re-pick while the mouse is over the settled cloud and the pointer or camera moved. */
  update(settled: boolean): void {
    const { pointer } = this;
    if (pointer.inside && (pointer.dirty || this.orbit.moved) && !this.orbit.dragging && settled) {
      pointer.dirty = false;
      this.labels.setHover(this.pick(pointer.x, pointer.y, RADIUS.mouse));
    } else if (!settled && this.labels.hoverIdx >= 0) {
      this.labels.hideHover();
    }
  }

  private pick(x: number, y: number, radius: number): number {
    if (!this.cloud.settled) return -1;
    const { camera } = this.orbit;
    this.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    return pickNearest(this.cloud.rest, this.viewProj.elements, this.orbit.distance, x, y, innerWidth, innerHeight, radius);
  }
}
