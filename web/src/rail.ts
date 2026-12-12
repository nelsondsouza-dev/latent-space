import { formatParams, type Model } from './data';
import { wheelPixels } from './dom';
import { rubberband, unrubberband } from './rubber';
import { Spring } from './spring';

// Wait for the scroll to stop before acting when the browser has no scrollend event
// (Safari before 26.2). 100 ms is the quiet period Chrome's scrollend polyfill uses.
const QUIET_MS = 100;
// A sideways swipe over the canvas moves the strip by this share of the swipe. One item is 208 px wide
// (156 px on a phone), so a deliberate trackpad swipe of about 600 px, with its inertial tail, travels about
// one item and a hard flick of about 2500 px about four. A mouse wheel notch (100 px) is a third of an item.
const SWIPE_FRICTION = 0.35;
// However long the inertial tail runs, one gesture moves at most this many items.
const MAX_SWIPE_ITEMS = 4;
// Programmatic scrolls (a click, the arrow keys, a chevron, the end of a swipe) all glide on one critically damped
// spring, so they feel the same in every browser, start from wherever the strip is and can be taken over by a touch.
// A damped spring with this omega covers 99% of a one-item move in about 0.4 s.
const GLIDE_OMEGA = 14;
const GLIDE_DONE_PX = 0.5;
// The bounce back from an overscroll is the same kind of spring, a little softer.
const BOUNCE_OMEGA = 11;
// Without scroll-driven animations (CSS `animation-timeline`), the emphasis is written per item on scroll.
const scrollDriven = CSS.supports('animation-timeline: view()');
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
  private userScroll = false;
  private glideFrame = 0;
  private paintFrame = 0;
  private swipe = { from: 0, sum: 0, max: 0 }; // where the current wheel gesture began, how far it has travelled, the last scroll position
  private glider = new Spring(0, 0, GLIDE_OMEGA); // keeps its velocity when a glide is taken over by another
  private bouncer = new Spring(0, 0, BOUNCE_OMEGA);
  private over = 0; // px the strip is pulled past an end, shown as a translation of every item
  private bounceFrame = 0;
  private prev = this.chevron('Previous model', -1);
  private next = this.chevron('Next model', 1);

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
      const name = Object.assign(document.createElement('b'), { textContent: models[m].name });
      name.style.setProperty('--n', String(models[m].name.length)); // long names shrink to fit
      const label = document.createElement('span');
      label.append(name, Object.assign(document.createElement('small'), { textContent: `${models[m].lab} · ${formatParams(models[m].params)}` }));
      b.append(label);
      b.addEventListener('click', () => this.go(k, true));
      return b;
    });
    root.append(...this.items);
    root.after(this.prev, this.next);
    root.addEventListener('touchmove', this.beginScroll, { passive: true });
    // A sideways wheel or trackpad swipe on the strip itself goes the same way as one over the canvas, so it has the same
    // friction and rubber-band in every browser (and Safari's own bounce is not added on top). Touch scrolling stays native.
    root.addEventListener(
      'wheel',
      (e) => {
        if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
        e.preventDefault();
        this.nudge(wheelPixels(e, e.deltaX));
      },
      { passive: false },
    );
    root.addEventListener('scroll', this.scrolled, { passive: true });
    if (hasScrollEnd) root.addEventListener('scrollend', this.settle);
    if (!scrollDriven) root.addEventListener('scroll', this.schedulePaint, { passive: true });
    addEventListener('resize', () => {
      this.userScroll = false;
      if (this.at >= 0) this.scrollTo(this.at, false);
      this.schedulePaint();
    });
    if (!scrollDriven) this.schedulePaint();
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
    this.beginScroll();
    const root = this.root;
    const width = root.clientWidth;
    const rubber = !reducedQuery.matches;
    if (!root.classList.contains('free')) {
      // A new gesture: it starts where the strip is, including a bounce still on its way back.
      this.stopBounce();
      this.swipe = { from: root.scrollLeft, sum: rubber ? unrubberband(this.over, width) * -1 : 0, max: this.targetLeft(this.items.length - 1) };
    }
    root.classList.add('free'); // snapping off while the gesture runs
    const limit = MAX_SWIPE_ITEMS * this.items[0].offsetWidth;
    this.swipe.sum = Math.min(limit, Math.max(-limit, this.swipe.sum + dx * SWIPE_FRICTION));
    const want = this.swipe.from + this.swipe.sum;
    const inside = Math.min(this.swipe.max, Math.max(0, want));
    root.scrollLeft = inside;
    // Past either end the strip follows by a shrinking share of the overshoot, and the rest of the gesture is resistance.
    this.setOver(rubber ? -rubberband(want - inside, width) : 0);
    clearTimeout(this.wheelTimer);
    this.wheelTimer = window.setTimeout(() => {
      root.classList.remove('free');
      this.bounceBack();
      this.scrollTo(this.mid, true);
      if (this.targetLeft(this.mid) === this.root.scrollLeft) this.settle(); // already in place: no scroll, so no scrollend
    }, QUIET_MS);
  }

  private setOver(px: number): void {
    this.over = px;
    this.root.style.setProperty('--over', `${px.toFixed(2)}px`);
  }

  private stopBounce(): void {
    cancelAnimationFrame(this.bounceFrame);
    this.bounceFrame = 0;
  }

  /** Let go of an overscroll: the strip springs back to its end item. */
  private bounceBack(): void {
    if (this.over === 0) return;
    this.bouncer.x = this.over;
    this.bouncer.v = 0;
    this.bouncer.goal = 0;
    let last = performance.now();
    const step = (now: number) => {
      this.bouncer.step(Math.min((now - last) / 1000, 1 / 20));
      last = now;
      this.setOver(this.bouncer.x);
      this.bounceFrame = this.bouncer.settled ? 0 : requestAnimationFrame(step);
    };
    this.bounceFrame = requestAnimationFrame(step);
  }

  /** A faint arrow at one side of the strip: one model back or forward. The strip's own buttons already take the keyboard. */
  private chevron(label: string, dir: -1 | 1): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.className = `chev ${dir < 0 ? 'prev' : 'next'}`;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => {
      if (this.at >= 0 && this.items[this.at + dir]) this.go(this.at + dir, true);
    });
    return b;
  }

  private go(k: number, smooth: boolean): void {
    this.scrollTo(k, smooth);
    this.settleTo(k);
  }

  private targetLeft(k: number): number {
    // The first button is centred at scrollLeft 0. Subtract its inset to avoid half-pixel rounding.
    return this.items[k].offsetLeft - this.items[0].offsetLeft;
  }

  private scrollTo(k: number, smooth: boolean): void {
    this.glide(this.targetLeft(k), smooth && !reducedQuery.matches);
  }

  /** Move the strip to `left`: at once, or on a spring from where it is now. Snapping is off while it glides. */
  private glide(left: number, animate: boolean): void {
    const running = this.glideFrame !== 0;
    cancelAnimationFrame(this.glideFrame);
    this.glideFrame = 0;
    if (!animate) {
      this.root.classList.remove('free');
      this.root.scrollTo({ left, behavior: 'instant' });
      return;
    }
    // Taken over mid-glide, the spring keeps its position and velocity and only gets a new goal: no jump, no stop.
    const spring = this.glider;
    if (!running) {
      spring.x = this.root.scrollLeft;
      spring.v = 0;
    }
    spring.goal = left;
    this.root.classList.add('free');
    let last = performance.now();
    const step = (now: number) => {
      spring.step(Math.min((now - last) / 1000, 1 / 20));
      last = now;
      if (Math.abs(spring.x - left) > GLIDE_DONE_PX || Math.abs(spring.v) > 5) {
        this.root.scrollLeft = spring.x;
        this.glideFrame = requestAnimationFrame(step);
        return;
      }
      this.glideFrame = 0;
      this.root.classList.remove('free');
      this.root.scrollLeft = left;
      this.settle();
    };
    this.glideFrame = requestAnimationFrame(step);
  }

  private beginScroll = () => {
    this.userScroll = true;
    if (this.glideFrame) {
      cancelAnimationFrame(this.glideFrame);
      this.glideFrame = 0;
      this.root.classList.remove('free');
    }
  };

  private schedulePaint = () => {
    if (!this.paintFrame) this.paintFrame = requestAnimationFrame(this.paint);
  };

  /** The fallback emphasis: each visible item's distance from the strip's centre, in item widths, for the CSS to turn into opacity and scale. */
  private paint = () => {
    this.paintFrame = 0;
    const c = this.root.scrollLeft + this.root.clientWidth / 2;
    const w = this.items[0].offsetWidth;
    for (const b of this.items) b.style.setProperty('--d', Math.max(-3, Math.min(3, (b.offsetLeft + w / 2 - c) / w)).toFixed(3));
  };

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
    const k = this.centred();
    // Layout and programmatic scrolling also fire scrollend. Only gestures choose a new model.
    if (this.userScroll) this.settleTo(k);
    else if (this.at >= 0 && k !== this.at) this.scrollTo(this.at, false);
    this.userScroll = false;
  };

  private settleTo(k: number): void {
    if (k === this.at) return;
    this.mark(k);
    this.onSettle(this.order[k]);
  }

  private mark(k: number): void {
    this.userScroll = false;
    this.at = k;
    this.prev.hidden = k <= 0;
    this.next.hidden = k >= this.items.length - 1;
    this.items.forEach((b, j) => {
      b.tabIndex = j === k ? 0 : -1;
      b.toggleAttribute('aria-current', j === k);
    });
  }
}
