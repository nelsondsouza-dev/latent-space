import type { Model } from './data';
import { requireEl, wheelPixels } from './dom';
import { rubberband } from './rubber';
import { Spring } from './spring';

// The same travel as the Explorer rail: a deliberate trackpad swipe, inertial tail included, is about 600 px and moves
// one model; a hard flick moves at most four. A mouse notch or any short gesture still moves one.
const PX_PER_ROW = 600;
const MAX_ROWS = 4;
// A wheel gesture has ended once no event arrives for this long (the quiet period of Chrome's scrollend polyfill).
const QUIET_MS = 100;
// The rail's glide spring: a one-row move settles in about 0.4 s and keeps its velocity when taken over.
const OMEGA = 14;
// A released flick is aimed where it would have coasted to at UIScrollView's normal deceleration rate, 0.998 per ms:
// velocity (rows per second) times this many seconds.
const COAST = 0.998 / (1 - 0.998) / 1000;
// Release velocity is measured over the last 100 ms of the drag; a finger held still releases with none.
const VELOCITY_MS = 100;
// Inertia only decays (momentum-scroll's defaults): deltas rising this many times in a row, or rising at all after
// this long a pause, are a new swipe during the tail of the last one.
const RISES = 4;
const PAUSE_MS = 140;

/** A wheel gesture: direction, travel, its largest and latest delta, how often in a row the delta rose, and when. */
export type Swipe = { dir: number; sum: number; peak: number; size: number; rises: number; t: number; done: boolean };

/**
 * Feed one wheel delta (px) at time `t` (ms). Returns the gesture it belongs to: `swipe` itself when it continues it,
 * a new gesture when it starts one, or null when it is the inertial tail of a gesture that was already counted.
 * A mouse notch is as large as the largest delta so far, so a notch after a counted gesture starts the next one.
 */
export function feed(swipe: Swipe | undefined, d: number, t: number): Swipe | null {
  const dir = Math.sign(d);
  const size = Math.abs(d);
  if (swipe?.dir === dir) {
    const rising = size > swipe.size;
    swipe.rises = rising ? swipe.rises + 1 : 0;
    const fresh = swipe.done && (size >= swipe.peak || swipe.rises >= RISES || (rising && t - swipe.t > PAUSE_MS));
    swipe.size = size;
    swipe.t = t;
    if (!fresh) {
      if (swipe.done) return null;
      swipe.sum += size;
      swipe.peak = Math.max(swipe.peak, size);
      return swipe;
    }
  }
  return { dir, sum: size, peak: size, size, rises: 0, t, done: false };
}

/** Rows a finished wheel gesture moves: at least one, at most MAX_ROWS. */
export function swipeRows(sum: number): number {
  return Math.max(1, Math.min(MAX_ROWS, Math.round(sum / PX_PER_ROW)));
}

/**
 * One owner moves the wheel: a spring in row units, drawn as a transform. Wheel, touch, keys and clicks only set its
 * goal (or, under a finger, its position), so any input takes over from wherever it is, at the speed it has.
 * The page is told once, when the wheel comes to rest on a new row.
 */
