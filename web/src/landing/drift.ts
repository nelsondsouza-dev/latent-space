// Open source: one word, two models. All the words glide from where one model keeps them to where another does. The chosen
// word crosses on an arc; a faint line trails every word whose ten closest words are completely different in the two models.
import type { DriftPair } from 'virtual:drift';
import { $, all, calm, clamp, el, pixelRatio } from './core';
import { createLayer, type Layer } from './drift-gl';
import { face, fit, position, type Vector } from './drift-math';
import { arc, createWires, type Point, type Wires } from './drift-wires';
import { count, data, loadMap } from './store';

const inOut = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);

/** The maps on screen and the camera that frames them. */
interface Shot {
  pair: DriftPair;
  from: Int16Array;
  to: Int16Array;
  base: Vector[];
  centre: Vector;
  span: Vector;
}

const state = {
  /** How far across the word is, 0 to 1. */
  t: 0,
  /** The automatic crossing: when it starts and how long it takes. */
  at: 0,
  duration: 0,
  /** How far the visitor has turned the view, and how fast it springs back. */
  turn: 0,
  speed: 0,
  drag: null as { id: number; x: number; turn: number } | null,
  visible: false,
  opened: false,
  raf: 0,
  last: 0,
  choice: 0,
  shot: null as Shot | null,
  barWidth: 0,
  percent: -1,
};

let pairs: DriftPair[] = [];
let layer: Layer | null = null;
let wires: Wires | null = null;

function kick(): void {
  state.raf ||= requestAnimationFrame(draw);
}

async function choose(n: number, quick: boolean): Promise<void> {
  const pair = pairs[n];
  const mine = ++state.choice;
  all('#d-pick li').forEach((item, i) => {
    item.firstElementChild?.setAttribute('aria-pressed', String(i === n));
  });
  const [from, to] = await Promise.all([loadMap(pair.a), loadMap(pair.b)]);
  if (mine !== state.choice) return;
  let id = 0;
  layer?.load(
    from,
    to,
    pair.ids.map((gap) => {
      id += gap;
      return id;
    }),
  );
  const { words, models } = data;
  $('#d-word').textContent = words[pair.w];
  $('#d-say').textContent = pair.say;
  $('#d-count').textContent =
    `Each thin line is a word whose ten closest words are completely different in these two models. There are ${count(pair.n)} of them.`;
  all('.d-cap').forEach((caption, i) => {
    caption.replaceChildren(
      el('b', { textContent: models[i ? pair.b : pair.a].name }),
      el('span', { textContent: (i ? pair.nb : pair.na).map((k) => words[k]).join(', ') }),
    );
  });
  $('#d-bar').setAttribute('aria-label', `${words[pair.w]}: move from ${models[pair.a].name} to ${models[pair.b].name}`);
  const p = position(from, pair.w);
  const q = position(to, pair.w);
  const step = q.map((v, i) => v - p[i]);
  const length = Math.hypot(...step) || 1;
  const base = face(
    from,
    step.map((v) => v / length),
  );
  state.shot = { pair, from, to, base, ...fit(from, base, p, q) };
  state.turn = state.speed = 0;
  $('.drift-view').classList.add('in');
  if (quick || calm.matches) {
    state.duration = 0;
    state.t = 1;
  } else {
    state.t = 0;
    state.at = performance.now() + 650;
    state.duration = 2100;
  }
  kick();
}

// move the automatic crossing on, and let a turned view spring back
function advance(now: number): void {
  const seconds = Math.min(0.05, (now - (state.last || now)) / 1000);
  state.last = now;
  if (state.duration) {
    const u = clamp((now - state.at) / state.duration, 0, 1);
    state.t = inOut(u);
    if (u === 1) state.duration = 0;
  }
  if (state.drag) return;
  state.speed += (-state.turn * 46 - state.speed * 12) * seconds;
  state.turn += state.speed * seconds;
  if (Math.abs(state.turn) + Math.abs(state.speed) < 0.0006) state.turn = state.speed = 0;
}

