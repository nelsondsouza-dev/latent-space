import './theme';
import { modelSound } from './model-sound';
import './style.css';
import { FOV, Orbit } from './camera';
import { WordCard } from './card';
import { visualCentre } from './centre';
import { Cloud, mapPixelRatio } from './cloud';
import { type Mover, topMovers } from './compare';
import { loadIndex, loadPositions } from './data';
import { Depth } from './depth';
import { requireEl } from './dom';
import { Focus } from './focus';
import { CloudRenderer } from './gl';
import { Hover } from './hover';
import { Labels } from './labels';
import { ModelMap } from './map';
import { Mat4 } from './math';
import { railOrder, stepFrom } from './order';
import { categoryColors } from './palette';
import { ComparePanel } from './panel';
import { Rail } from './rail';
import { Search, WordIndex } from './search';
import { sentenceTrace } from './trace';
import { readView, writeView } from './url';

const FIRST_MODEL = 0;
const MOVERS = 7;
const URL_DELAY = 250;

const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');

function showFailure(reason?: 'lost' | 'load') {
  const panel = requireEl('#fail');
  if (reason) panel.textContent = panel.dataset[reason] ?? '';
  panel.hidden = false;
}

async function main(): Promise<void> {
  // Fetch starts now; the renderer initialises while the bytes travel.
  const indexP = loadIndex();
  let deviceLost = false;
  function createRenderer(canvas: HTMLCanvasElement) {
    const next = new CloudRenderer(canvas);
    next.onDeviceLost = () => {
      deviceLost = true;
    };
    return next;
  }
  let renderer: CloudRenderer;
  try {
    renderer = createRenderer(requireEl('#gl'));
  } catch {
    showFailure();
    document.querySelector('.seo')?.classList.add('show');
    requireEl('#boot').remove();
    return;
  }
  const { words, models } = await indexP;
  const nWords = words.words.length;
  const view = readView();
  const byId = (id: string | null) => models.models.findIndex((m) => m.id === id);
  const start = Math.max(byId(view.m), FIRST_MODEL);
  const initial = models.models[start];
  const first = await loadPositions(initial, nWords);
  // Open a shared layer directly so the word never briefly shows the default layer's neighbours.
  const step = initial.depth?.layers.findIndex((l) => !view.vs && l !== initial.layer && String(l) === view.layer) ?? -1;
  const sampled = step < 0 ? null : await loadPositions(initial, nWords, step).catch(() => null);

  const colors = categoryColors(words.categories);
  const colorAttr = new Float32Array(nWords * 3);
  words.category.forEach((c, i) => {
    colorAttr.set(colors[c % colors.length].linear, i * 3);
  });
  const cssColor = (idx: number) => colors[words.category[idx] % colors.length].css;

  let reduced = reducedQuery.matches;
  const cloud = new Cloud({ count: nWords, colors: colorAttr, reducedMotion: reduced });

  const space = requireEl('#space');
  const orbit = new Orbit(
    space,
    reduced,
    () => labels.hideHover(),
    (dx) => rail.nudge(dx),
  );
  reducedQuery.addEventListener('change', () => {
    reduced = reducedQuery.matches;
    cloud.reducedMotion = reduced;
    orbit.setReducedMotion(reduced);
  });

  // On a portrait screen the panels cover a band of the canvas: centre the cloud in the rest.
  // Recompute layout bounds only when observed chrome sizes or panel states change.
  const mapEl = requireEl('#map');
  const cmpEl = requireEl('#cmp');
  const wordEl = requireEl('#word');
  const input = requireEl<HTMLInputElement>('#q');
  const railEl = requireEl('#rail');
  const examples = requireEl('#examples');
  let layoutDirty = true;
  const markLayoutDirty = () => {
    layoutDirty = true;
  };
  const layoutObserver = new ResizeObserver(markLayoutDirty);
  for (const el of [input, railEl, wordEl, mapEl, cmpEl, examples]) layoutObserver.observe(el);
  for (const el of [mapEl, wordEl, cmpEl]) {
    el.addEventListener('transitionstart', markLayoutDirty);
    el.addEventListener('transitionend', markLayoutDirty);
  }
  const centreInFreeSpace = (instant = false) => {
    if (!layoutDirty) return;
    layoutDirty = false;
    const chrome = Math.max(input.getBoundingClientRect().bottom, railEl.getBoundingClientRect().bottom);
    if (innerWidth >= innerHeight && focus.idx >= 0) {
      // The focus label rises 28px above its point. Leave another 6px under the model controls.
      return orbit.setCentreY(Math.max(innerHeight / 2, chrome + 34), instant);
    }
    const shown = (el: HTMLElement) => el.classList.contains('on');
    labels.labelTop = chrome + 2;
    labels.labelBottom = innerHeight;
    if (document.body.classList.contains('tracing')) {
      const edge = examples.getBoundingClientRect().top;
      labels.labelBottom = edge - 2;
      return orbit.setCentreY((chrome + edge) / 2, instant, edge - chrome);
    }
    if (innerWidth >= innerHeight) return orbit.setCentreY((chrome + innerHeight) / 2, instant, innerHeight - chrome - 48);
    const top = Math.max(chrome, shown(wordEl) ? wordEl.getBoundingClientRect().bottom : 0);
    const bottom = Math.min(mapEl.getBoundingClientRect().top, shown(cmpEl) ? cmpEl.getBoundingClientRect().top : innerHeight);
    labels.labelTop = top + 2;
    labels.labelBottom = bottom - 2;
    orbit.setCentreY((top + bottom) / 2, instant);
  };

  const resize = () => {
    const w = innerWidth;
    const h = innerHeight;
    if (deviceLost || !w || !h) return;
    const pixelRatio = mapPixelRatio(devicePixelRatio, w, h);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h);
    orbit.setAspect(w, h);
    layoutDirty = true;
    centreInFreeSpace(true);
    cloud.setViewport(h, FOV, pixelRatio);
  };
  addEventListener('resize', resize);

  // --- model state ---------------------------------------------------------
  // `current` is the model on screen. While comparing, `slots` holds the pair in
  // the order it was chosen, so the two names keep their places when the user flips.
  let current = start;
  let want = start;
  let slots: [number, number] | null = null;
  let movers: Mover[] = [];
  const cache = new Map<number, Float32Array>([[start, first]]);
  // The home view looks at, and turns about, the middle of the points on screen rather than the origin of the data frame.
  const centres = new Map<number, [number, number, number]>();
  const homeCentre = (i: number, pos: Float32Array) => {
    const known = centres.get(i);
    if (known) return known;
    const c = visualCentre(pos);
    centres.set(i, c);
    return c;
  };
  orbit.setHomeCentre(sampled ? visualCentre(sampled) : homeCentre(start, first), true);
  const partnerOf = () => (slots ? (slots[0] === current ? slots[1] : slots[0]) : -1);

  // Keyboard-driven UI changes skip their CSS transitions: the change is applied with
  // transitions off and styles flushed, then transitions come back. The cloud morph is
  // content, not chrome, so it still plays.
  const ui = (instant: boolean, fn: () => void) => {
    if (!instant) {
      fn();
      markLayoutDirty();
      return;
    }
    document.body.classList.add('instant');
    fn();
    void document.body.offsetWidth;
    document.body.classList.remove('instant');
    markLayoutDirty();
  };

  const prefetch = (i: number) => {
    if (!cache.has(i)) void loadPositions(models.models[i], nWords).then((p) => cache.set(i, p), console.error);
  };
  async function load(i: number): Promise<Float32Array | null> {
    let pos = cache.get(i);
    if (pos) return pos;
    modelMap.setLoading(i, true);
    try {
      pos = await loadPositions(models.models[i], nWords);
      cache.set(i, pos);
      return pos;
    } catch (err) {
      console.error(err);
      return null;
    } finally {
      modelMap.setLoading(i, false);
    }
  }

  const playSweep = modelSound(requireEl<HTMLInputElement>('#model-sound'));
  const order = railOrder(models.models);
  const prefetchAround = (i: number) => {
    prefetch(stepFrom(order, i, 1));
    prefetch(stepFrom(order, i, -1));
  };
  const rail = new Rail(railEl, models.models, order, (i) => void select(i), prefetchAround);
  const modelMap = new ModelMap(
    mapEl,
    models,
    (i, instant) => void select(i, instant),
    (i, instant) => void compareWith(i, instant),
    prefetch,
  );
  const showModels = requireEl<HTMLButtonElement>('#show-models');
  showModels.addEventListener('click', (event) => {
    ui(event.detail === 0, () => modelMap.open());
    mapEl.querySelector<HTMLButtonElement>('.cur')?.focus({ preventScroll: true });
  });

  // --- words: labels, search, focus ----------------------------------------
  const labels = new Labels(words.words, cssColor, cloud, orbit, () => focus.idx);
  const index = new WordIndex(words.words);
  const search = new Search(input, index, words.words, {
    focused: () => focus.idx,
    focus: (w) => focus.focusWord(w),
    clear: () => focus.clear(),
  });
  const chooseWord = (w: number) => {
    search.show(w);
    focus.focusWord(w);
  };
  requireEl('#sample').onclick = (event) => {
    input.value = 'bank';
    search.run(input.value);
    if (!event.detail) input.select();
  };
  const hover = new Hover(space, cloud, orbit, labels, (w) => {
    if (document.body.classList.contains('tracing')) labels.setHover(w);
    else chooseWord(w);
  });
  const card = new WordCard(
    wordEl,
    words.words,
    (w) => words.categories[words.category[w]],
    (w) => words.senses[w].map((c) => words.categories[c]),
    cssColor,
    chooseWord,
    () => search.dismiss(),
  );
  const panel = new ComparePanel(
    cmpEl,
    words.words,
    cssColor,
    () => void select(partnerOf(), false),
    chooseWord,
    () => endCompare(false),
  );
  const focus = new Focus(
    words,
    { models: models.models, current: () => current, slots: () => slots, step: () => depth.step },
    cloud,
    orbit,
    card,
    panel,
    labels,
    () => reduced,
    () => {
      markLayoutDirty();
      scheduleUrl();
    },
  );

  function display(pos: Float32Array) {
    labels.showPairs(depth.step < 0 ? current : -1, chooseWord);
    labels.hideHover();
    cloud.retarget(pos);
    if (focus.idx >= 0) {
      orbit.follow(focus.wordPos(focus.idx));
      void focus.showNeighbours(focus.idx);
    }
    scheduleUrl();
  }
  const depth: Depth = new Depth(nWords, (positions) => {
    const pos = positions ?? cache.get(current);
    if (!pos) return;
    orbit.setHomeCentre(positions ? visualCentre(pos) : homeCentre(current, pos), reduced);
    display(pos);
  });

  const lists = requireEl<HTMLAnchorElement>('#compare-lists');
  const picker = requireEl<HTMLSelectElement>('#partner');
  picker.add(new Option('Compare with…', ''));
  picker.options[0].disabled = true;
  models.models.forEach((model, i) => {
    picker.add(new Option(model.name, String(i)));
  });
  picker.disabled = models.models.length < 2;
  function syncPicker() {
    models.models.forEach((_, i) => {
      picker.options[i + 1].disabled = i === current;
    });
    picker.value = slots ? String(partnerOf()) : '';
  }
  syncPicker();
  picker.onchange = () => {
    requireEl('#tuning').hidePopover();
    void compareWith(Number(picker.value), true);
  };
  picker.onkeydown = (e) => e.stopPropagation();

  function renderPanel(fresh: boolean, animate: boolean): void {
    syncPicker();
    if (!slots) return;
    const [a, b] = slots;
    const pos = [cache.get(a), cache.get(b)];
    if (fresh && pos[0] && pos[1]) movers = topMovers(pos[0], pos[1], MOVERS);
    panel.render({ a: models.models[a], b: models.models[b], shown: current === a ? 0 : 1, shared: models.shared_neighbours[a][b], movers }, fresh, animate);
    panel.mark(focus.idx);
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
    if (i === current) return;
    const flipped = slots?.includes(i) ?? false;
    if (slots && !flipped) slots = slots[0] === current ? [i, slots[1]] : [slots[0], i]; // the shown slot takes the new model
    current = i;
    depth.show(slots ? undefined : models.models[i]);
    pendingPartner++;
    orbit.setHomeCentre(homeCentre(i, pos), reduced);
    ui(instant, () => {
      modelMap.setCurrent(i);
      modelMap.setPartner(partnerOf());
      renderPanel(!flipped, !instant);
    });
    display(pos);
    playSweep();
    prefetchAround(i);
  }

  let pendingPartner = 0;
  async function compareWith(j: number, instant = false): Promise<void> {
    if (j === current) return;
    const request = ++pendingPartner;
    const pos = await load(j);
    if (request !== pendingPartner) return;
    if (!pos) return syncPicker();
    slots = [current, j];
    const restore = depth.step >= 0 && cache.get(current);
    depth.show();
    ui(instant, () => {
      modelMap.setPartner(j);
      document.body.classList.add('cmp');
      panel.show();
      renderPanel(true, !instant);
    });
    markLayoutDirty();
    if (restore) {
      orbit.setHomeCentre(homeCentre(current, restore), reduced);
      display(restore);
    } else if (focus.idx >= 0) void focus.showNeighbours(focus.idx);
    scheduleUrl();
  }

  function endCompare(instant: boolean): void {
    pendingPartner++;
    if (!slots) return;
    slots = null;
    depth.show(models.models[current]);
    syncPicker();
    ui(instant, () => {
      modelMap.setPartner(-1);
      document.body.classList.remove('cmp');
      panel.hide();
    });
    markLayoutDirty();
    if (focus.idx >= 0) void focus.showNeighbours(focus.idx);
    scheduleUrl();
  }

  const traceKey = sentenceTrace(
    index,
    () => {
      pendingPartner++;
      search.dismiss();
      // Stop the idle turn so the reading order stays still between sentences.
      orbit.stopIdle();
      orbit.flyTo(null, undefined, reduced);
      markLayoutDirty();
    },
    (ids) => labels.trace(ids),
  );
  requireEl('#end-trace').addEventListener('click', markLayoutDirty);

  // The shared link: model, second model, word, camera. Camera is left out while the
  // idle turn is still running, so an untouched link keeps its slow turn.
  let urlTimer = 0;
  function scheduleUrl(): void {
    lists.href = `./compare.html#m=${models.models[current].id}&vs=${models.models[partnerOf()]?.id ?? ''}&w=${words.words[focus.idx] ?? ''}`;
    clearTimeout(urlTimer);
    urlTimer = window.setTimeout(() => {
      const p = partnerOf();
      writeView({
        m: current === FIRST_MODEL && depth.step < 0 ? null : models.models[current].id,
        vs: p >= 0 ? models.models[p].id : null,
        layer: depth.layer,
        w: focus.idx >= 0 ? words.words[focus.idx] : null,
        v: orbit.idling ? null : [orbit.yaw, orbit.pitch, orbit.goalDistance],
      });
    }, URL_DELAY);
  }

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector(':popover-open')) return;
    if (traceKey(e) || document.activeElement === input) return;
    if (e.key === '/') {
      e.preventDefault();
      input.focus();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      void select(stepFrom(order, want, e.key === 'ArrowRight' ? 1 : -1), true);
    } else if (e.key === 'Escape') {
      if (modelMap.isOpen) {
        ui(true, () => modelMap.close());
        showModels.focus({ preventScroll: true });
      } else if (focus.idx >= 0) search.dismiss();
      else if (slots) endCompare(true);
    }
  });

  // --- go ------------------------------------------------------------------
  depth.show(initial, sampled ? step : -1, step >= 0 && !sampled);
  labels.showPairs(depth.step < 0 ? current : -1, chooseWord);
  if (view.layer) scheduleUrl();
  resize();
  modelMap.setCurrent(current);
  rail.setCurrent(current, true);
  cloud.enter(sampled ?? first);
  document.body.classList.add('ready');
  // A shared link: word first (the camera jumps to it), then the exact camera, then the comparison.
  if (view.w) {
    const idx = index.find(view.w.toLowerCase());
    if (idx >= 0) {
      search.show(idx);
      focus.focusWord(idx, view.v ? 'hold' : 'jump');
    }
  }
  if (view.v) orbit.setView(...view.v);
  const second = byId(view.vs);
  if (second >= 0 && second !== current) void compareWith(second, true);
  // Other models are fetched on hover or click only; idle time warms the first neighbour.

  let last = performance.now() / 1000;
  let retried = false;
  function recover() {
    removeEventListener('resize', resize);
    renderer.dispose();
    if (retried) throw new Error('The replacement graphics device was lost.');
    retried = true;
    deviceLost = false;
    presented = false;
    const canvas = requireEl<HTMLCanvasElement>('#gl');
    const replacement = canvas.cloneNode(false) as HTMLCanvasElement;
    renderer = createRenderer(replacement);
    canvas.replaceWith(replacement);
    addEventListener('resize', resize);
    resize();
    renderer.setAnimationLoop(frame);
  }

  const lastView = new Mat4();
  const lastProjection = new Mat4();
  let presented = false;
  function frame() {
    if (document.hidden || !innerWidth || !innerHeight) return;
    if (deviceLost) {
      try {
        recover();
      } catch (err) {
        console.error(err);
        showFailure('lost');
      }
      return;
    }
    const now = performance.now() / 1000;
    const dt = Math.min(now - last, 1 / 20);
    last = now;
    centreInFreeSpace(reduced);
    orbit.update(dt);
    cloud.update(dt, now, orbit.distance);
    if (focus.idx >= 0) orbit.follow(focus.wordPos(focus.idx));
    if (orbit.moved && !orbit.idling) scheduleUrl();
    hover.update(cloud.settled);
    labels.update(now, cloud.settled);
    // Reduced motion turns off all point drift. Keep responding to input and
    // drawing labels, but leave an unchanged camera and cloud on the screen.
    const { camera } = orbit;
    // WebKit can drop the first frame of a new or resized canvas. Present the
    // settled view once more on the next animation frame before going idle.
    const unchanged = !cloud.dirty && cloud.still && lastView.equals(camera.matrixWorld) && lastProjection.equals(camera.projectionMatrix);
    if (unchanged && presented) return;
    presented = unchanged;
    renderer.render(cloud, camera);
    cloud.dirty = !cloud.still;
    if (reduced) {
      lastView.copy(camera.matrixWorld);
      lastProjection.copy(camera.projectionMatrix);
    }
  }
  renderer.setAnimationLoop(frame);
}

main().catch((err) => {
  console.error(err);
  showFailure('load');
  requireEl('#boot').remove();
});
