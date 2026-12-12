import { Matrix4, Vector3 } from 'three/webgpu';
import type { Orbit } from './camera';
import type { Cloud } from './cloud';
import { requireEl } from './dom';
import { centralPoints, makeCentral } from './pick';
import { NN } from './validate';

const LABEL_H = 18; // px; two labels closer than this in height may not overlap sideways
// Labels on zoom. A label is about ZOOM_CELL_W x LABEL_H px (measured mean label 64 px + an 8 px gap
// = 72). The central disc of radius min(w, h) / 4 holds area / cell labels side by side; when no
// more points than that land in it, they are sparse enough to name. The pool is the number of cells the
// disc holds on the smallest screen (a 390 px phone), and a fade-out takes ZOOM_FADE seconds, the length of
// the CSS transition, before its element is reused.
const ZOOM_CELL_W = 72;
const ZOOM_POOL = 18;
const ZOOM_FADE = 0.2;

const SVG = 'http://www.w3.org/2000/svg';

/** One label: its element and the two children that change. */
interface Label {
  el: HTMLElement;
  dot: HTMLElement;
  text: HTMLElement;
}

/**
 * Every word label on the page: the hovered word, the focused word with its neighbours (and the lines
 * joining them), and the names that appear on the points at the centre of the screen when zoomed in.
 * It owns the label elements; `update` places them once per frame.
 */
export class Labels {
  /** The hovered word, or -1. */
  hoverIdx = -1;
  private el = requireEl('#labels');
  private lines = requireEl<SVGElement>('#lines');
  private path = document.createElementNS(SVG, 'path');
  private hover = this.make();
  private focus = this.make('focus');
  private near = Array.from({ length: NN }, () => this.make('near'));
  private nearCount = 0;
  private trail: number[] = [];
  labelTop = 0;
  labelBottom = Infinity;
  private zoom = Array.from({ length: ZOOM_POOL }, () => this.make('zoom'));
  private zoomIdx = new Int32Array(ZOOM_POOL).fill(-1); // the word each element carries
  private zoomFree = new Float64Array(ZOOM_POOL); // when a fading element may be given a new word
  private zoomWas = false;
  private central = makeCentral(ZOOM_POOL);
  private viewProj = new Matrix4();
  private proj = new Vector3();
  private screen = { x: 0, y: 0 };

  constructor(
    private words: string[],
    private cssColor: (word: number) => string,
    private cloud: Cloud,
    private orbit: Orbit,
    /** The word in focus, or -1: it is not hovered, and zoom labels give way to it. */
    private focused: () => number,
  ) {
    this.lines.append(this.path);
    for (const l of [this.hover, this.focus, ...this.near]) this.clear(l);
  }

  hideHover(): void {
    this.hoverIdx = -1;
    this.cloud.setHover(-1);
    this.clear(this.hover);
  }

  setHover(idx: number): void {
    if (idx === this.hoverIdx) return;
    if (idx < 0 || idx === this.focused()) {
      this.hideHover();
      return;
    }
    this.hoverIdx = idx;
    this.cloud.setHover(idx);
    this.set(this.hover, idx);
  }

  /** Label the focused word; its neighbours' labels are cleared until `showNear`. */
  showFocus(idx: number): void {
    this.set(this.focus, idx);
    this.clearNear();
  }

  showNear(ids: number[]): void {
    this.near.forEach((l, k) => {
      if (k < ids.length) this.set(l, ids[k]);
      else this.clear(l);
    });
    this.nearCount = ids.length;
  }

  clearFocus(): void {
    this.clear(this.focus);
    this.clearNear();
  }

  /** Reuse the ten neighbour labels while tracing. A gap breaks the line. */
  trace(ids: number[]): void {
    this.clearNear();
    this.trail = ids;
    const found = ids.filter((id) => id >= 0);
    this.cloud.setFocus(
      found,
      found.map(() => 1),
    );
    ids.forEach((id, i) => {
      if (id >= 0) this.set(this.near[i], id, `${i + 1} · ${this.words[id]}`);
    });
  }

  private drawTrail(settled: boolean): void {
    const taken: number[][] = [];
    let path = '';
    let join = false;
    for (const [i, id] of this.trail.entries()) {
      if (id < 0) {
        join = false;
        continue;
      }
      const label = this.near[i];
      label.el.classList.toggle('on', settled);
      if (!settled || !this.place(label, id, taken)) {
        join = false;
        continue;
      }
      path += `${join ? 'L' : 'M'}${this.screen.x.toFixed(1)} ${this.screen.y.toFixed(1)}`;
      join = true;
    }
    this.path.setAttribute('d', path);
  }

  /** Place every visible label for this frame. The focus labels and lines wait for the morph to `settled`. */
  update(now: number, settled: boolean): void {
    const focusIdx = this.focused();
    if (this.hoverIdx >= 0) this.place(this.hover, this.hoverIdx);
    const showFocus = focusIdx >= 0 && settled;
    const tracing = this.trail.length > 0;
    this.lines.classList.toggle('on', settled && (tracing || (showFocus && this.nearCount > 0)));
    if (tracing) this.drawTrail(settled);
    else if (showFocus) {
      const taken: number[][] = [];
      const visible = this.place(this.focus, focusIdx, taken);
      const [fx, fy] = [this.screen.x, this.screen.y];
      this.focus.el.classList.add('on');
      let d = '';
      for (const near of this.near) {
        const idx = Number(near.el.dataset.idx);
        if (idx < 0) continue;
        if (this.place(near, idx, taken) && visible) d += `M${fx.toFixed(1)} ${fy.toFixed(1)}L${this.screen.x.toFixed(1)} ${this.screen.y.toFixed(1)}`;
        near.el.classList.add('on');
      }
      this.path.setAttribute('d', d);
    } else if (focusIdx >= 0) {
      for (const l of [this.focus, ...this.near]) l.el.classList.remove('on');
    }
    // Labels on zoom wait for the morph to settle, and give way to a focused word's own labels.
    const zoomOn = settled && focusIdx < 0 && !tracing;
    if (zoomOn !== this.zoomWas || (zoomOn && this.orbit.moved)) this.updateZoom(now, zoomOn);
    this.zoomWas = zoomOn;
  }