function draw(now: number): void {
  state.raf = 0;
  const shot = state.shot;
  if (!shot || !wires) return;
  advance(now);
  const { pair, from, to, base, centre, span } = shot;
  const view = $('.drift-view');
  const w = view.clientWidth;
  const h = view.clientHeight;
  const big = innerWidth >= 900;
  // the copy sits over the left of a wide screen, and the captions under the picture
  const left = big ? w * 0.31 : 0;
  const stage = w - left;
  const foot = big ? 218 : 196;
  const cx = left + stage / 2;
  const cy = (h - foot) * (big ? 0.5 : 0.52);
  const scale = 100;
  const zoom = Math.min((stage * (big ? 0.86 : 0.83)) / span[0], ((h - foot) * (big ? 0.86 : 0.9)) / span[1]) / scale;
  const yaw = state.turn + (calm.matches ? 0 : Math.sin(now / 5200) * 0.1);
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosRoll = Math.cos(0.1);
  const sinRoll = Math.sin(0.1);
  const [ex, ey, ez] = base;
  const rotation = [0, 1, 2].map((i) => {
    const x = cosYaw * ex[i] + sinYaw * ez[i];
    return [cosRoll * x - sinRoll * ey[i], sinRoll * x + cosRoll * ey[i], -sinYaw * ex[i] + cosYaw * ez[i]];
  });
  const { t } = state;
  layer?.draw({
    centre,
    rotation: rotation.flat(),
    view: [(2 * scale) / w, (2 * scale) / h, zoom, big ? (2 * left) / w - 1.05 : -9],
    origin: [(2 * cx) / w - 1, 1 - (2 * cy) / h],
    t,
    ratio: pixelRatio(),
    width: w,
    height: h,
  });
  const project = (p: Vector): Point => {
    const a = p.map((v, i) => v - centre[i]);
    const [x, y, z] = [0, 1, 2].map((j) => rotation[0][j] * a[0] + rotation[1][j] * a[1] + rotation[2][j] * a[2]);
    const s = (zoom * 4) / Math.max(4 - z, 0.4);
    return [cx + x * s * scale, cy - y * s * scale];
  };
  const a = project(position(from, pair.w));
  const b = project(position(to, pair.w));
  const neighbours = (map: Int16Array, words: number[], origin: Point) =>
    words.map((k) => {
      const far = Math.hypot(...position(map, k).map((v, j) => v - position(map, pair.w)[j])) > 0.34;
      return far ? origin : project(position(map, k));
    });

  const captions = all('.d-cap');
  const captionWidth = captions[0].offsetWidth;
  const edge = big ? left + captionWidth / 2 : captionWidth / 2 + 16;
  const gap = Math.max(0, captionWidth + (big ? 28 : 8) - (b[0] - a[0])) / 2;
  const at: [number, number] = [
    clamp(a[0] - gap, edge, w - captionWidth * 1.5 - 24),
    clamp(b[0] + gap, edge + captionWidth + (big ? 24 : 8), w - captionWidth / 2 - (big ? 30 : 16)),
  ];
  const floor = h - foot + 4;
  wires.draw({ a, b, t, nearA: neighbours(from, pair.na, a), nearB: neighbours(to, pair.nb, b), captions: at, floor });
  captions.forEach((caption, i) => {
    caption.style.transform = `translate(${(at[i] - captionWidth / 2).toFixed(1)}px,${floor + 8}px)`;
    caption.style.opacity = (0.5 + 0.5 * (i ? t : 1 - t * 0.35)).toFixed(3);
  });
  const flyer = $('#d-word');
  const flyerWidth = flyer.offsetWidth;
  const [mx, my] = arc(a, b, t).at;
  flyer.style.transform = `translate(${clamp(mx - flyerWidth / 2, 8 + left * 0.92, w - flyerWidth - 8).toFixed(1)}px,${(my - flyer.offsetHeight - 14).toFixed(1)}px)`;
  placeBar(pair, at[0], at[1] - at[0]);
  if (state.visible && (!calm.matches || state.duration || state.turn || state.drag)) kick();
  else state.last = 0;
}

