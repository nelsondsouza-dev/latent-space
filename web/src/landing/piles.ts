// The piles: one dot for each model leaves the cloud and lands on the word that model keeps closest.
import { $, all, calm, el, weight } from './core';
import { count, data, howMany, selection } from './store';

// What to say under the piles for the quick words. These state published numbers, so they need the published data.
const HINTS: Record<string, string> = {
  sicily: 'Only DeepSeek R1 Distill Llama 70B chose “sickly”.',
  apple: 'All 28 agree. That happens for only 2,090 of the 30,000 words.',
  python: 'Most think of programming. A few think of snakes.',
  king: 'Queen or kings? Twelve each, and four that went elsewhere.',
  love: 'Three models put “hate” right next to love.',
  oregon: 'Fourteen different answers. Almost nobody agrees about Oregon.',
};

/** Where a dot comes to rest: its corner, its row in the pile, and whether it is alone there. */
interface Spot {
  x: number;
  y: number;
  row: number;
  alone: boolean;
}

interface Pin {
  button: HTMLButtonElement;
  at?: Spot;
  animation?: Animation;
}

let pins: Pin[] = [];

// The rows of a pyramid of n dots, widest first.
function pyramid(n: number): { base: number; rows: number[] } {
  let base = 1;
  while ((base * (base + 1)) / 2 < n) base++;
  const rows: number[] = [];
  let left = n;
  for (let row = base; left > 0; row--) {
    const size = Math.min(row, left);
    rows.push(size);
    left -= size;
  }
  return { base, rows };
}

// The sentence under the piles.
function summarise(): void {
  const { groups, word } = selection;
  const top = groups[0];
  const n = top.models.length;
  const total = data.models.length;
  const first = data.words[top.word];
  let text = data.published ? HINTS[word] : undefined;
  if (!text) {
    if (n === total) {
      text = `All ${total} chose “${first}”.`;
      if (data.published) text += ` That happens for only 2,090 of the ${count(data.words.length)} words.`;
    } else {
      const rest = groups.length > 2 ? `The rest split across ${groups.length - 1} other words.` : `The others chose “${data.words[groups[1].word]}”.`;
      text = `${n} of ${total} chose “${first}”. ${rest}`;
    }
  }
  $('#say').textContent = text;
}

export function buildPiles(): void {
  pins = data.models.map((model, i) => {
    const button = el('button', { type: 'button', className: 'dot', ariaLabel: model.name });
    const tell = () => {
      const row = selection.near[i];
      if (!row) return;
      const five = row.slice(0, 5).map((k) => data.words[k]);
      $('#say').replaceChildren(el('b', { textContent: model.name }), ` keeps ${five.slice(0, 4).join(', ')} and ${five[4]} closest to ${selection.word}.`);
    };
    button.onclick = button.onfocus = button.onpointerenter = tell;
    button.onpointerleave = () => {
      if (selection.groups.length) summarise();
    };
    $('#stage').append(button);
    return { button };
  });
}

/** Marks the dot of the model whose map is showing. */
export function markShownPin(model: number, showing: boolean): void {
  pins.forEach((pin, i) => {
    pin.button.classList.toggle('shown', showing && i === model);
  });
}

export interface PileLayout {
  /** Animate the dots to their places. */
  move: boolean;
  /** Where on screen the dots start from: the selected word on the cloud. */
  launch: [number, number] | null;
  /** The height the page has for its contents. */
  height: number;
  narrow: boolean;
}

function fly(pin: Pin, to: Spot, from: [number, number] | null): void {
  const start = from ? { x: from[0], y: from[1] } : (pin.at ?? { x: to.x, y: -60 });
  const frames: Keyframe[] = [];
  const up = from ? 90 + Math.random() * 120 : 36 + Math.min(70, Math.abs(to.x - start.x) * 0.35);
  for (let step = 0; step <= 12; step++) {
    const u = step / 12;
    frames.push({ transform: `translate(${start.x + (to.x - start.x) * u}px,${start.y + (to.y - start.y) * u - Math.sin(Math.PI * u) * up}px)` });
  }
  frames.push({ transform: `translate(${to.x}px,${to.y - 7}px)` }, { transform: `translate(${to.x}px,${to.y}px)` });
  pin.animation?.cancel();
  pin.animation = pin.button.animate(frames, {
    duration: from ? 1250 : 720,
    delay: to.row * 110 + Math.random() * (from ? 500 : 160),
    fill: 'backwards',
    easing: 'cubic-bezier(.45,.05,.55,.95)',
  });
}

