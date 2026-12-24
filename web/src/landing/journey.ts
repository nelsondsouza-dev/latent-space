// The play page. Journey: cross the lake from one word to another, one hop at a time. The crossing is the picture: where you
// start, a stone for every hop, and the word you are heading for. The sun comes up as you get closer.
import { choices, distances } from '../journey';
import { hideWords } from '../journey-mix';
import { hidden } from '../ladder.json';
import { $, all, calm, clamp, el, random } from './core';
import { drawArrows, type Layout, layout, lightRay, type Option } from './crossing';
import { light } from './light';
import { data, findModel, loadNeighbourTable } from './store';

const PAIRS = [
  ['island', 'lake'],
  ['winter', 'fire'],
  ['egg', 'cake'],
  ['rain', 'dawn'],
  ['king', 'castle'],
  ['storm', 'calm'],
];
const SLIDE = 'cubic-bezier(.77,0,.175,1)';
const SETTLE = 'cubic-bezier(.23,1,.32,1)';

interface Stone {
  text: string;
  kind: string;
  id: string;
}

/** How the scene should arrive: a new crossing, a hop made, a hop taken back, or without motion. */
type How = 'fresh' | 'on' | 'back' | '';

const state = {
  /** The puzzle pairs whose words this data set has. */
  pairs: [] as number[][],
  pair: 0,
  /** Ten neighbours per word; a hidden word is replaced by a link to the word itself, which is never offered. */
  rows: null as Uint16Array | null,
  modelName: '',
  path: [] as number[],
  goal: 0,
  distance: null as Int32Array | null,
  /** The fewest hops from the start. */
  fewest: 0,
  hint: false,
  busy: false,
  /** The distance before the last hop. */
  was: null as number | null,
  /** Where each stone was, so that it can slide to its new place. */
  stonesAt: {} as Record<string, number>,
  stones: [] as Stone[],
  layout: null as Layout | null,
  options: [] as Option[],
};

const many = (n: number) => (n === 1 ? '1 hop' : `${n} hops`);

async function journey(pair: number): Promise<void> {
  const model = findModel('qwen2.5-72b');
  if (!state.rows) {
    const table = await loadNeighbourTable(model);
    const unsuitable = new Set(hidden.flatMap((word) => data.index.get(word) ?? []));
    state.rows = hideWords(table, unsuitable);
    state.modelName = data.models[model].name;
  }
  state.pair = pair;
  const [from, to] = state.pairs[pair];
  state.distance = distances(state.rows, to);
  state.goal = to;
  state.path = [from];
  state.fewest = state.distance[from];
  state.hint = false;
  state.was = null;
  state.stonesAt = {};
  scene('fresh');
}

// the question, the sentence under it and the running count
function tell(here: number, left: number, offers: number): void {
  const n = state.path.length - 1;
  const goal = data.words[state.goal];
  const from = data.words[state.path[0]];
  const won = here === state.goal;
  const lost = left < 0;
  const to = el('b', { className: 'to', textContent: goal });
  if (!won) $('#j-ask').replaceChildren('Hop from ', el('b', { textContent: from }), ' to ', to);
  else if ($('#course').clientWidth < 760) $('#j-ask').replaceChildren('You reached ', to);
  else $('#j-ask').replaceChildren('You hopped from ', el('b', { textContent: from }), ' to ', to);

  const offered = offers === 10 ? 'the ten words' : 'these words';
  let lead: string;
  if (won) lead = n === state.fewest ? `${many(n)}, and there’s no shorter way.` : `${many(n)}. The shortest way takes ${state.fewest}.`;
  else if (lost) lead = `There’s no way to ${goal} from here. Go back a hop.`;
  else lead = `You’re on ${data.words[here]}. Hop to any of ${offered} ${state.modelName} keeps closest to it.`;
  $('#j-lead').textContent = lead;

  const was = state.was;
  const turn = won || !n || was === null || lost ? '' : left < was ? 'Closer. ' : left > was ? 'Further away. ' : 'No closer. ';
  let count: string;
  if (won) count = `Across in ${many(n)}`;
  else if (lost) count = 'No way through from here';
  else count = turn + (left === 1 ? 'The last hop' : turn ? `${many(left)} to go` : `It can be done in ${many(left)}`);
  $('#j-left').textContent = count;
}

