import { formatParams, type Models } from './data';

const HIT_PX = 30; // screen px; the nearest dot within this wins, so a thumb never misses by a hair
const CLOSE_DELAY = 220;
const SVG = 'http://www.w3.org/2000/svg';

const pct = (v: number) => `${v * 100}%`;

// The model picker and family tree. Each model is one dot at its `pos` (close dots
// are models with similar representations). Dot size is log parameter count, colour
// is the family, and a faint line joins a family's members from small to large, so a
// model with no line is an outlier. Code models are squares, reasoning models rings.
// The map rests small in a corner and grows while the pointer is over it, or after a
// tap on a touch screen; picking is one click or tap on the grown map.
export class ModelMap {
  private plane = document.createElement('div');
  private links = document.createElementNS(SVG, 'svg');
  private pair = document.createElementNS(SVG, 'line');
  private head = document.createElement('div');
  private label = document.createElement('span');
  private chip = document.createElement('button');
  private caption = document.createElement('p');
  private ring = document.createElement('div');
  private ring2 = document.createElement('div');
  private dots: HTMLButtonElement[] = [];
  private lines = new Map<string, SVGLineElement[]>();
  private size: number[];
  private hot = -1;
  private current = -1;
  private partner = -1;
  private pending = false;
  private opened = false;
  private closeTimer = 0;
  private px: (m: Models['models'][number]) => [number, number];

