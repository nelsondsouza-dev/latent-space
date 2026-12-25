// The research pages, and plain charts for their numbers. Every number is written next to its mark.

import { $, all, calm, el, KOFI, living, onView, PORTFOLIO, REPO } from './core';
import { artwork, FIELD } from './covers';
import { EXTRA, FIGS, type Figure, NOTES, type Note } from './notes-data';
import { dockToys, placeToys } from './toys';

const number = (n: number) => n.toLocaleString('en');

function barRow([label, value, of, hot]: [string, number, number, number]): HTMLElement {
  const fill = el('span', { className: `fill${hot ? ' hot' : ''}` });
  fill.style.width = `${(value / of) * 100}%`;
  return el(
    'div',
    { className: 'bar' },
    el('span', { textContent: label }),
    el('b', {}, number(value), el('small', { textContent: ` of ${number(of)}` })),
    el('div', { className: 'track' }, fill),
  );
}

function shiftRow([label, before, after]: [string, number, number]): HTMLElement {
  const line = el('div', { className: 'line' }, el('i', { className: 'run' }), el('i', { className: 'from' }), el('i', { className: 'to' }));
  line.style.cssText = `--a:${before}%;--b:${after}%`;
  if (after < before) line.classList.add('none');
  return el('div', { className: 'bar' }, el('span', { textContent: label }), el('b', {}, el('small', { textContent: `${before}% to ` }), `${after}%`), line);
}

function figure(f: Figure): HTMLElement {
  const box = el('figure', { className: 'chart' }, el('h3', { textContent: f.title }));
  for (const row of f.bars ?? []) box.append(barRow(row));
  for (const row of f.shift ?? []) box.append(shiftRow(row));
  if (f.parts) {
    const bar = el('div', { className: 'parts' });
    const key = el('ul');
    f.parts.forEach(([label, value], i) => {
      const part = el('i');
      part.style.flexGrow = String(value);
      part.dataset.c = String(i);
      bar.append(part);
      const swatch = el('i');
      swatch.dataset.c = String(i);
      key.append(el('li', {}, swatch, el('b', { textContent: number(value) }), label));
    });
    box.append(bar, key);
  }
  box.append(el('figcaption', { textContent: f.cap }));
  if (calm.matches) box.classList.add('in');
  else onView(box, () => box.classList.add('in'), 0.3);
  return box;
}

function teaser(n: Note, i: number, lead: boolean): HTMLAnchorElement {
  return el(
    'a',
    { className: `story-row${lead ? ' lead-story' : ''}`, href: `#note-${i + 1}` },
    el('div', { className: 'plate' }, artwork(i)),
    el(
      'div',
      { className: 'words' },
      living('span', n.n, n.s, 'num'),
      el('h2', { textContent: n.find }),
      el('p', { textContent: n.short }),
      el('p', { textContent: n.miss }),
      el('p', { className: 'date', textContent: n.date }),
    ),
  );
}

// one quiet way to support the project, the same wherever it appears
function support(): HTMLElement {
  return el(
    'p',
    { className: 'support' },
    'I’m ',
    el('a', { href: PORTFOLIO, textContent: 'Nelson Dsouza' }),
    '. I built this and open-sourced it. If it’s useful to you, you can ',
    el('a', { href: KOFI, textContent: 'support it on Ko-fi' }),
    '.',
  );
}

function section(heading: string, text: string): HTMLElement {
  return el('div', {}, el('h2', { textContent: heading }), el('p', { textContent: text }));
}

/** Builds the page of note i (0 to 4). */
export function showNote(i: number): void {
  const n = NOTES[i];
  const extra = EXTRA[i];
  const view = $('[data-view=note]');
  const next = (i + 4) % 5;
  const slot = el('div', { className: 'slot' });
  slot.dataset.slot = extra.toy;
  // take the experiments out first, or replacing this page would destroy the one it holds
  dockToys();
  const opener = el(
    'section',
    { className: 'opener' },
    artwork(i),
    el(
      'div',
      { className: 'wrap' },
      el('a', { className: 'back', href: '#research', textContent: 'All research' }),
      el('h2', { className: 'page-title', textContent: n.find }),
    ),
  );
  opener.style.background = FIELD[i];
  view.replaceChildren(
    opener,
    el(
      'section',
      { className: 'note-head' },
      el(
        'div',
        { className: 'wrap' },
        el(
          'div',
          { className: 'answer' },
          living('p', n.n, n.s, 'num'),
          el(
            'div',
            {},
            el('p', { className: 'gist', textContent: n.short }),
            el('p', { className: 'date' }, el('a', { href: PORTFOLIO, textContent: 'Nelson Dsouza' }), `, ${n.date}`),
          ),
        ),
      ),
    ),
    el(
      'section',
      { className: 'body-sec' },
      el(
        'div',
        { className: 'wrap body' },
        el('div', { className: 'told' }, section('What I did', n.did), section('What didn’t work', n.failed), section('What this doesn’t show', n.limit)),
        el('div', { className: 'trybox' }, el('h2', { textContent: extra.try }), slot),
        el('div', { className: 'charts' }, ...FIGS[i].map(figure)),
        el(
          'div',
          {},
          el('h2', { textContent: 'Check it, or break it' }),
          el('p', {
            textContent:
              'The full note has the method, the tables and the file fingerprints. If you repeat it and get something else, that is worth publishing too.',
          }),
          el(
            'div',
            { className: 'row' },
            el('a', { className: 'btn', href: `/research-notes/${n.slug}`, textContent: 'Read the full note' }),
            el('a', { className: 'btn line', href: `${REPO}/blob/main/web/research-notes/${n.slug}.md`, textContent: 'See its source' }),
          ),
          el('p', { className: 'small', textContent: `Published as “${n.title}${/[?]$/.test(n.title) ? '' : '.'}”` }),
        ),
        support(),
      ),
    ),
    el('section', { className: 'white' }, el('div', { className: 'wrap' }, teaser(NOTES[next], next, true))),
  );
  placeToys(view);
  if (extra.run) $(`[data-run=${extra.run}]`).click();
}

export function setupNotes(): void {
  [4, 3, 2, 1, 0].forEach((i, k) => {
    $('[data-notes]').append(teaser(NOTES[i], i, k === 0));
  });
  for (const host of all('[data-support]')) host.replaceWith(support());
}