// every word you have stood on, an empty stone for every hop still needed, and the far shore
function stonesFor(left: number): Stone[] {
  const n = state.path.length - 1;
  const stones: Stone[] = state.path.map((word, i) => ({
    text: data.words[word],
    kind: word === state.goal ? 'end now' : i === n ? 'now' : 'been',
    id: `p${i}`,
  }));
  if (state.path[n] !== state.goal) {
    for (let i = 1; i < (left < 0 ? 2 : left); i++) stones.push({ text: '', kind: 'gap', id: `g${n + i}` });
    stones.push({ text: data.words[state.goal], kind: 'end', id: 'end' });
  }
  return stones;
}

function placeStones(B: Layout): void {
  const way = $('#j-way');
  const { stones } = state;
  const n = state.path.length - 1;
  state.stonesAt = {};
  way.replaceChildren(
    ...stones.map((stone, i) => {
      const low = B.small && stones.length > 4 && stone.kind === 'been' && (n - i) % 2;
      const item = el('li', { className: stone.kind + (low ? ' low' : '') }, el('span', { textContent: stone.text }));
      item.style.transform = `translate(${B.at(i)}px,${B.y}px)`;
      state.stonesAt[stone.id] = B.at(i);
      if (!stone.text) item.ariaLabel = 'a hop still to make';
      return item;
    }),
  );
  // long words and long crossings: shrink a word before it can touch the next
  all('li', way).forEach((item, i) => {
    const word = item.firstElementChild as HTMLElement;
    const edge = 2 * Math.min(B.at(i), B.w - B.at(i)) - (B.small ? 10 : 40);
    const staggered =
      item.matches('.low') || (item.previousElementSibling?.matches('.low') && (item.nextElementSibling?.matches('.low') || !stones[i + 1]?.text));
    const spread = staggered ? 1.75 : stones[i - 1]?.text || stones[i + 1]?.text ? 1 : 1.6;
    const room = Math.min(B.slot * spread - (B.small ? 6 : 22), edge);
    const width = word.offsetWidth;
    if (width > room && width > 0 && room > 0)
      word.style.fontSize = `${Math.max(B.small ? 13 : 18, (Number.parseFloat(getComputedStyle(word).fontSize) * room) / width)}px`;
  });
}

function placeOptions(B: Layout, offers: number[], left: number): void {
  const moves = $('#j-moves');
  state.options = offers.map((word, i) => {
    const good = state.hint && state.distance?.[word] === left - 1;
    const className = `float${word === state.goal ? ' goal' : ''}${good ? ' good' : ''}`;
    const label = el('span', { className: 'w', textContent: data.words[word] });
    label.dataset.w = data.words[word];
    const button = el('button', { type: 'button', className }, label);
    button.onclick = (event) => hop(i, event.detail === 0);
    button.onpointerenter = (event) => {
      if (event.pointerType === 'mouse') point(i);
    };
    button.onpointerdown = () => point(i);
    button.onpointerleave = () => point(-1);
    button.onfocus = () => {
      if (button.matches(':focus-visible')) point(i);
    };
    button.onblur = () => point(-1);
    return { button, word, berth: B.berths[i] };
  });
  moves.replaceChildren(...state.options.map((option) => option.button));
  for (const { button, berth } of state.options) {
    const label = button.firstElementChild as HTMLElement;
    const width = label.offsetWidth;
    if (width > berth.max) button.style.fontSize = `${(Number.parseFloat(getComputedStyle(button).fontSize) * berth.max) / width}px`;
    if (B.small) berth.x = B.w / 2 + berth.side * (30 + label.offsetWidth / 2);
    button.style.transform = `translate(${berth.x}px,${berth.y}px) translate(-50%,-50%)`;
  }
}