export function layoutPiles({ move, launch, height, narrow }: PileLayout): void {
  const stage = $('#stage');
  const width = stage.clientWidth;
  if (!selection.groups.length || !width) return;
  const small = width < 460;
  const room = (narrow ? height : $('#leaf-piles').clientHeight) - stage.offsetTop - $('#say').offsetHeight - 26;
  let size = 0;
  let total = 0;
  let spots: Spot[] = [];
  // shrink step by step until every pile fits the space on this screen
  for (let k = 1; ; k -= 0.08) {
    size = Math.round((small ? 24 : 30) * k);
    const rowStep = size * 0.87;
    const gap = (small ? 14 : 26) * k;
    for (const pile of all('.pile', stage)) pile.remove();
    const piles = selection.groups.map((group) => {
      const n = group.models.length;
      const shape = pyramid(n);
      const label = el('div', { className: 'pile' }, data.words[group.word], el('small', { textContent: howMany(n) }));
      const share = n / data.models.length;
      label.style.fontSize = `${Math.max(18, ((small ? 19 : 23) + (small ? 15 : 25) * Math.sqrt(share)) * (0.35 + 0.65 * k))}px`;
      label.style.fontWeight = weight(share);
      stage.append(label);
      return {
        group,
        shape,
        label,
        width: Math.max(shape.base * size, label.offsetWidth) + 2,
        height: size + (shape.rows.length - 1) * rowStep,
        labelHeight: label.offsetHeight,
      };
    });
    const lines: { width: number; piles: typeof piles; height: number; labelHeight: number }[] = [];
    for (const pile of piles) {
      let line = lines[lines.length - 1];
      if (!line || line.width + gap + pile.width > width) {
        line = { width: -gap, piles: [], height: 0, labelHeight: 0 };
        lines.push(line);
      }
      line.piles.push(pile);
      line.width += gap + pile.width;
      line.height = Math.max(line.height, pile.height);
      line.labelHeight = Math.max(line.labelHeight, pile.labelHeight);
    }
    total = 4;
    spots = [];
    for (const line of lines) {
      let x = 0;
      const base = total + line.height;
      for (const pile of line.piles) {
        pile.label.style.transform = `translate(${x + (pile.width - pile.label.offsetWidth) / 2}px,${base + 2}px)`;
        let next = 0;
        pile.shape.rows.forEach((n, row) => {
          for (let q = 0; q < n; q++) {
            spots[pile.group.models[next++]] = {
              x: x + pile.width / 2 + (q - (n - 1) / 2) * size - size / 2,
              y: base - size - row * rowStep,
              row,
              alone: pile.group.models.length === 1,
            };
          }
        });
        x += pile.width + gap;
      }
      total = base + line.labelHeight + 18 * k;
    }
    const balanced = lines.length < 2 || lines[lines.length - 1].piles.length > 1 || k < 0.8;
    if ((total <= room && balanced) || k < (small ? 0.76 : 0.6)) break;
  }
  stage.style.height = `${total}px`;
  const bounds = stage.getBoundingClientRect();
  const from: [number, number] | null = launch && [launch[0] - bounds.left, launch[1] - bounds.top];
  pins.forEach((pin, i) => {
    const to = spots[i];
    pin.button.style.width = pin.button.style.height = `${size}px`;
    pin.button.classList.toggle('one', to.alone);
    pin.button.style.transform = `translate(${to.x}px,${to.y}px)`;
    if (move && !calm.matches) fly(pin, to, from);
    pin.at = to;
  });
  summarise();
}
