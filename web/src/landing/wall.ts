// The maps page: the two maps, their lists, and every model's first answer written in living type.
// In the wall of words, heavier = more models agree.
import { $, all, calm, el, weight } from './core';
import { createMaps, type WordMap } from './maps';
import { count, data, howMany, onSelection, selection, setWord } from './store';

let maps: WordMap[] = [];

function drawLists(): void {
  const { near, mapA, mapB, word } = selection;
  const a = near[mapA];
  const b = near[mapB];
  const both = a.filter((i) => b.includes(i));
  const models = data.models.length;
  $('[data-shared]').textContent = both.length
    ? `These two models share ${both.length} of their ten closest words to ${word}.`
    : `These two models share none of their ten closest words to ${word}.`;
  $('[data-lists]').replaceChildren(
    ...[a, b].map((list, side) => {
      const name = data.models[side ? mapB : mapA].name;
      const items = el('ol', { ariaLabel: name });
      items.append(el('li', { className: 'whose', textContent: name }));
      for (const i of list) {
        const agree = near.filter((row) => row.includes(i)).length;
        const text = data.words[i];
        const label = el('span', { textContent: text });
        label.style.fontWeight = weight(agree / models);
        items.append(
          el(
            'li',
            { className: both.includes(i) ? 'both' : '' },
            el(
              'button',
              {
                type: 'button',
                ariaLabel: `${text} ${agree} of ${models} models keep it in their top ten. Explore this word`,
                onclick: () => void setWord(text),
              },
              label,
              ' ',
              el('small', { textContent: `${agree} of ${models}` }),
            ),
          ),
        );
      }
      return items;
    }),
  );
}

// A row of dots, one for each model.
function dots(n: number): HTMLSpanElement {
  const row = el('span', { className: 'dots-n', ariaHidden: 'true' });
  for (let i = 0; i < n; i++) row.append(el('i'));
  return row;
}

// which models put the chosen word first
function drawWho(): void {
  const group = selection.groups.find((g) => g.word === selection.pick);
  if (!group) return;
  const names = group.models.map((i) => data.models[i].name);
  let text: string;
  if (names.length === data.models.length) {
    text = ` is the closest word in all ${names.length} models.`;
    if (data.published) text += ` That happens for only 2,090 of the ${count(data.words.length)} words.`;
  } else if (names.length === 1) text = ` comes first only in ${names[0]}.`;
  else text = ` comes first in ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}.`;
  $('[data-who]').replaceChildren(el('b', { textContent: data.words[group.word] }), text);
}

export function drawWall(grow = false): void {
  const wall = $('[data-wall]');
  const width = wall.clientWidth;
  const { groups } = selection;
  if (!width || !groups.length) return;
  const phone = width < 620;
  const odd = selection.word === 'sicily' ? groups.find((g) => data.words[g.word] === 'sickly') : undefined;
  selection.pick ??= (odd ?? groups[0]).word;
  wall.replaceChildren(
    ...groups.map(({ word, models }) => {
      const share = models.length / data.models.length;
      const text = data.words[word];
      const big = el('span', { className: 'big-w', textContent: text });
      const button = el('button', { type: 'button' }, big, dots(models.length), el('small', { textContent: howMany(models.length) }));
      const many = groups.length > 7 ? 0.86 : 1;
      button.style.maxWidth = `${Math.max(120, width * (phone ? 1 : 0.3 + 0.7 * share))}px`;
      big.style.fontSize = `${Math.min((phone ? width * (0.08 + 0.22 * share) : width * (0.038 + 0.15 * share)) * many, width / (text.length * (0.52 + 0.12 * share)))}px`;
      big.style.fontWeight = grow && !calm.matches ? '200' : weight(share);
      big.dataset.w = weight(share);
      button.setAttribute('aria-pressed', String(word === selection.pick));
      button.onclick = () => {
        selection.pick = word;
        for (const other of all('button', wall)) other.setAttribute('aria-pressed', String(other === button));
        drawWho();
      };
      return button;
    }),
  );
  if (grow)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        for (const big of all('.big-w', wall)) big.style.fontWeight = big.dataset.w ?? '';
      }),
    );
  drawWho();
}

export function drawMaps(): void {
  if (!selection.near.length || $('[data-view=maps]').hidden) return;
  if (!maps.length) maps = createMaps($('[data-maps]'), drawMaps);
  drawLists();
  const word = data.index.get(selection.word) ?? 0;
  for (const map of maps) {
    map.show(map.side ? selection.mapB : selection.mapA, word, selection.near).catch(() => {
      map.near.textContent = 'The map didn’t load. Reload the page to try again.';
    });
  }
}

export function setupWall(): void {
  onSelection(() => {
    if ($('[data-view=maps]').hidden) return;
    drawWall(true);
    drawMaps();
  });
}