  constructor(
    private root: HTMLElement,
    private data: Models,
    private onSelect: (i: number, instant: boolean) => void,
    private onPartner: (i: number, instant: boolean) => void,
    private onPrefetch: (i: number) => void,
  ) {
    const { models } = data;
    // Fit the models to the plane: one uniform scale, so distances keep their proportions.
    const xs = models.map((m) => m.pos[0]);
    const ys = models.map((m) => m.pos[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const half = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 || 1;
    this.px = (m) => [0.5 + (m.pos[0] - cx) / (2 * half), 0.5 - (m.pos[1] - cy) / (2 * half)];
    const lp = models.map((m) => Math.log(m.params));
    const lo = Math.min(...lp);
    const hi = Math.max(...lp);
    this.size = lp.map((v) => 6 + (8 * (v - lo)) / (hi - lo || 1));

    const families = [...new Set(models.map((m) => m.family))];
    this.head.className = 'hd';
    this.label.className = 'nm';
    this.chip.className = 'cmp';
    this.chip.type = 'button';
    this.chip.textContent = 'compare';
    this.chip.setAttribute('aria-pressed', 'false');
    this.chip.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setPending(!this.pending);
    });
    this.head.append(this.label, this.chip);

    this.plane.className = 'plane';
    this.links.setAttribute('class', 'links');
    this.pair.setAttribute('class', 'pair');
    // family links, small to large
    for (const fam of families) {
      const members = models
        .map((_, i) => i)
        .filter((i) => models[i].family === fam)
        .sort((a, b) => models[a].params - models[b].params);
      const els: SVGLineElement[] = [];
      for (let k = 1; k < members.length; k++) {
        const [x1, y1] = this.px(models[members[k - 1]]);
        const [x2, y2] = this.px(models[members[k]]);
        const l = document.createElementNS(SVG, 'line');
        l.setAttribute('x1', pct(x1));
        l.setAttribute('y1', pct(y1));
        l.setAttribute('x2', pct(x2));
        l.setAttribute('y2', pct(y2));
        l.style.stroke = this.hue(families.indexOf(fam), families.length);
        this.links.append(l);
        els.push(l);
      }
      this.lines.set(fam, els);
    }
    this.links.append(this.pair);
    this.ring.className = 'ring';
    this.ring2.className = 'ring two';
    this.plane.append(this.links, this.ring, this.ring2);

    models.forEach((m, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      const [x, y] = this.px(m);
      b.className = m.kind;
      b.style.left = pct(x);
      b.style.top = pct(y);
      b.style.setProperty('--d', `${this.size[i].toFixed(1)}px`);
      b.style.setProperty('--c', this.hue(families.indexOf(m.family), families.length));
      b.tabIndex = -1;
      b.setAttribute('aria-label', `${m.name}, ${m.lab}, ${formatParams(m.params)}`);
      b.addEventListener('click', (e) => {
        if (e.detail === 0) this.choose(i, true, e.shiftKey); // keyboard: no animation
      });
      this.dots.push(b);
      this.plane.append(b);
    });
    this.caption.className = 'cap';
    this.caption.textContent = `${models.length} models · closer = more alike`;
    root.append(this.head, this.plane, this.caption);

    root.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && this.open());
    root.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && this.setHot(this.nearest(e.clientX, e.clientY)));
    root.addEventListener('pointerdown', this.down);
    root.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.setHot(-1);
      this.closeSoon();
    });
    root.addEventListener('click', (e) => {
      if (e.detail === 0 || (e.target as HTMLElement).closest('.cmp')) return;
      if (!this.opened) return this.open(); // a first tap on the small map only grows it
      const i = this.nearest(e.clientX, e.clientY);
      if (i >= 0) this.choose(i, false, e.shiftKey);
    });
    // a tap anywhere else puts the map away
    document.addEventListener('pointerdown', (e) => {
      if (this.opened && !root.contains(e.target as Node)) this.close();
    });
    root.addEventListener('focusin', () => this.open());
    root.addEventListener('focusout', (e) => {
      if (!root.contains(e.relatedTarget as Node)) this.closeSoon();
    });
  }

  /** A sequential colour wheel; lightness is fixed so every family reads on the dark ground. */
  private hue(k: number, n: number): string {
    return `oklch(0.76 0.13 ${(25 + (k * 360) / n).toFixed(0)})`;
  }

  open(): void {
    clearTimeout(this.closeTimer);
    this.opened = true;
    this.root.classList.add('open');
    this.placeRings();
  }

  close(): void {
    clearTimeout(this.closeTimer);
    this.opened = false;
    this.root.classList.remove('open');
    this.setPending(false);
    this.setHot(-1);
  }

  private closeSoon(): void {
    clearTimeout(this.closeTimer);
    this.closeTimer = window.setTimeout(() => this.close(), CLOSE_DELAY);
  }

  get isOpen(): boolean {
    return this.opened;
  }

  setCurrent(i: number): void {
    this.current = i;
    this.dots.forEach((d, j) => {
      d.classList.toggle('cur', j === i);
      d.tabIndex = j === i ? 0 : -1;
    });
    this.placeRings();
    this.showLabel();
  }

  /** j < 0 leaves compare mode. */
  setPartner(j: number): void {
    this.partner = j;
    this.dots.forEach((d, k) => {
      d.classList.toggle('vs', k === j);
    });
    this.root.classList.toggle('comparing', j >= 0);
    this.setPending(false);
    this.placeRings();
  }

  setLoading(i: number, on: boolean): void {
    this.dots[i].classList.toggle('loading', on);
  }

  setPending(on: boolean): void {
    this.pending = on;
    this.chip.setAttribute('aria-pressed', String(on));
    this.chip.textContent = on ? 'choose second' : 'compare';
  }

  private choose(i: number, instant: boolean, second: boolean): void {
    if (this.pending || second) {
      this.setPending(false);
      if (i !== this.current) this.onPartner(i, instant);
    } else this.onSelect(i, instant);
    // on a touch screen the map goes back to its corner once a model is chosen
    if (!hoverQuery.matches) window.setTimeout(() => this.close(), 260);
  }

  /** The rings and the pair line are placed in plane percentages, so they follow any size. */
  private placeRings(): void {
    // Rings move by transform (the plane's layout size is constant; the map's growth is a scale on its parent).
    const w = this.plane.clientWidth;
    const h = this.plane.clientHeight;
    const place = (el: HTMLElement, i: number) => {
      el.hidden = i < 0;
      if (i < 0) return;
      const [x, y] = this.px(this.data.models[i]);
      el.style.transform = `translate(${x * w}px, ${y * h}px)`;
      el.style.setProperty('--r', `${this.size[i] + 12}px`);
    };
    place(this.ring, this.current);
    place(this.ring2, this.partner);
    const show = this.current >= 0 && this.partner >= 0;
    this.pair.style.opacity = show ? '1' : '0';
    if (show) {
      const [x1, y1] = this.px(this.data.models[this.current]);
      const [x2, y2] = this.px(this.data.models[this.partner]);
      this.pair.setAttribute('x1', pct(x1));
      this.pair.setAttribute('y1', pct(y1));
      this.pair.setAttribute('x2', pct(x2));
      this.pair.setAttribute('y2', pct(y2));
    }
  }

  private nearest(cx: number, cy: number): number {
    const r = this.plane.getBoundingClientRect();
    let best = -1;
    let bd = HIT_PX * HIT_PX;
    this.data.models.forEach((m, i) => {
      const [u, v] = this.px(m);
      const d = (r.left + u * r.width - cx) ** 2 + (r.top + v * r.height - cy) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  private down = (e: PointerEvent) => {
    if (!this.opened || (e.target as HTMLElement).closest('.cmp')) return;
    const i = this.nearest(e.clientX, e.clientY);
    if (i >= 0) this.onPrefetch(i);
    if (e.pointerType !== 'mouse') this.setHot(i);
  };

  private setHot(i: number): void {
    if (i === this.hot) return;
    if (this.hot >= 0) this.dots[this.hot].classList.remove('hot');
    this.hot = i;
    for (const [fam, els] of this.lines) {
      const on = i >= 0 && this.data.models[i].family === fam;
      for (const l of els) l.classList.toggle('on', on);
    }
    if (i >= 0) {
      this.dots[i].classList.add('hot');
      this.onPrefetch(i);
    }
    this.showLabel();
  }

  // The map's own header names the dot under the pointer, so nothing floats over the dots.
  private showLabel(): void {
    const i = this.hot >= 0 ? this.hot : this.current;
    const m = this.data.models[i];
    if (!m) return;
    this.label.classList.toggle('dim', this.hot < 0);
    this.label.replaceChildren(m.name, Object.assign(document.createElement('small'), { textContent: `${m.family} · ${m.lab} · ${formatParams(m.params)}` }));
  }

  get currentIndex(): number {
    return this.current;
  }
}

const hoverQuery = matchMedia('(hover: hover) and (pointer: fine)');
