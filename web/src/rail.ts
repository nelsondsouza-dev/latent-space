import { formatParams, type Model } from './data';

// Wait for the scroll to stop before acting when the browser has no scrollend event
// (Safari before 26.2). 100 ms is the quiet period Chrome's scrollend polyfill uses.
const QUIET_MS = 100;
const hasScrollEnd = 'onscrollend' in window;
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');

// The model rail: every model in one horizontal strip, scroll-snapped so one is always
// centred. The centred model is the current one. The page is told only once the scroll
// has settled, never for models scrolled past. `order` is the strip's left-to-right order
// as model indices.
export class Rail {
  private items: HTMLButtonElement[];
  private at = -1; // strip position of the model the page has, or has been told about
  private mid = -1; // strip position nearest the centre right now
  private timer = 0;
  private wheelTimer = 0;

  constructor(
    private root: HTMLElement,
    models: Model[],
    private order: number[],
    private onSettle: (model: number) => void,
    private onPass: (model: number) => void,
  ) {
    this.items = order.map((m, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.setAttribute('aria-label', `${models[m].name}, ${models[m].lab}, ${formatParams(models[m].params)}`);
      b.append(Object.assign(document.createElement('b'), { textContent: models[m].name }), Object.assign(document.createElement('small'), { textContent: `${models[m].lab} · ${formatParams(models[m].params)}` }));
      b.addEventListener('click', () => this.go(k, true));
      return b;
    });
    root.append(...this.items);
    root.addEventListener('scroll', this.scrolled, { passive: true });
    if (hasScrollEnd) root.addEventListener('scrollend', this.settle);
    addEventListener('resize', () => this.at >= 0 && this.jump(this.at));
  }

  /** The page chose this model (map, keys, link): bring it to the centre. */
  setCurrent(model: number, instant = false): void {
    const k = this.order.indexOf(model);
    if (k === this.at) return;
    this.mark(k);
    this.scrollTo(k, !instant);
    if (instant) this.scrolled();
    // keyboard focus follows the current model
    if (this.root.contains(document.activeElement)) this.items[k].focus({ preventScroll: true });
  }

  /** A sideways wheel or trackpad swipe elsewhere on the page moves the strip with it. */
  nudge(dx: number): void {
    this.root.classList.add('free'); // snapping off while the gesture runs
    this.root.scrollLeft += dx;
    clearTimeout(this.wheelTimer);
    this.wheelTimer = window.setTimeout(() => {
      this.root.classList.remove('free');
      this.scrollTo(this.mid, true);
      if (this.offset(this.mid) === 0) this.settle(); // already in place: no scroll, so no scrollend
    }, QUIET_MS);
  }

  private go(k: number, smooth: boolean): void {
    this.scrollTo(k, smooth);
    this.settleTo(k);
  }

  private offset(k: number): number {
    const b = this.items[k];
    return b.offsetLeft + b.offsetWidth / 2 - this.root.clientWidth / 2 - this.root.scrollLeft;
  }

  private scrollTo(k: number, smooth: boolean): void {
    this.root.scrollBy({ left: this.offset(k), behavior: smooth && !reducedQuery.matches ? 'smooth' : 'instant' });
  }

  private jump(k: number): void {
    this.scrollTo(k, false);
  }

  /** The strip position whose centre is nearest the middle of the strip. */
  private centred(): number {
    const c = this.root.scrollLeft + this.root.clientWidth / 2;
    let best = 0;
    let bd = Infinity;
    this.items.forEach((b, k) => {
      const d = Math.abs(b.offsetLeft + b.offsetWidth / 2 - c);
      if (d < bd) {
        bd = d;
        best = k;
      }
    });
    return best;
  }

  private scrolled = () => {
    const k = this.centred();
    if (k !== this.mid) {
      this.items[this.mid]?.classList.remove('mid');
      this.items[k].classList.add('mid');
      this.mid = k;
      this.onPass(this.order[k]);
    }
    if (!hasScrollEnd) {
      clearTimeout(this.timer);
      this.timer = window.setTimeout(this.settle, QUIET_MS);
    }
  };

  private settle = () => {
    if (this.root.classList.contains('free')) return; // a wheel gesture is still going
    this.settleTo(this.centred());
  };

  private settleTo(k: number): void {
    if (k === this.at) return;
    this.mark(k);
    this.onSettle(this.order[k]);
  }

  private mark(k: number): void {
    this.at = k;
    this.items.forEach((b, j) => {
      b.tabIndex = j === k ? 0 : -1;
      b.toggleAttribute('aria-current', j === k);
    });
  }
}