// the slider runs from one caption to the other
function placeBar(pair: DriftPair, x: number, width: number): void {
  const bar = $<HTMLInputElement>('#d-bar');
  bar.style.transform = `translateX(${(x - 14).toFixed(1)}px)`;
  if (Math.abs(state.barWidth - width) > 0.4) {
    state.barWidth = width;
    bar.style.width = `${(width + 28).toFixed(1)}px`;
  }
  if (document.activeElement !== bar || state.duration) bar.value = String(state.t * 1000);
  const percent = Math.round(state.t * 100);
  if (state.percent === percent) return;
  state.percent = percent;
  bar.style.setProperty('--p', `${percent}%`);
  const { models } = data;
  const text = percent < 3 ? `In ${models[pair.a].name}` : percent > 97 ? `In ${models[pair.b].name}` : `${percent}% of the way`;
  bar.setAttribute('aria-valuetext', text);
}

function watchPointer(view: HTMLElement): void {
  view.addEventListener('pointerdown', (event) => {
    if (state.drag || event.button || (event.target instanceof Element && event.target.closest('input,button,a'))) return;
    state.drag = { id: event.pointerId, x: event.clientX, turn: state.turn };
    view.setPointerCapture(event.pointerId);
    kick();
  });
  view.addEventListener('pointermove', (event) => {
    const drag = state.drag;
    if (drag?.id !== event.pointerId) return;
    state.turn = 1.1 * Math.tanh((drag.turn + (event.clientX - drag.x) * 0.005) / 1.1);
    state.speed = 0;
    kick();
  });
  for (const type of ['pointerup', 'pointercancel'] as const)
    view.addEventListener(type, (event) => {
      if (state.drag?.id !== event.pointerId) return;
      state.drag = null;
      kick();
    });
}

// Hides the stage for a data set none of the pairs exist in. The page's own words stay.
function hideStage(): void {
  for (const part of all('.drift-view, #d-pick, #d-say, #d-count')) part.hidden = true;
}

async function open(): Promise<void> {
  const { default: built } = await import('virtual:drift');
  const known = data.models.length;
  pairs = built.filter((pair) => pair.a < known && pair.b < known && pair.w < data.words.length);
  if (!pairs.length) {
    hideStage();
    return;
  }
  wires ??= createWires();
  layer ??= createLayer($<HTMLCanvasElement>('canvas', $('.drift-view')));
  $('#d-pick').replaceChildren(
    ...pairs.map((pair, i) =>
      el(
        'li',
        {},
        el('button', { type: 'button', textContent: data.words[pair.w], onclick: (event: MouseEvent) => void choose(i, event.detail === 0).catch(failed) }),
      ),
    ),
  );
  await choose(0, false);
}

function failed(): void {
  $('#d-say').textContent = 'That map didn’t load. Pick a word to try again.';
}

export function setupDrift(): void {
  const view = $('.drift-view');
  const bar = $<HTMLInputElement>('#d-bar');
  bar.oninput = () => {
    state.duration = 0;
    state.t = Number(bar.value) / 1000;
    kick();
  };
  watchPointer(view);
  new IntersectionObserver(
    (entries) => {
      state.visible = entries[entries.length - 1].isIntersecting;
      if (!state.visible) return;
      if (state.opened) {
        kick();
        return;
      }
      state.opened = true;
      open().catch(() => {
        state.opened = false;
        failed();
      });
    },
    { threshold: 0.2 },
  ).observe(view);
  new ResizeObserver(() => {
    if (state.shot) kick();
  }).observe(view);
}