// stones slide along to make room, the new hop is drawn, and the water rings where you land
function animateScene(how: How, B: Layout, old: Record<string, number>): void {
  all('li', $('#j-way')).forEach((item, i) => {
    const x = old[state.stones[i].id];
    if (how !== 'fresh' && x !== undefined && Math.abs(x - B.at(i)) > 1)
      item.animate([{ translate: `${x - B.at(i)}px 0` }, { translate: '0 0' }], { duration: 380, easing: SLIDE });
    else if (how === 'fresh')
      item.animate(
        [
          { opacity: 0, translate: '0 10px' },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 380, delay: i * 50, easing: SETTLE, fill: 'backwards' },
      );
  });
  const rays = $('#rays');
  if (how === 'on') {
    const made = all<SVGPathElement>('.arc.done', rays).pop();
    if (made) {
      made.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 420, easing: SLIDE });
      made.style.strokeDasharray = '1';
    }
    const ripple = el('i', { className: 'ripple', ariaHidden: 'true' });
    ripple.style.transform = `translate(${B.at(state.path.length - 1)}px,${B.y}px)`;
    $('#course').append(ripple);
    setTimeout(() => ripple.remove(), 900);
  }
  const firstRow = Math.ceil(state.options.length / 2);
  state.options.forEach(({ button }, i) => {
    const order = B.small ? i >> 1 : i < firstRow ? i : i - firstRow + 1;
    button.animate(
      [
        { opacity: 0, translate: '0 -12px' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 340, delay: 120 + order * 36, fill: 'backwards', easing: SETTLE },
    );
  });
  rays.querySelector('.fan')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 260, fill: 'backwards' });
}

/** Draws the crossing as it stands. */
function scene(how: How): void {
  const { rows, distance, path } = state;
  if (!rows || !distance) return;
  const here = path[path.length - 1];
  const won = here === state.goal;
  const left = distance[here];
  const lost = left < 0;
  const offers = won ? [] : [...choices(rows, here)].filter((word) => word !== here);
  state.busy = false;
  light(won ? 1 : lost ? 0 : clamp(1 - left / Math.max(state.fewest, 1), 0, 0.62));
  $('#lake').classList.toggle('won', won);
  tell(here, left, offers.length);
  $('#lake').style.setProperty('--hz', `${layout(2, 0).sky}px`);
  state.stones = stonesFor(left);
  const old = state.stonesAt;
  const B = layout(state.stones.length, offers.length);
  state.layout = B;
  placeStones(B);
  placeOptions(B, offers, left);
  drawArrows(B, path.length - 1, state.stones.length, state.options);
  $<HTMLButtonElement>('#j-undo').disabled = path.length < 2;
  $<HTMLButtonElement>('#j-hint').disabled = won || lost || state.hint;
  $<HTMLButtonElement>('#j-next').disabled = false;
  $('#j-next').classList.toggle('gold', won);
  if (how && !calm.matches) animateScene(how, B, old);
}

// try a hop before you make it: the word appears on the next stone and the arc to it lights up
function point(i: number): void {
  const B = state.layout;
  if (state.busy || !B) return;
  lightRay(i);
  $('#course').classList.toggle('choosing', i >= 0);
  const option = state.options[i];
  for (const { button } of state.options) button.classList.toggle('lit', button === option?.button);
  const stone = $('#j-way').children[state.path.length];
  if (!stone) return;
  const open = stone.matches('.gap');
  if (open) {
    const word = stone.firstElementChild as HTMLElement;
    word.textContent = option ? data.words[option.word] : '';
    word.style.fontSize = '';
    const width = word.offsetWidth;
    const room = B.slot - (B.small ? 6 : 22);
    if (width > room) word.style.fontSize = `${Math.max(13, (Number.parseFloat(getComputedStyle(word).fontSize) * room) / width)}px`;
  }
  $('#rays')
    .querySelector('.arc.next')
    ?.classList.toggle('lit', !!option && (open || option.word === state.goal));
}

