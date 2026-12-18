import type { Orbit } from './camera';
import type { Cloud } from './cloud';
import { requireEl } from './dom';
import { Mat4, Vec3 } from './math';
import { centralPoints, makeCentral } from './pick';
import { NN } from './validate';

const LABEL_H = 18; // px, used for the smaller zoom labels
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
  private leaders = document.createElementNS(SVG, 'path');
  // Text scale can change while the same word is selected. Refresh geometry on
  // resize so camera frames never have to read layout between label moves.
  private sizes = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const el = target as HTMLElement;
      if (!this.trail.length) this.measure(el);
    }
  });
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
  private viewProj = new Mat4();
  private proj = new Vec3();
  private screen = { x: 0, y: 0 };
  private landmarks = requireEl('#landmarks');
  private pins = Array.from(this.landmarks.querySelectorAll('button'));

  showPairs(model: number, choose: (word: number) => void) {
    for (const pin of this.pins) {
      const id = Number(pin.value);
      pin.hidden = !this.words[id] || model < 0;
      if (pin.hidden) continue;
      requireEl('span', pin).textContent = pin.dataset.matches?.split(' ')[model] ?? '';
      pin.style.setProperty('--dot', this.cssColor(id));
      pin.onclick = () => choose(id);
    }
  }

  constructor(
    private words: string[],
    private cssColor: (word: number) => string,
    private cloud: Cloud,
    private orbit: Orbit,
    /** The word in focus, or -1: it is not hovered, and zoom labels give way to it. */
    private focused: () => number,
  ) {
    this.leaders.classList.add('leaders');
    this.lines.append(this.path, this.leaders);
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
      if (id < 0) return;
      this.near[i].el.dataset.step = String(i + 1);
      this.set(this.near[i], id, `${i + 1} · ${this.words[id]}`);
    });
  }

  private drawTrail(settled: boolean): void {
    const taken: number[][] = [];
    let path = '';
    let leaders = '';
    let join = false;
    const points = this.trail.map((id) => (id >= 0 && this.project(id) ? { ...this.screen } : null));
    for (const [i, id] of this.trail.entries()) {
      if (id < 0) {
        join = false;
        continue;
      }
      const label = this.near[i];
      label.el.classList.toggle('on', settled);
      const point = points[i];
      if (!settled || !point) {
        label.el.style.visibility = 'hidden';
        join = false;
        continue;
      }
      const { x, y } = point;
      const anchor = `${x.toFixed(1)} ${y.toFixed(1)}`;
      path += `${join ? 'L' : 'M'}${anchor}`;
      join = true;
      // Keep the gold path on the actual words. Move captions around the dots,
      // falling back to a numbered stop when there isn't room for the full word.
      const { el } = label;
      const full = Number(el.dataset.w);
      const fits = (a: number, b: number, w: number) =>
        !taken.some(([l, t, width]) => a < l + width + 2 && l < a + w + 2 && Math.abs(b - t) < 26) &&
        !points.some((p) => p && p.x > a - 5 && p.x < a + w + 5 && p.y > b - 5 && p.y < b + 29);
      let best = Infinity;
      let left = 0,
        top = 0,
        width = full;
      for (const w of [full, 24]) {
        if (best < 48) break;
        const anchors = [x + 8, x - w - 8, x - w / 2, ...taken.flatMap(([l, , size]) => [l - w - 3, l + size + 3])];
        for (let b = this.labelTop; b + 24 <= this.labelBottom; b += 26) {
          const dy = b + 12 - y;
          if (Math.abs(dy) >= best) continue;
          for (const a of anchors) {
            const l = Math.max(3, Math.min(a, innerWidth - w - 3));
            const distance = Math.hypot(Math.max(0, l + 12 - x, x - l - w + 12), dy);
            if (distance >= best || !fits(l, b, w)) continue;
            best = distance;
            left = l;
            top = b;
            width = w;
          }
        }
      }
      el.classList.toggle('compact', width !== full);
      el.style.visibility = Number.isFinite(best) ? 'visible' : 'hidden';
      el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      taken.push([left, top, width]);
      leaders += `M${anchor}L${Math.max(left + 12, Math.min(x, left + width - 12))} ${top + 12}`;
    }
    this.path.setAttribute('d', path);
    this.leaders.setAttribute('d', leaders);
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
    const overview = focusIdx < 0 && !tracing && this.orbit.overview;
    if (this.landmarks.hidden === overview) this.landmarks.hidden = !overview;
    if (overview) {
      for (const pin of this.pins) {
        if (pin.hidden) continue;
        this.project(Number(pin.value));
        pin.style.setProperty('--px', `${this.screen.x}px`);
        pin.style.setProperty('--py', `${this.screen.y}px`);
      }
    }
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
    if (cls === 'focus' || cls === 'near') this.sizes.observe(el);
    return { el, dot, text };
  }

  private measure(el: HTMLElement): void {
    el.dataset.w = String(el.offsetWidth);
    el.dataset.h = String(el.offsetHeight);
  }

  private set({ el, dot, text }: Label, idx: number, name = this.words[idx]): void {
    el.dataset.idx = String(idx);
    text.textContent = name;
    dot.style.background = this.cssColor(idx);
    this.measure(el);
    el.classList.add('on');
  }

  private clear({ el }: Label): void {
    el.dataset.idx = '-1';
    el.classList.remove('on', 'compact');
  }

  private clearNear(): void {
    for (const l of this.near) this.clear(l);
    this.leaders.removeAttribute('d');
    this.nearCount = 0;
  }

  private project(idx: number): boolean {
    this.cloud.position(idx, this.proj).project(this.orbit.camera);
    this.screen.x = (this.proj.x * 0.5 + 0.5) * innerWidth;
    this.screen.y = (0.5 - this.proj.y * 0.5) * innerHeight;
    return this.proj.z < 1 && Math.abs(this.proj.x) < 1.05 && Math.abs(this.proj.y) < 1.05;
  }

  /**
   * Put a label at a word's place on screen; false when the word is off screen. A label that would
   * land on one already placed (`taken`) stays hidden; its point is still lit and joined by its line.
   */
  private place({ el }: Label, idx: number, taken?: number[][]): boolean {
    const visible = this.project(idx);
    const { x, y } = this.screen;
    const width = Number(el.dataset.w) || 0;
    const height = Number(el.dataset.h);
    const right = innerWidth - width - 4;
    let left = Math.max(4, Math.min(x + 10 > right ? x - width - 10 : x + 10, right));
    let top = Math.max(2, Math.min(y - 28, innerHeight - 28));
    const clearAt = (a: number, b: number) => !taken?.some(([l, t, w, h]) => a < l + w + 2 && l < a + width + 2 && b < t + h + 2 && t < b + height + 2);
    if (taken && (innerWidth <= 540 || !clearAt(left, top))) {
      // Try each quadrant before hiding a crowded label. Keep the path anchored to the point.
      const place = [
        [Math.min(x + 10, right), top],
        [x - width - 10, top],
        [Math.min(x + 10, right), y + 6],
        [x - width - 10, y + 6],
      ].find(([a, b]) => a >= 2 && a + width <= innerWidth - 2 && b >= this.labelTop && b + height <= this.labelBottom && clearAt(a, b));
      if (!place) {
        el.style.visibility = 'hidden';
        return visible;
      }
      [left, top] = place;
    }
    el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    const clear = clearAt(left, top);
    if (visible && clear) taken?.push([left, top, width, height]);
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
    const slots = new Int32Array(list);
    const newlyAssigned: number[] = [];
    for (let k = 0; k < list; k++) {
      const idx = central.idx[k];
      let s = zoomIdx.indexOf(idx);
      if (s < 0) {
        s = zoomIdx.findIndex((w, t) => w < 0 && zoomFree[t] <= now);
        if (s >= 0) {
          zoomIdx[s] = idx;
          const { el, text } = this.zoom[s];
          el.dataset.idx = String(idx);
          text.textContent = this.words[idx];
          newlyAssigned.push(s);
        }
      }
      slots[k] = s;
    }
    for (let i = 0; i < newlyAssigned.length; i++) {
      const { el } = this.zoom[newlyAssigned[i]];
      el.dataset.w = String(el.offsetWidth);
    }
    const taken: number[][] = [];
    for (let k = 0; k < list; k++) {
      const s = slots[k];
      if (s < 0) continue;
      const { el } = this.zoom[s];
      const width = Number(el.dataset.w);
      const left = Math.min(central.x[k] + 8, innerWidth - width - 4);
      const top = central.y[k] - LABEL_H / 2;
      el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      const clear = !taken.some(([l, t, w]) => left < l + w && l < left + width && Math.abs(top - t) < LABEL_H);
      if (clear) taken.push([left, top, width]);
      el.classList.toggle('on', clear);
    }
  }
}
