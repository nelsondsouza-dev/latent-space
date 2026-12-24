// The opening. One timeline runs from 0 (the cloud alone) to 4 (the dots), and the scroll position is the only thing that
// moves it. Next and Back scroll the page for you, so both do exactly the same thing. A page slides over the cloud, each part
// of it turns and flies the cloud, and the edge between them can be dragged.
import { Cloud, cssColour, KINDS } from './cloud';
import { cloudModels, loadCloudMap } from './cloud-maps';
import { $, all, calm, clamp, el } from './core';
import { buildPiles, layoutPiles, markShownPin } from './piles';
import { data, findModel, nearOf, onSelection, selection, startWord } from './store';

/** How many screens of scrolling the timeline takes, with a rest at the end. */
const PARTS = 4.55;
const PLACES = ['sicily', 'teacher', 'quickly', 'apple', 'happiness', 'knife', 'running', 'london'];

const state = {
  cloud: null as Cloud | null,
  /** The models the cloud can show, and which of their maps have arrived. */
  models: [] as number[],
  maps: [] as Promise<void>[],
  ready: [] as boolean[],
  step: -1,
  /** Where the scroll position says the timeline is, and where it has got to. */
  at: 0,
  p: 0,
  /** The visitor has scrolled beyond the story. */
  past: false,
  split: null as number | null,
  startNear: undefined as number[][] | undefined,
  timer: 0,
  raf: 0,
  last: 0,
  ride: 0,
  goal: 0,
};

const narrow = () => innerWidth < 860;