  private make(cls = ''): Label {
    const el = document.createElement('div');
    el.className = `label ${cls}`;
    const dot = document.createElement('i');
    const text = document.createElement('span');
    el.append(dot, text);
    this.el.append(el);
    return { el, dot, text };
  }

  private set({ el, dot, text }: Label, idx: number, name = this.words[idx]): void {
    el.dataset.idx = String(idx);
    text.textContent = name;
    dot.style.background = this.cssColor(idx);
    el.dataset.w = String(el.offsetWidth);
    el.classList.add('on');
  }

  private clear({ el }: Label): void {
    el.dataset.idx = '-1';
    el.classList.remove('on');
  }

  private clearNear(): void {
    for (const l of this.near) this.clear(l);
    this.nearCount = 0;
  }

  /**
   * Put a label at a word's place on screen; false when the word is off screen. A label that would
   * land on one already placed (`taken`) stays hidden; its point is still lit and joined by its line.
   */
  private place({ el }: Label, idx: number, taken?: number[][]): boolean {
    const { rest } = this.cloud;
    this.proj.set(rest[idx * 3], rest[idx * 3 + 1], rest[idx * 3 + 2]).project(this.orbit.camera);
    const visible = this.proj.z < 1 && Math.abs(this.proj.x) < 1.05 && Math.abs(this.proj.y) < 1.05;
    this.screen.x = (this.proj.x * 0.5 + 0.5) * innerWidth;
    this.screen.y = (0.5 - this.proj.y * 0.5) * innerHeight;
    const { x, y } = this.screen;
    const width = Number(el.dataset.w) || 0;
    let left = x + 10;
    let top = y - 28;
    const clearAt = (a: number, b: number) => !taken?.some(([l, t, w]) => a < l + w && l < a + width && Math.abs(b - t) < (this.trail.length ? 26 : LABEL_H));
    if (taken && (this.trail.length || innerWidth <= 540)) {
      // Try each quadrant before hiding a crowded label. Keep the path anchored to the point.
      const place = [
        [Math.min(left, innerWidth - width - 4), top],
        [x - width - 10, top],
        [Math.min(left, innerWidth - width - 4), y + 6],
        [x - width - 10, y + 6],
      ].find(([a, b]) => a >= 2 && a + width <= innerWidth - 2 && b >= this.labelTop && b + 26 <= this.labelBottom && clearAt(a, b));
      if (!place) {
        el.style.visibility = 'hidden';
        return visible;
      }
      [left, top] = place;
    }
    el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    const clear = clearAt(left, top);
    if (visible && clear) taken?.push([left, top, width]);
    el.style.visibility = visible && clear ? 'visible' : 'hidden';
    return visible;
  }

  /** Name the points nearest the screen centre while the view is close enough that they are sparse. */
  private updateZoom(now: number, active: boolean): void {
    const { central, zoomIdx, zoomFree } = this;
    let list = 0;
    if (active) {
      const { camera } = this.orbit;
      this.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.proj.set(...this.orbit.centre).project(camera);
      const [cx, cy] = [(this.proj.x * 0.5 + 0.5) * innerWidth, (0.5 - this.proj.y * 0.5) * innerHeight];
      const radius = Math.min(innerWidth, innerHeight) / 4;
      const inside = centralPoints(this.cloud.rest, this.viewProj.elements, cx, cy, innerWidth, innerHeight, radius, this.orbit.distance, central);
      if (inside <= (Math.PI * radius * radius) / (ZOOM_CELL_W * LABEL_H)) list = central.n;
    }
    // release words that left the list, then give the new ones a free element
    this.zoom.forEach(({ el }, s) => {
      if (zoomIdx[s] < 0 || (list > 0 && central.idx.subarray(0, list).includes(zoomIdx[s]))) return;
      zoomIdx[s] = -1;
      zoomFree[s] = now + ZOOM_FADE;
      el.classList.remove('on');
    });
    const taken: number[][] = [];
    for (let k = 0; k < list; k++) {
      const idx = central.idx[k];
      let s = zoomIdx.indexOf(idx);
      if (s < 0) {
        s = zoomIdx.findIndex((w, t) => w < 0 && zoomFree[t] <= now);
        if (s < 0) continue;
        zoomIdx[s] = idx;
        const { el, text } = this.zoom[s];
        text.textContent = this.words[idx];
        el.dataset.w = String(el.offsetWidth);
      }
      const { el } = this.zoom[s];
      const [left, top, width] = [central.x[k] + 8, central.y[k] - LABEL_H / 2, Number(el.dataset.w)];
      el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      const clear = !taken.some(([l, t, w]) => left < l + w && l < left + width && Math.abs(top - t) < LABEL_H);
      if (clear) taken.push([left, top, width]);
      el.classList.toggle('on', clear);
    }
  }
}
