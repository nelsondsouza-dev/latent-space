import './style.css';
import { Matrix4, Scene, Vector3, WebGPURenderer } from 'three/webgpu';
import { Cloud } from './cloud';
import { FOV, Orbit } from './camera';
import { loadIndex, loadNeighbours, loadPositions, NN } from './data';
import { ModelMap } from './map';
import { categoryColors } from './palette';
import { pickNearest } from './pick';
import { Rail } from './rail';
import { WordCard } from './card';
import { topMovers, type Mover } from './compare';
import { ComparePanel } from './panel';
import { readView, writeView } from './url';

// The camera frames this many of a word's true neighbours (8 of 10, nearest first).
const FRAME_COUNT = 8;
const LABEL_H = 18; // px; two labels closer than this in height may not overlap sideways
const FRAME_MARGIN = 1.15; // room around the farthest of them, for their labels
const HOVER_RADIUS = { mouse: 16, touch: 30 };
const FIRST_MODEL = 0;
const MOVERS = 7;
const URL_DELAY = 250;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
const hoverQuery = matchMedia('(hover: hover) and (pointer: fine)');

async function main(): Promise<void> {
  const canvas = $<HTMLCanvasElement>('gl');
  // Fetch starts now; the renderer initialises while the bytes travel.
  const indexP = loadIndex();
  const renderer = new WebGPURenderer({
    canvas,
    antialias: false,
    alpha: true,
    forceWebGL: new URLSearchParams(location.search).has('webgl'),
  });
  try {
    await renderer.init();
  } catch {
    $('fail').hidden = false;
    document.querySelector('.seo')?.classList.add('show');
    $('boot').remove();
    return;
  }
  renderer.setClearColor(0x000000, 0);
  const { words, models } = await indexP;
  const view = readView();
  const byId = (id: string | null) => models.models.findIndex((m) => m.id === id);
  const start = Math.max(byId(view.m), FIRST_MODEL);
  const first = await loadPositions(models.models[start]);

  const colors = categoryColors(words.categories);
  const colorAttr = new Float32Array(words.words.length * 3);
  words.category.forEach((c, i) => colorAttr.set(colors[c % colors.length].linear, i * 3));

  let reduced = reducedQuery.matches;
  const cloud = new Cloud({ count: words.words.length, colors: colorAttr, reducedMotion: reduced });
  const scene = new Scene();
  scene.add(cloud.sprite);

  const orbit = new Orbit(canvas, reduced, () => hideHover(), (dx) => rail.nudge(dx));
  reducedQuery.addEventListener('change', () => {
    reduced = reducedQuery.matches;
    cloud.reducedMotion = reduced;
    orbit.setReducedMotion(reduced);
  });

  // On a portrait screen the panels cover a band of the canvas: centre the cloud in the rest.
  // Read from the DOM every frame because the map grows and the comparison list fills in.
  const mapEl = $('map');
  const cmpEl = $('cmp');
  const wordEl = $('word');
  const searchEl = $('q');
  const railEl = $('rail');
  const centreInFreeSpace = (instant = false) => {
    if (innerWidth >= innerHeight) return orbit.setCentreY(innerHeight / 2, instant);
    const shown = (el: HTMLElement) => el.classList.contains('on');
    const top = Math.max(searchEl.getBoundingClientRect().bottom, railEl.getBoundingClientRect().bottom, shown(wordEl) ? wordEl.getBoundingClientRect().bottom : 0);
    const bottom = Math.min(mapEl.getBoundingClientRect().top, shown(cmpEl) ? cmpEl.getBoundingClientRect().top : innerHeight);
    orbit.setCentreY((top + bottom) / 2, instant);
  };

  const resize = () => {
    const w = innerWidth;
    const h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    orbit.setAspect(w, h);
    centreInFreeSpace(true);
    cloud.setViewport(h, FOV);
  };
  addEventListener('resize', resize);
  resize();

  // --- model state ---------------------------------------------------------
  // `current` is the model on screen. While comparing, `slots` holds the pair in
  // the order it was chosen, so the two names keep their places when the user flips.
  let current = start;
  let want = start;
  let slots: [number, number] | null = null;
  let movers: Mover[] = [];
  const cache = new Map<number, Float32Array>([[start, first]]);
  const partnerOf = () => (slots ? (slots[0] === current ? slots[1] : slots[0]) : -1);

  // Keyboard-driven UI changes skip their CSS transitions: the change is applied with
  // transitions off and styles flushed, then transitions come back. The cloud morph is
  // content, not chrome, so it still plays.
  const ui = (instant: boolean, fn: () => void) => {
    if (!instant) return fn();
    document.body.classList.add('instant');
    fn();
    void document.body.offsetWidth;
    document.body.classList.remove('instant');
  };

  const prefetch = (i: number) => {
    if (!cache.has(i)) void loadPositions(models.models[i]).then((p) => cache.set(i, p), () => undefined);
  };
  async function load(i: number): Promise<Float32Array | null> {
    let pos = cache.get(i);
    if (pos) return pos;
    modelMap.setLoading(i, true);
    try {
      pos = await loadPositions(models.models[i]);
      cache.set(i, pos);
      return pos;
    } catch {
      return null;
    } finally {
      modelMap.setLoading(i, false);
    }
  }

  // The rail's order, which the arrow keys walk too: families left to right by the mean map x of
  // their models, smallest model first inside a family.
  const familyX = new Map<string, number[]>();
  for (const m of models.models) familyX.set(m.family, [...(familyX.get(m.family) ?? []), m.pos[0]]);
  const meanX = (f: string) => familyX.get(f)!.reduce((a, b) => a + b, 0) / familyX.get(f)!.length;
  const order = models.models
    .map((_, i) => i)
    .sort((a, b) => {
      const [x, y] = [models.models[a], models.models[b]];
      return meanX(x.family) - meanX(y.family) || x.family.localeCompare(y.family) || x.params - y.params;
    });
  const prefetchAround = (i: number) => [stepFrom(i, 1), stepFrom(i, -1)].forEach(prefetch);
  const rail = new Rail($('rail'), models.models, order, (i) => void select(i), prefetchAround);
  const modelMap = new ModelMap($('map'), models, (i, instant) => void select(i, instant), (i, instant) => void compareWith(i, instant), prefetch);

  const panel = new ComparePanel(
    $('cmp'),
    words.words,
    (w) => cssColor(w),
    () => void select(partnerOf(), false),
    (w) => {
      input.value = words.words[w];
      input.classList.remove('miss');
      focusWord(w);
    },
    () => endCompare(false),
  );

  function renderPanel(fresh: boolean, animate: boolean): void {
    if (!slots) return;
    const [a, b] = slots;
    if (fresh) {
      const t = performance.now();
      movers = topMovers(cache.get(a)!, cache.get(b)!, MOVERS);
      performance.measure('compare', { start: t });
    }
    panel.render({ a: models.models[a], b: models.models[b], shown: current === a ? 0 : 1, shared: models.shared_neighbours?.[a][b], movers }, fresh, animate);
    panel.mark(focusIdx);
  }

  async function select(i: number, instant = false): Promise<void> {
    if (i === want || i < 0) return;
    want = i;
    rail.setCurrent(i);
    const pos = await load(i);
    if (!pos) {
      if (want === i) {
        want = current;
        rail.setCurrent(current);
      }
      return;
    }
    if (want !== i) return; // the user already chose another model
    const flipped = slots !== null && slots.includes(i);
    if (slots && !flipped) slots = slots[0] === current ? [i, slots[1]] : [slots[0], i]; // the shown slot takes the new model
    current = i;
    ui(instant, () => {
      modelMap.setCurrent(i);
      modelMap.setPartner(partnerOf());
      renderPanel(!flipped, !instant);
    });
    hideHover();
    cloud.retarget(pos);
    if (focusIdx >= 0) {
      orbit.follow(wordPos(focusIdx));
      void showNeighbours(focusIdx);
    }
    prefetchAround(i);
    scheduleUrl();
  }

  async function compareWith(j: number, instant = false): Promise<void> {
    if (j === current) return;
    const pos = await load(j);
    if (!pos) return;
    slots = [current, j];
    ui(instant, () => {
      modelMap.setPartner(j);
      document.body.classList.add('cmp');
      panel.show();
      renderPanel(true, !instant);
    });
    if (focusIdx >= 0) void showNeighbours(focusIdx);
    scheduleUrl();
  }

  function endCompare(instant: boolean): void {
    if (!slots) return;
    slots = null;
    ui(instant, () => {
      modelMap.setPartner(-1);
      document.body.classList.remove('cmp');
      panel.hide();
    });
    if (focusIdx >= 0) void showNeighbours(focusIdx);
    scheduleUrl();
  }

  function stepFrom(i: number, dir: 1 | -1): number {
    return order[(order.indexOf(i) + dir + order.length) % order.length];
  }

  // The shared link: model, second model, word, camera. Camera is left out while the
  // idle turn is still running, so an untouched link keeps its slow turn.
  let urlTimer = 0;
  function scheduleUrl(): void {
    clearTimeout(urlTimer);
    urlTimer = window.setTimeout(() => {
      const p = partnerOf();
      writeView({
        m: current === FIRST_MODEL ? null : models.models[current].id,
        vs: p >= 0 ? models.models[p].id : null,
        w: focusIdx >= 0 ? words.words[focusIdx] : null,
        v: orbit.idling ? null : [orbit.yaw, orbit.pitch, orbit.goalDistance],
      });
    }, URL_DELAY);
  }

  // --- words: hover, tap, search ------------------------------------------
  const labelsEl = $('labels');
  const makeLabel = (cls = '') => {
    const el = document.createElement('div');
    el.className = `label ${cls}`;
    el.append(document.createElement('i'), document.createElement('span'));
    labelsEl.append(el);
    return el;
  };
  const hoverLabel = makeLabel();
  const focusLabel = makeLabel('focus');
  const nearLabels = Array.from({ length: NN }, () => makeLabel('near'));
  const linesEl = document.querySelector<SVGElement>('#lines')!;
  const linePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  linesEl.append(linePath);

  const setLabel = (el: HTMLElement, idx: number) => {
    el.dataset.idx = String(idx);
    (el.lastChild as HTMLElement).textContent = words.words[idx];
    (el.firstChild as HTMLElement).style.background = cssColor(idx);
    el.dataset.w = String(el.offsetWidth);
    el.classList.add('on');
  };
  const cssColor = (idx: number) => colors[words.category[idx] % colors.length].css;
  const clearLabel = (el: HTMLElement) => {
    el.dataset.idx = '-1';
    el.classList.remove('on');
  };
  [hoverLabel, focusLabel, ...nearLabels].forEach(clearLabel);

  let hoverIdx = -1;
  function hideHover(): void {
    hoverIdx = -1;
    cloud.setHover(-1);
    clearLabel(hoverLabel);
  }
  function setHover(idx: number): void {
    if (idx === hoverIdx) return;
    if (idx < 0 || idx === focusIdx) return hideHover();
    hoverIdx = idx;
    cloud.setHover(idx);
    setLabel(hoverLabel, idx);
  }

  const pointer = { x: 0, y: 0, inside: false, dirty: false, kind: 'mouse' as 'mouse' | 'touch' };
  canvas.addEventListener('pointermove', (e) => {
    pointer.kind = e.pointerType === 'mouse' ? 'mouse' : 'touch';
    if (pointer.kind !== 'mouse' || !hoverQuery.matches) return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.inside = true;
    pointer.dirty = true;
  });
  canvas.addEventListener('pointerleave', () => {
    pointer.inside = false;
    hideHover();
  });
  // touch: a tap shows the nearest word, until the next tap or drag
  let down = { x: 0, y: 0, t: 0 };
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8 || performance.now() - down.t > 350) return;
    setHover(pick(e.clientX, e.clientY, HOVER_RADIUS.touch));
  });

  const viewProj = new Matrix4();
  function pick(x: number, y: number, radius: number): number {
    if (!cloud.settled) return -1;
    viewProj.multiplyMatrices(orbit.camera.projectionMatrix, orbit.camera.matrixWorldInverse);
    return pickNearest(cloud.rest, viewProj.elements, orbit.distance, x, y, innerWidth, innerHeight, radius);
  }

  // search
  const input = $<HTMLInputElement>('q');
  let focusIdx = -1;
  const card = new WordCard(
    wordEl,
    words.words,
    (w) => words.categories[words.category[w]],
    (w) => cssColor(w),
    (w) => {
      input.value = words.words[w];
      input.classList.remove('miss');
      focusWord(w);
    },
    () => dismissWord(),
  );
  function dismissWord(): void {
    input.value = '';
    input.classList.remove('miss');
    clearFocus();
  }
  let lower: string[] | null = null;
  let exact: Map<string, number> | null = null;
  function find(q: string): number {
    lower ??= words.words.map((w) => w.toLowerCase());
    exact ??= new Map(lower.map((w, i) => [w, i]));
    const hit = exact.get(q);
    if (hit !== undefined) return hit;
    let best = -1;
    let bestLen = Infinity;
    for (let i = 0; i < lower.length; i++) {
      const w = lower[i];
      if (w.length >= bestLen) continue;
      if (w.startsWith(q) || (q.length >= 3 && w.includes(q))) {
        best = i;
        bestLen = w.length;
      }
    }
    return best;
  }
  const wordPos = (idx: number): [number, number, number] => [cloud.rest[idx * 3], cloud.rest[idx * 3 + 1], cloud.rest[idx * 3 + 2]];

  // How the camera reaches a newly chosen word: fly, jump (shared link), or stay (the link carries its own view).
  type Arrive = 'fly' | 'jump' | 'hold';
  let neighbours: number[] = []; // the focused word's true neighbours in the model on screen
  let shown: { word: number; model: number; ids: number[] } | null = null; // the last single-model list the card showed

  /** Focus a word. Its neighbours come from the model's own data and appear when it arrives. */
  function focusWord(idx: number, arrive: Arrive = 'fly'): void {
    focusIdx = idx;
    neighbours = [];
    document.body.classList.add('word');
    panel.mark(idx);
    scheduleUrl();
    hideHover();
    cloud.setFocus([idx], [1]);
    setLabel(focusLabel, idx);
    nearLabels.forEach(clearLabel);
    card.open(idx);
    orbit.flyTo(wordPos(idx), orbit.goalDistance, reduced || arrive !== 'fly');
    void showNeighbours(idx, arrive);
  }

  /**
   * Load the focused word's neighbours in the shown model (and the partner's, when comparing),
   * then highlight them, fill the card, and frame the camera if the word was just chosen.
   */
  async function showNeighbours(idx: number, arrive?: Arrive): Promise<void> {
    const pair = slots ?? [current];
    const sl = slots;
    const at = current;
    let lists: number[][];
    try {
      lists = await Promise.all(pair.map((m) => loadNeighbours(models.models[m], idx)));
    } catch {
      return; // no data for it: the word stays focused on its own
    }
    if (focusIdx !== idx || current !== at || slots !== sl) return; // the view moved on meanwhile
    const mine = lists[pair.indexOf(current)];
    let marked = new Set<number>();
    let note = '';
    if (lists.length === 2) {
      const other = new Set(lists[1]);
      marked = new Set(lists[0].filter((w) => other.has(w)));
      note = `shares ${marked.size} of ${NN}`;
    } else if (shown && shown.word === idx && shown.model !== current) {
      const before = new Set(shown.ids);
      marked = new Set(mine.filter((w) => !before.has(w)));
      note = `${marked.size} new since ${models.models[shown.model].name}`;
    }
    shown = lists.length === 1 ? { word: idx, model: current, ids: mine } : null;
    card.fill(
      pair.map((m, k) => ({ name: models.models[m].name, ids: lists[k] })),
      marked,
      note,
      arrive !== undefined,
      !reduced && arrive === 'fly',
    );
    neighbours = mine;
    cloud.setFocus([idx, ...mine], [1, ...mine.map(() => 0.55)]);
    nearLabels.forEach((el, k) => (k < mine.length ? setLabel(el, mine[k]) : clearLabel(el)));
    if (arrive && arrive !== 'hold') {
      const [x, y, z] = wordPos(idx);
      const d = mine
        .map((w) => Math.hypot(cloud.rest[w * 3] - x, cloud.rest[w * 3 + 1] - y, cloud.rest[w * 3 + 2] - z))
        .sort((p, q) => p - q)[FRAME_COUNT - 1];
      const fit = (FRAME_MARGIN * d) / (Math.tan((FOV * Math.PI) / 360) * Math.min(1, innerWidth / innerHeight));
      orbit.flyTo([x, y, z], fit, reduced || arrive === 'jump');
    }
  }

  function clearFocus(): void {
    focusIdx = -1;
    neighbours = [];
    shown = null;
    document.body.classList.remove('word');
    panel.mark(-1);
    scheduleUrl();
    cloud.setFocus([], []);
    [focusLabel, ...nearLabels].forEach(clearLabel);
    card.close();
    orbit.flyTo(null, undefined, reduced);
  }

  let timer = 0;
  const run = (q: string) => {
    input.classList.remove('miss');
    if (!q) return focusIdx >= 0 ? clearFocus() : undefined;
    const idx = find(q);
    if (idx < 0) return input.classList.add('miss');
    if (idx !== focusIdx) focusWord(idx);
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim().toLowerCase();
    timer = window.setTimeout(() => run(q), q ? 220 : 0);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      clearTimeout(timer);
      run(input.value.trim().toLowerCase());
    } else if (e.key === 'Escape') {
      e.stopPropagation(); // the window handler is for Escape outside the field
      clearTimeout(timer);
      input.value = '';
      input.blur();
      run('');
    }
  });
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const typing = document.activeElement === input;
    if (e.key === '/' && !typing) {
      e.preventDefault();
      input.focus();
    } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !typing) {
      e.preventDefault();
      void select(stepFrom(want, e.key === 'ArrowRight' ? 1 : -1), true);
    } else if (e.key === 'Escape' && !typing) {
      // one layer per press: the word, then the comparison, then the open map
      if (focusIdx >= 0) dismissWord();
      else if (slots) endCompare(true);
      else if (modelMap.isOpen) ui(true, () => modelMap.close());
    }
  });

  // --- go ------------------------------------------------------------------
  modelMap.setCurrent(current);
  rail.setCurrent(current, true);
  cloud.enter(first);
  document.body.classList.add('ready');
  // A shared link: word first (the camera jumps to it), then the exact camera, then the comparison.
  if (view.w) {
    const idx = find(view.w.toLowerCase());
    if (idx >= 0) {
      input.value = words.words[idx];
      focusWord(idx, view.v ? 'hold' : 'jump');
    }
  }
  if (view.v) orbit.setView(...view.v);
  const second = byId(view.vs);
  if (second >= 0 && second !== current) void compareWith(second, true);
  // Other models are fetched on hover or click only; idle time warms the first neighbour.

  const proj = new Vector3();
  const screen = { x: 0, y: 0 };
  /**
   * Put a label at a word's place on screen; false when the word is off screen. A label that would
   * land on one already placed (`taken`) stays hidden; its point is still lit and joined by its line.
   */
  const place = (el: HTMLElement, idx: number, taken?: number[][]): boolean => {
    proj.set(cloud.rest[idx * 3], cloud.rest[idx * 3 + 1], cloud.rest[idx * 3 + 2]).project(orbit.camera);
    const visible = proj.z < 1 && Math.abs(proj.x) < 1.05 && Math.abs(proj.y) < 1.05;
    screen.x = (proj.x * 0.5 + 0.5) * innerWidth;
    screen.y = (0.5 - proj.y * 0.5) * innerHeight;
    const [left, top, width] = [screen.x + 10, screen.y - 28, Number(el.dataset.w) || 0];
    el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    const clear = !taken?.some(([l, t, w]) => left < l + w && l < left + width && Math.abs(top - t) < LABEL_H);
    if (visible && clear) taken?.push([left, top, width]);
    el.style.visibility = visible && clear ? 'visible' : 'hidden';
    return visible;
  };

  let last = performance.now() / 1000;
  const frame = () => {
    const now = performance.now() / 1000;
    const dt = Math.min(now - last, 1 / 20);
    last = now;
    centreInFreeSpace();
    orbit.update(dt);
    cloud.update(dt, now, orbit.distance);
    if (focusIdx >= 0) orbit.follow(wordPos(focusIdx));
    if (orbit.moved && !orbit.idling) scheduleUrl();

    const settled = cloud.settled;
    if (pointer.inside && (pointer.dirty || orbit.moved) && !orbit.dragging && settled) {
      pointer.dirty = false;
      setHover(pick(pointer.x, pointer.y, HOVER_RADIUS.mouse));
    } else if (!settled && hoverIdx >= 0) {
      hideHover();
    }
    if (hoverIdx >= 0) place(hoverLabel, hoverIdx);
    // The labels and the lines from the word to its neighbours wait for the morph to settle.
    const showFocus = focusIdx >= 0 && settled;
    linesEl.classList.toggle('on', showFocus && neighbours.length > 0);
    if (showFocus) {
      const taken: number[][] = [];
      const visible = place(focusLabel, focusIdx, taken);
      const [fx, fy] = [screen.x, screen.y];
      focusLabel.classList.add('on');
      let d = '';
      nearLabels.forEach((el) => {
        const idx = Number(el.dataset.idx);
        if (idx < 0) return;
        if (place(el, idx, taken) && visible) d += `M${fx.toFixed(1)} ${fy.toFixed(1)}L${screen.x.toFixed(1)} ${screen.y.toFixed(1)}`;
        el.classList.add('on');
      });
      linePath.setAttribute('d', d);
    } else if (focusIdx >= 0) {
      [focusLabel, ...nearLabels].forEach((el) => el.classList.remove('on'));
    }
    renderer.render(scene, orbit.camera);
  };
  renderer.setAnimationLoop(frame);

}

main().catch(() => {
  $('fail').textContent = 'The data could not be loaded. Check your connection and reload.';
  $('fail').hidden = false;
  $('boot').remove();
});