export function modelWheel(models: Model[], select: (index: number, current: () => boolean) => Promise<boolean>) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const wheel = requireEl('#wheel');
  const sound = requireEl<HTMLButtonElement>('#ticks');
  const status = requireEl('#switch-error');
  let audio: AudioContext | undefined;
  sound.hidden = !window.AudioContext;
  try {
    if (localStorage.getItem('journey:muted')) sound.setAttribute('aria-pressed', 'false');
  } catch {
    /* Storage is optional. */
  }

  function unlock() {
    if (sound.hidden || sound.getAttribute('aria-pressed') !== 'true') return;
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') void audio.resume().catch(() => {});
    } catch {
      sound.hidden = true;
    }
  }
  function tick() {
    if (!audio || sound.getAttribute('aria-pressed') !== 'true') return;
    const t = audio.currentTime;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = 'triangle';
    tone.frequency.setValueAtTime(2200, t);
    tone.frequency.exponentialRampToValueAtTime(750, t + 0.016);
    volume.gain.setValueAtTime(0.085, t);
    volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
    tone.connect(volume).connect(audio.destination);
    tone.start(t);
    tone.stop(t + 0.03);
  }
  sound.onclick = () => {
    const on = sound.getAttribute('aria-pressed') !== 'true';
    sound.setAttribute('aria-pressed', String(on));
    try {
      localStorage.setItem('journey:muted', on ? '' : '1');
    } catch {
      /* Keep the setting for this page. */
    }
    unlock();
    tick();
  };

  const last = models.length - 1;
  const spring = new Spring(0, 0, OMEGA);
  let active = 0;
  let row = -1;
  let revision = 0;
  let user = false; // the wheel is moving or waiting because of the player, not the page
  let quiet = true; // the rows it passes do not tick: the keys or the page moved it
  let frame = 0;
  let then = 0;
  let swipe: Swipe | undefined;
  let from = 0; // the row the wheel gesture started from
  let timer = 0; // commits a wheel gesture, or settles after the keys stop
  // A finger on the wheel: where it went down, when it last moved, and where it was about VELOCITY_MS before that,
  // from which the release velocity is measured.
  let drag: { id: number; y: number; from: number; last: number; t: number; x: number } | undefined;

  const track = document.createElement('div');
  const options = models.map((model, i) => {
    const option = document.createElement('div');
    option.id = `wheel-${i}`;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-label', `${model.name}, layer ${model.layer}`);
    const name = document.createElement('span');
    name.textContent = model.name;
    option.append(name);
    // The browser sends a click only for a tap, not after a drag.
    option.onclick = () => {
      input();
      glide(i);
    };
    return option;
  });
  track.append(...options);
  wheel.replaceChildren(track);

  const clamp = (x: number) => Math.max(0, Math.min(last, x));
  function mark(i: number) {
    if (i === row) return;
    options[row]?.removeAttribute('aria-selected');
    row = i;
    options[i].setAttribute('aria-selected', 'true');
    wheel.setAttribute('aria-activedescendant', options[i].id);
    if (!quiet) tick();
  }
  /** Draw the spring: past either end the list follows by a shrinking share of the overshoot. */
  function render() {
    const height = options[0].offsetHeight;
    const inside = clamp(spring.x);
    const over = reduced.matches ? 0 : rubberband((spring.x - inside) * height, wheel.clientHeight);
    track.style.transform = `translateY(${-inside * height - over}px)`;
    mark(Math.round(inside));
  }
  function step(now: number) {
    if (!drag) spring.step(Math.min((now - then) / 1000, 1 / 20));
    then = now;
    render();
    if (drag || (swipe && !swipe.done) || !spring.settled) frame = requestAnimationFrame(step);
    else {
      frame = 0;
      settle();
    }
  }
  function run() {
    if (reduced.matches && !drag) {
      spring.x = spring.goal;
      spring.v = 0;
    }
    if (frame) return;
    then = performance.now();
    frame = requestAnimationFrame(step);
  }
  function glide(goal: number) {
    spring.goal = goal;
    run();
  }
  /** Every input makes an unfinished model load stale. */
  function input() {
    revision++;
    user = true;
    quiet = false;
    status.textContent = '';
    clearTimeout(timer);
    unlock();
  }
  async function settle() {
    user = false;
    if (row === active) return;
    const id = revision;
    const current = () => revision === id;
    status.textContent = 'Loading models…';
    if (!(await select(row, current)) && current()) {
      sync(active);
      status.textContent = 'Models unavailable. Scroll to retry.';
    }
  }
  /** The page's model changed (a load finished, Back, a hint, Undo). The wheel turns to it unless the player is turning it. */
  function sync(index: number) {
    active = index;
    status.textContent = '';
    if (user) return;
    revision++;
    quiet = true;
    if (row < 0) spring.x = index;
    glide(index);
  }

  function commit() {
    clearTimeout(timer);
    if (!swipe || swipe.done) return;
    swipe.done = true;
    glide(clamp(from + swipe.dir * swipeRows(swipe.sum)));
  }
  wheel.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      e.preventDefault();
      const next = feed(swipe, wheelPixels(e, e.deltaY), e.timeStamp);
      if (!next) return;
      if (next !== swipe) {
        commit();
        input();
        from = Math.round(spring.goal);
        swipe = next;
      }
      clearTimeout(timer);
      timer = setTimeout(commit, QUIET_MS);
      // While the fingers move, the wheel leans toward where the gesture is heading, past an end too.
      // With reduced motion it only steps, once the gesture is counted.
      if (reduced.matches) return;
      spring.goal = from + next.dir * Math.min(next.sum / PX_PER_ROW, MAX_ROWS);
      run();
    },
    { passive: false },
  );

  wheel.onpointerdown = (e) => {
    if (e.pointerType === 'mouse' || drag) return;
    input();
    commit();
    swipe = undefined;
    wheel.setPointerCapture(e.pointerId);
    // A finger on a moving wheel stops it where it is.
    spring.v = 0;
    spring.goal = spring.x;
    drag = { id: e.pointerId, y: e.clientY, from: spring.x, last: e.timeStamp, t: e.timeStamp, x: spring.x };
    run();
  };
  wheel.onpointermove = (e) => {
    if (e.pointerId !== drag?.id) return;
    // The list follows the finger 1:1.
    let x = drag.from + (drag.y - e.clientY) / options[0].offsetHeight;
    if (reduced.matches) x = clamp(x);
    if (e.timeStamp - drag.t > VELOCITY_MS) {
      drag.t = drag.last;
      drag.x = spring.x;
    }
    drag.last = e.timeStamp;
    spring.x = spring.goal = x;
  };
  wheel.onpointerup = wheel.onpointercancel = (e) => {
    if (e.pointerId !== drag?.id) return;
    // Rows per second over the drag's recent movement; none if the finger rested before lifting.
    const v = e.timeStamp - drag.last > VELOCITY_MS ? 0 : ((spring.x - drag.x) / (drag.last - drag.t || 1)) * 1000;
    drag = undefined;
    // Aim where the flick would have coasted, at most a few rows on, and spring there with the finger's speed.
    spring.v = v;
    glide(clamp(Math.round(spring.x + Math.max(-MAX_ROWS, Math.min(MAX_ROWS, v * COAST)))));
  };

  wheel.onkeydown = (e) => {
    const at = Math.round(spring.goal);
    const next: Record<string, number> = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: last };
    if (!(e.key in next)) return;
    e.preventDefault();
    commit();
    input();
    quiet = true;
    cancelAnimationFrame(frame);
    frame = 0;
    // Keys move at once; the page is told once they stop.
    spring.goal = spring.x = clamp(next[e.key]);
    spring.v = 0;
    render();
    timer = setTimeout(settle, QUIET_MS);
  };
  return sync;
}