function soft(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// how much of the stage the page covers: more at the last part on a phone, where the piles need the room
function cover(p = state.p): number {
  if (state.split !== null) return state.split;
  if (!narrow()) return 0.5;
  const most = soft(3, 3.6, p);
  if (innerHeight < 620) return 0.74 + most * 0.12;
  if (innerHeight < 780) return 0.63 + most * 0.21;
  return 0.56 + most * 0.28;
}

const shown = () => soft(0.08, 0.92, state.p);

// tell the cloud which part of the stage the page leaves it
function room(): void {
  if (!state.cloud) return;
  const q = shown();
  const c = cover() * q;
  const far = soft(1, 1.5, state.p);
  const mix = (a: number, b: number, k: number) => a + (b - a) * k;
  if (narrow()) state.cloud.room(0, mix(0.22, mix(0.02, mix(0.09, 0.055, soft(3, 4, state.p)), far), q), 1, mix(0.94, 1 - c, q));
  else state.cloud.room(mix(0.28, 0, q), mix(0.12, mix(0.34, 0.04, far), q), mix(1.03, 1 - c, q), mix(1, mix(1, 0.88, far), q));
}

// put the page and the words where this moment of the timeline says. Only transforms and opacity change here.
function pose(): void {
  const c = cover();
  const q = shown();
  const small = narrow();
  const stage = $('#sticky');
  const panel = $('#panel');
  const turnBar = $('.turn');
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (small) {
    panel.style.height = `${height * 0.9}px`;
    panel.style.width = '';
    panel.style.setProperty('--unseen', `${Math.max(0, height * (0.9 - c)).toFixed(0)}px`);
    panel.style.transform = `translateY(${(height * (1 - c * q)).toFixed(1)}px)`;
    turnBar.style.transform = `translateY(${((1 - q) * 90).toFixed(1)}px)`;
  } else {
    panel.style.height = '';
    panel.style.width = `${width * c}px`;
    panel.style.transform = `translateX(${(width * c * (1 - q)).toFixed(1)}px)`;
    turnBar.style.transform = `translateX(${(width * c * (1 - q)).toFixed(1)}px)`;
    turnBar.style.width = `${width * c}px`;
  }
  const title = $('.title');
  const cue = $('#cue');
  const grip = $('#grip');
  const lift = small ? soft(0.1, 0.6, state.p) : soft(1.05, 1.5, state.p);
  const k = small ? 1 : 1 - 0.22 * q;
  title.style.transform = `translateY(${(-40 * lift).toFixed(1)}px) scale(${k.toFixed(4)})`;
  title.style.opacity = String(1 - lift);
  cue.style.opacity = String(1 - soft(0.02, 0.3, state.p));
  cue.inert = state.p > 0.3;
  grip.style.opacity = String(q);
  grip.inert = q < 0.5;
  // each part of the page arrives from below, rests, and leaves upwards
  all('.leaf', panel).forEach((leaf, i) => {
    const d = state.p - (i + 1);
    const a = i === 0 ? soft(-0.6, -0.12, d) : soft(-0.56, -0.3, d);
    const b = i === 3 ? 0 : soft(0.3, 0.52, d);
    const opacity = a * (1 - b);
    leaf.style.opacity = String(opacity);
    leaf.style.visibility = opacity < 0.01 ? 'hidden' : 'visible';
    leaf.style.transform = calm.matches ? 'none' : `translateY(${((1 - a) * 44 - b * 36).toFixed(1)}px)`;
  });
  room();
}

/** The model whose map the cloud is showing. */
const shownModel = () => state.models[state.cloud?.map ?? 0];

function caption(): void {
  const model = shownModel();
  $('#cap-model').textContent = data.models[model].name;
  markShownPin(model, state.step === 4);
}

// light one word and the ten the current model keeps closest
function focusOn(word: string, near: number[][]): void {
  const cloud = state.cloud;
  const id = data.index.get(word);
  const friends = near[shownModel()];
  if (!cloud || id === undefined || !friends) return;
  cloud.look(id, friends);
  cloud.label([{ i: id, cls: 'me' }, ...friends.map((i) => ({ i }))], id);
  caption();
}

function piles(move: boolean, launch = false): void {
  const id = data.index.get(selection.word);
  let from: [number, number] | null = null;
  if (launch && state.cloud && id !== undefined) {
    const at = state.cloud.place(id);
    const sky = $('#sky').getBoundingClientRect();
    if (at) from = [at[0] + sky.left, at[1] + sky.top];
  }
  layoutPiles({ move, launch: from, height: cover() * $('#sticky').clientHeight - $('.turn').offsetHeight, narrow: narrow() });
  if (selection.groups.length) caption();
}

// Fetches one of the cloud's maps, once.
function loadSlot(slot: number): Promise<void> {
  state.maps[slot] ??= loadCloudMap(state.models[slot]).then(
    (map) => {
      state.cloud?.setMap(slot, map);
      state.ready[slot] = true;
    },
    () => {
      // forget the failure, so the next visit to this part tries again
      delete state.maps[slot];
    },
  );
  return state.maps[slot];
}

async function setStep(n: number): Promise<void> {
  const cloud = state.cloud;
  if (state.step === n || !cloud) return;
  const was = state.step;
  state.step = n;
  clearInterval(state.timer);
  $('#sticky').dataset.step = String(n);
  $('#panel').inert = n < 1;
  all('.leaf', $('#panel')).forEach((leaf, k) => {
    leaf.inert = k !== n - 1;
  });
  $('#next').textContent = n === 4 ? 'Carry on' : 'Next';
  $('#back').textContent = n === 1 ? 'Start again' : 'Back';
  const word = startWord();
  const id = data.index.get(word) ?? 0;
  // without the lists the cloud still turns and flies; only the lines from the word are missing
  state.startNear ??= await nearOf(id).catch(() => undefined);
  if (n === 3 && state.models.length > 1) await loadSlot(1);
  if (state.step !== n) return;
  const near = state.startNear ?? [];
  if (n === 0) {
    cloud.fly(0);
    cloud.look();
    cloud.label([]);
  }
  if (n === 1) {
    cloud.fly(0);
    cloud.look();
    cloud.label(
      PLACES.flatMap((place) => {
        const i = data.index.get(place);
        return i === undefined ? [] : [{ i }];
      }),
    );
    caption();
  }
  if (n === 2) {
    cloud.fly(0);
    focusOn(word, near);
  }
  if (n === 3) {
    if (state.ready[1]) cloud.fly(1);
    focusOn(word, near);
  }
  if (n === 4) {
    focusOn(selection.word, selection.near);
    const leaf = $('#leaf-piles');
    leaf.classList.add('launching');
    setTimeout(() => leaf.classList.remove('launching'), 2300);
    piles(true, was < 4);
    // two visits to this step can both have been waiting for the lists
    clearInterval(state.timer);
    if (!calm.matches)
      state.timer = window.setInterval(() => {
        if (!cloud.onScreen || document.hidden) return;
        const next = (cloud.map + 1) % state.models.length;
        if (!state.ready[next]) return;
        cloud.fly(next);
        focusOn(selection.word, selection.near);
      }, 6500);
  }
}

// the timeline: one part for every screen of scrolling
const span = () => $('#story').offsetHeight - $('#sticky').offsetHeight;
const stickyTop = () => Number.parseFloat(getComputedStyle($('#sticky')).top);
const want = () => clamp(((scrollY - $('#story').offsetTop + stickyTop()) / Math.max(span(), 1)) * PARTS, 0, 4);
const yOf = (n: number) => $('#story').offsetTop - stickyTop() + (span() * n) / PARTS;

function frame(time: number): void {
  state.raf = 0;
  const seconds = Math.min(0.05, (time - (state.last || time)) / 1000);
  state.last = time;
  const gap = state.at - state.p;
  state.p = calm.matches || Math.abs(gap) < 0.0006 ? state.at : state.p + gap * (1 - Math.exp(-Math.max(seconds, 0.008) * 14));
  pose();
  void setStep(clamp(Math.round(state.p + 0.06), 0, 4));
  if (state.p !== state.at) roll();
  else state.last = 0;
}

function roll(): void {
  state.raf ||= requestAnimationFrame(frame);
}

function onScroll(): void {
  if ($('[data-view=home]').hidden || !state.cloud) return;
  state.past = scrollY > yOf(PARTS);
  const p = want();
  if (p === state.at && p === state.p) return;
  state.at = p;
  roll();
}

// Next and Back: ride the page to the next stop. Touch the wheel or the screen and you have it back at once.
function rideTo(y: number, now: boolean): void {
  cancelAnimationFrame(state.ride);
  state.ride = 0;
  if (now || calm.matches) {
    scrollTo({ top: y, behavior: 'instant' });
    if (now) {
      state.p = state.at = want();
      roll();
    }
    return;
  }
  const start = scrollY;
  const distance = y - start;
  const began = performance.now();
  const duration = clamp(520 + Math.abs(distance) * 0.42, 600, 1100);
  const go = (time: number) => {
    const u = clamp((time - began) / duration, 0, 1);
    const e = u < 0.5 ? 8 * u ** 4 : 1 - (-2 * u + 2) ** 4 / 2;
    scrollTo({ top: start + distance * e, behavior: 'instant' });
    state.ride = u < 1 ? requestAnimationFrame(go) : 0;
  };
  go(began);
}

function setupRides(): void {
  for (const type of ['wheel', 'touchstart', 'pointerdown'])
    addEventListener(
      type,
      (event) => {
        if (state.ride && !(event.target instanceof Element && event.target.closest('.turn,#cue'))) {
          cancelAnimationFrame(state.ride);
          state.ride = 0;
        }
      },
      { passive: true },
    );
  const here = () => Math.round(state.ride ? state.goal : want());
  // a key press (detail 0) jumps rather than rides
  const press = (direction: number) => (event: MouseEvent) => {
    const n = here() + direction;
    state.goal = n;
    if (n > 4) rideTo($('#bridge').getBoundingClientRect().top + scrollY - stickyTop(), event.detail === 0);
    else rideTo(yOf(Math.max(n, 0)), event.detail === 0);
  };
  $('#next').onclick = press(1);
  $('#back').onclick = press(-1);
  $('#cue').onclick = (event) => {
    press(1)(event);
    // the button leaves with the opening, so a key press moves on to the one that takes over
    if (event.detail === 0) $('#next').focus({ preventScroll: true });
  };
}

// dragging the edge between the page and the cloud
function setupGrip(): void {
  const grip = $('#grip');
  const stage = $('#sticky');
  let drag: number | null = null;
  let offset = 0;
  const limits = (): [number, number] => (narrow() ? [0.2, 0.9] : [0.3, 0.78]);
  const share = (event: PointerEvent) => {
    const r = stage.getBoundingClientRect();
    return narrow() ? (r.bottom - event.clientY) / r.height : (r.right - event.clientX) / r.width;
  };
  const show = () => {
    pose();
    grip.setAttribute('aria-valuenow', String(Math.round(cover() * 100)));
    if (state.step === 4) requestAnimationFrame(() => piles(false));
  };
  const set = (value: number) => {
    const [a, b] = limits();
    state.split = value < a ? a - (a - value) * 0.25 : value > b ? b + (value - b) * 0.25 : value;
    show();
  };
  grip.addEventListener('pointerdown', (event) => {
    if (drag !== null) return;
    drag = event.pointerId;
    offset = share(event) - cover();
    grip.setPointerCapture(event.pointerId);
    stage.classList.add('dragging');
  });
  grip.addEventListener('pointermove', (event) => {
    if (drag === event.pointerId) set(share(event) - offset);
  });
  const release = (event: PointerEvent) => {
    if (drag !== event.pointerId) return;
    drag = null;
    stage.classList.remove('dragging');
    const [a, b] = limits();
    state.split = clamp(state.split ?? cover(), a, b);
    show();
  };
  grip.addEventListener('pointerup', release);
  grip.addEventListener('pointercancel', release);
  grip.onkeydown = (event) => {
    const step: Record<string, number> = { ArrowLeft: 0.05, ArrowUp: 0.05, ArrowRight: -0.05, ArrowDown: -0.05 };
    const d = step[event.key];
    if (!d) return;
    event.preventDefault();
    const [a, b] = limits();
    state.split = clamp(cover() + d, a, b);
    show();
  };
}

function setCover(): void {
  const grip = $('#grip');
  grip.setAttribute('aria-orientation', narrow() ? 'horizontal' : 'vertical');
  grip.setAttribute('aria-valuenow', String(Math.round(cover() * 100)));
  pose();
  if (state.step === 4) requestAnimationFrame(() => piles(false));
}

export function setupStory(): void {
  for (const kind of KINDS) {
    const swatch = el('i');
    swatch.style.background = cssColour(kind.colour);
    $('#kinds').append(el('li', {}, swatch, kind.name));
  }
  setupRides();
  setupGrip();
  onSelection(() => {
    if (state.step !== 4) return;
    focusOn(selection.word, selection.near);
    piles(true);
  });
}

/** Builds the cloud. Rejects when the first map cannot be loaded or drawn; the page then reads as plain text. */
export async function startStory(): Promise<void> {
  for (const leaf of all('.leaf', $('#panel'))) leaf.inert = true;
  $('#panel').inert = true;
  buildPiles();
  state.models = cloudModels();
  const first = await loadCloudMap(state.models[0] ?? findModel(''));
  state.cloud = new Cloud($('#sky'), first, state.models.length, { yaw: -0.4 });
  state.ready[0] = true;
  state.maps[0] = Promise.resolve();
  // the other maps follow quietly, so they are there before the story flies to them
  for (let slot = 1; slot < state.models.length; slot++) void loadSlot(slot);
  $('#sticky').classList.add('ready');
  caption();
  addEventListener('scroll', onScroll, { passive: true });
  state.at = state.p = want();
  setCover();
  void setStep(Math.round(state.p));
}

/** Picks the timeline up again when the visitor returns to the home page. */
export function resumeStory(): void {
  if (!state.cloud) return;
  state.at = state.p = want();
  setCover();
  void setStep(Math.round(state.p));
}

/** A new window width: the dragged edge goes back to its default, and the story, now longer or shorter, stays at the same part. */
export function resizeStory(): void {
  if (!state.cloud) return;
  state.split = null;
  setCover();
  if (state.at > 0 && !state.past) scrollTo({ top: yOf(state.at), behavior: 'instant' });
}