function hop(i: number, keys: boolean): void {
  const B = state.layout;
  const option = state.options[i];
  if (state.busy || !B || !option) return;
  const { button, word, berth } = option;
  const done = () => {
    state.was = state.distance?.[state.path[state.path.length - 1]] ?? null;
    state.path.push(word);
    state.hint = false;
    $('#course').classList.remove('choosing');
    scene(keys ? '' : 'on');
    if (keys) (word === state.goal ? $('#j-next') : $('#j-moves').querySelector('button'))?.focus({ preventScroll: true });
  };
  if (calm.matches || keys) {
    done();
    return;
  }
  state.busy = true;
  const way = $('#j-way');
  const to = way.children[state.path.length];
  const x = B.at(Math.min(state.path.length, state.stones.length - 1));
  const current = way.querySelector('.now span') ?? button;
  const scale = Number.parseFloat(getComputedStyle(current).fontSize) / Number.parseFloat(getComputedStyle(button).fontSize);
  const lake = $('#lake');
  lake.classList.add('sailing');
  if (to?.matches('.gap') && to.firstElementChild) to.firstElementChild.textContent = '';
  for (const other of state.options) {
    if (other.button !== button) other.button.animate([{}, { opacity: 0, translate: '0 10px' }], { duration: 180, easing: SETTLE, fill: 'forwards' });
  }
  void button
    .animate([{}, { translate: `${x - berth.x}px ${B.y + (B.small ? 24 : 40) - berth.y}px`, scale }], { duration: 420, easing: SLIDE, fill: 'forwards' })
    .finished.then(() => {
      lake.classList.remove('sailing');
      done();
    });
}

function setupHelm(): void {
  $('#j-undo').onclick = (event) => {
    if (state.path.length < 2 || state.busy) return;
    state.path.pop();
    state.was = null;
    state.hint = false;
    scene(event.detail ? 'back' : '');
  };
  $('#j-hint').onclick = () => {
    if (state.busy) return;
    state.hint = true;
    scene('');
  };
  $('#j-next').onclick = () => {
    if (!state.busy) void journey((state.pair + 1) % state.pairs.length);
  };
}

function setupStars(): void {
  let stars = '';
  for (let i = 0; i < 150; i++) {
    const y = Math.random() ** 1.5 * 100;
    const radius = (0.4 + Math.random() ** 3 * 1.1).toFixed(2);
    stars += `<circle cx="${(Math.random() * 100).toFixed(2)}%" cy="${y.toFixed(2)}%" r="${radius}" opacity="${((1 - y / 130) * random(0.3, 0.9)).toFixed(2)}"/>`;
  }
  for (const sky of all('.stars')) sky.innerHTML = stars;
}

export function setupJourney(): void {
  setupHelm();
  setupStars();
  const course = $('#course');
  let width = 0;
  new ResizeObserver(() => {
    if (state.distance && course.clientWidth && !state.busy && width !== course.clientWidth) {
      width = course.clientWidth;
      scene('');
    }
  }).observe(course);
  void document.fonts?.ready.then(() => {
    if (state.distance && !state.busy && course.clientWidth) scene('');
  });
}

let started = false;

/** Lays out the first crossing. A data set without any of the puzzle words has no lake. */
export function startJourney(): void {
  if (started) return;
  state.pairs = PAIRS.flatMap(([a, b]) => {
    const from = data.index.get(a);
    const to = data.index.get(b);
    return from === undefined || to === undefined ? [] : [[from, to]];
  });
  if (!state.pairs.length) {
    $('#lake').hidden = true;
    return;
  }
  started = true;
  journey(0).catch(() => {
    started = false;
    $('#j-lead').textContent = 'The word lists didn’t load. Reload the page to try again.';
  });
}
