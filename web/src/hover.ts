import { Matrix4 } from 'three/webgpu';
import type { Orbit } from './camera';
import type { Cloud } from './cloud';
import type { Labels } from './labels';
import { pickNearest } from './pick';

const RADIUS = { mouse: 16, touch: 30 }; // px; how far from a point the pointer may be and still pick it
const TAP_MOVE = 8; // px; a pointer that moves farther is a drag
const TAP_MS = 350; // a press held longer is not a tap
const hoverQuery = matchMedia('(hover: hover) and (pointer: fine)');

/** Pointer to word: hover previews a word. A click or tap selects the word under the initial press. */
export class Hover {
  private pointer = { x: 0, y: 0, inside: false, dirty: false };
  private down: { x: number; y: number; t: number; word: number } | null = null;
  private viewProj = new Matrix4();

  constructor(
    space: HTMLElement,
    private cloud: Cloud,
    private orbit: Orbit,
    private labels: Labels,
    selectWord: (word: number) => void,
  ) {
    space.addEventListener('pointermove', (e) => {
      if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > TAP_MOVE) this.down = null;
      if (e.pointerType !== 'mouse' || !hoverQuery.matches) return;
      // Let the label under the pointer take priority over dots behind it.
      const label = (e.target as HTMLElement).dataset.idx;
      this.pointer.inside = label === undefined;
      if (label !== undefined) {
        if (Number(label) !== labels.hoverIdx) labels.hideHover();
        return;
      }
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
      this.pointer.dirty = true;
    });
    space.addEventListener('pointerleave', (e) => {
      // Keep a touch preview in sentence trace after finger lift.
      if (e.pointerType !== 'mouse') return;
      this.pointer.inside = false;
      labels.hideHover();
    });
    // Capture before Orbit clears the hover label and starts rotating the view.
    space.addEventListener(
      'pointerdown',
      (e) => {
        this.pointer.inside = false;
        this.down = null;
        if (!e.isPrimary || e.button !== 0 || !this.cloud.settled) return;
        const x = e.clientX;
        const y = e.clientY;
        const label = (e.target as HTMLElement).dataset.idx;
        const word = label === undefined ? this.pick(x, y, e.pointerType === 'mouse' ? RADIUS.mouse : RADIUS.touch) : Number(label);
        if (word >= 0) this.down = { x, y, word, t: performance.now() };
      },
      true,
    );
    space.addEventListener('pointercancel', () => {
      this.down = null;
    });
    space.addEventListener('pointerup', (e) => {
      if (!this.down) return;
      const { x, y, t, word } = this.down;
      this.down = null;
      if (Math.hypot(e.clientX - x, e.clientY - y) > TAP_MOVE || performance.now() - t > TAP_MS) return;
      this.pointer.inside = false;
      if (this.cloud.settled) selectWord(word);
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
