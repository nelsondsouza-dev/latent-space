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
// Every move the page makes (a wheel or trackpad swipe, a click, the arrow keys, a chevron) runs on one critically
// damped spring that owns the strip's position until it rests on a model, so it feels the same in every browser and a
// new input only gives it a new goal: it keeps its position and velocity. A damped spring with this omega covers 99%
// of a one-item move in about 0.4 s. Touch scrolling stays native, with CSS snapping.
const GLIDE_OMEGA = 14;
const GLIDE_DONE_PX = 0.5;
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
  private frame = 0; // the spring is running
  private paintFrame = 0;
  // The wheel gesture the spring follows: where it began, how far it has travelled (with friction), its last step,
  // the goal that step gave the spring, whether its steps have begun to shrink (an inertial tail), and whether it has
  // gone quiet so the spring is settling on a model. A swipe that arrives before the spring rests continues it.
  private swipe: { from: number; sum: number; step: number; goal: number; tail: boolean; quiet: boolean } | null = null;
  // Its x is the strip's position plus the pull past an end, so one spring scrolls, rubber-bands and bounces back.
  private glider = new Spring(0, 0, GLIDE_OMEGA);
  private over = 0; // px the strip is pulled past an end, shown as a translation of every item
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
    this.userScroll = true;
    const max = this.targetLeft(this.items.length - 1);
    const width = this.root.clientWidth;
    const rubber = !reducedQuery.matches;
    let s = this.swipe;
    if (!s) {
      // A new gesture starts where the strip is, including a pull past an end that is still on its way back.
      s = { from: this.root.scrollLeft, sum: rubber ? -unrubberband(this.over, width) : 0, step: 0, goal: 0, tail: false, quiet: false };
    } else if (s.quiet) {
      // More input (a tail after a pause, another notch, another swipe) while the strip settles goes on from the model
      // it was settling on, keeping what it had already travelled past it in the new direction: three notches add up.
      // A tail that resumes after a pause (no bigger than its last step) keeps all of it, and its projection.
      const ahead = s.from + s.sum - s.goal;
      const fading = Math.sign(dx) === Math.sign(s.step) && Math.abs(dx * SWIPE_FRICTION) <= Math.abs(s.step);
      s = { ...s, from: s.goal, sum: fading || Math.sign(ahead) === Math.sign(dx) ? ahead : 0, quiet: false };
    }
    this.swipe = s;
    const limit = MAX_SWIPE_ITEMS * this.items[0].offsetWidth;
    const sum = Math.min(limit, Math.max(-limit, s.sum + dx * SWIPE_FRICTION));
    // The step as the input gave it (two equal deltas must make a ratio of exactly 1), unless the limit cut it.
    const step = Math.abs(s.sum + dx * SWIPE_FRICTION) > limit ? sum - s.sum : dx * SWIPE_FRICTION;
    s.sum = sum;
    const want = s.from + sum;
    const inside = Math.min(max, Math.max(0, want));
    // Past either end the strip follows by a shrinking share of the overshoot, and the rest of the gesture is resistance.
    let goal = inside + (rubber ? rubberband(want - inside, width) : 0);
    const r = step / s.step;
    const tail = s.tail && r >= 0;
    s.tail = tail;
    if (r === 0)
      goal = s.goal; // held at the gesture's limit: nothing new
    else if (r > 0 && Number.isFinite(r)) {
      // The same way as the last step, so the goal never steps back against the input.
      const ahead = (x: number, of: number) => (step > 0 ? Math.max(x, of) : Math.min(x, of));
      s.tail ||= r < 1 && rubber; // with reduced motion the strip only follows the input, then lands
      if (s.tail) {
        // In an inertial tail each step shrinks by a ratio r, so the tail will still travel step * r / (1 - r): head
        // for the model nearest where it will end, from wherever the strip has got to, rather than pass it and come
        // back. Steps are whole pixels and coalesced events arrive as spikes, so a step that does not shrink adds
        // nothing, and the estimate may only tip the choice between the two models either side of the strip.
        // Once the tail has chosen a model it only moves on from it, never back.
        const half = this.items[0].offsetWidth / 2;
        if (r < 1) goal = ahead(this.targetLeft(this.nearest(want + Math.min(half, Math.max(-half, (step * r) / (1 - r))))), this.glider.x);
        else goal = s.goal;
        if (tail) goal = ahead(goal, s.goal);
      } else goal = ahead(goal, s.goal);
    }
    if (step) s.step = step;
    s.goal = goal;
    this.moveTo(goal, true);
    clearTimeout(this.wheelTimer);
    this.wheelTimer = window.setTimeout(() => {
      s.quiet = true;
      s.goal = this.targetLeft(this.nearest(s.goal));
      this.moveTo(s.goal, true);
    }, QUIET_MS);
  }

  /** The strip's position as the spring sees it: the scroll offset plus the pull past an end. */
  private position(): number {
    return this.root.scrollLeft - this.over;
  }

  private render(x: number): void {
    const inside = Math.min(this.targetLeft(this.items.length - 1), Math.max(0, x));
    this.root.scrollLeft = inside;
    const over = inside - x;
    if (over !== this.over) {
      this.over = over;
      this.root.style.setProperty('--over', `${over.toFixed(2)}px`);
    }
  }

  /** Give the spring a new goal: at once, or from where the strip is now, keeping the velocity of a move under way. */
  private moveTo(x: number, animate: boolean): void {
    const spring = this.glider;
    this.root.classList.add('free'); // snapping off while the spring owns the strip
    if (!this.frame) {
      spring.x = this.position();
      spring.v = 0;
    }
    spring.goal = x;
    if (!animate) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      spring.x = x;
      spring.v = 0;
      this.render(x);
      this.rest();
      return;
    }
    if (this.frame) return;
    let last = performance.now();
    const step = (now: number) => {
      spring.step(Math.min((now - last) / 1000, 1 / 20));
      last = now;
      const resting = Math.abs(spring.x - spring.goal) <= GLIDE_DONE_PX && Math.abs(spring.v) <= 5;
      // With reduced motion only a wheel runs the spring, and the strip shows its goal at once: the spring still times
      // the gesture, so notches add up exactly as they do with motion.
      this.render(resting || reducedQuery.matches ? spring.goal : spring.x);
      this.frame = resting ? 0 : requestAnimationFrame(step);
      if (resting) this.rest();
    };
    this.frame = requestAnimationFrame(step);
  }

  /** The spring has reached its goal. Unless a swipe is still going, that goal is a model: hand the strip back. */
  private rest(): void {
    if (this.swipe && !this.swipe.quiet) return; // stay free until the swipe goes quiet
    this.swipe = null;
    // Snapping comes back only now, with the strip exactly on a model, so it has nothing to correct.
    this.root.classList.remove('free');
    this.settle();
  }

  private stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    clearTimeout(this.wheelTimer);
    this.swipe = null;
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
    // A programmatic move ends any wheel gesture; the spring keeps its velocity towards the new goal.
    clearTimeout(this.wheelTimer);
    this.swipe = null;
    this.moveTo(this.targetLeft(k), smooth && !reducedQuery.matches);
  }

  private beginScroll = () => {
    this.userScroll = true;
    if (this.frame || this.swipe) {
      // A finger takes over from the spring: native scrolling, with snapping, owns the strip from here.
      this.stop();
      this.render(this.root.scrollLeft);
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

  /** The strip position that is centred when the strip is scrolled to `left`. */
  private nearest(left: number): number {
    let best = 0;
    this.items.forEach((_, k) => {
      if (Math.abs(this.targetLeft(k) - left) < Math.abs(this.targetLeft(best) - left)) best = k;
    });
    return best;
  }

  private scrolled = () => {
    const k = this.nearest(this.root.scrollLeft);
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
    const k = this.nearest(this.root.scrollLeft);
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
