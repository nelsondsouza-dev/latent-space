// Pages, routing and small page-wide things.
import { drawBubble } from './bubble';
import { $, all, calm, el, weight } from './core';
import { stopFilm } from './film';
import { startJourney } from './journey';
import { startMoons } from './moons';
import { showNote } from './notes';
import { data } from './store';
import { resizeStory, resumeStory, startStory } from './story';
import { placeToys } from './toys';
import { drawMaps, drawWall } from './wall';

const PAGES = ['maps', 'play', 'research', 'open'];

let first = true;
/** Where each page was left by a link, so Back can return to it. */
const left = new Map<string, number>();
let followed = false;
let storyBegun = false;

function showHome(): void {
  if (storyBegun) {
    resumeStory();
    return;
  }
  storyBegun = true;
  startStory().catch(() => {
    $('#cap-model').textContent = '';
    $('#story').classList.add('plain');
  });
}

// What a page needs the word lists for. Before they arrive there is nothing to do; routeWithData() comes back to it.
function enliven(view: string): void {
  if (!data.words.length) return;
  if (view === 'maps') {
    drawWall(true);
    drawMaps();
  } else if (view === 'home') showHome();
  else if (view === 'play') {
    startJourney();
    startMoons();
  }
}

/** Shows the page the address names: #home, #maps, #play, #research, #open, #note-1 to 5, or a section of any of them. */
export function route(): void {
  const asked = location.hash.slice(1);
  // the skip link only moves the focus, but a reload can arrive with its address
  if (asked === 'main' && !first) return;
  const hash = asked === 'main' ? '' : asked;
  const note = hash.match(/^note-([1-5])$/);
  const named = !note && !PAGES.includes(hash);
  const target = named && hash ? document.getElementById(hash) : null;
  const owner = target?.closest<HTMLElement>('.view')?.dataset.view ?? 'home';
  const view = note ? 'note' : named ? owner : hash;
  stopFilm();
  for (const page of all('.view')) page.hidden = page.dataset.view !== view;
  if (note) showNote(Number(note[1]) - 1);
  else placeToys($(`[data-view=${view}]`));
  document.body.dataset.at = view;
  for (const link of all<HTMLAnchorElement>('.nav a,#more a')) {
    if (link.hash === `#${view === 'note' ? 'research' : view}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const spot = hash === 'home' ? null : target;
  const place = followed ? undefined : left.get(location.hash);
  followed = false;
  if (place !== undefined) scrollTo({ top: place, behavior: 'instant' });
  else if (spot) spot.scrollIntoView({ behavior: 'instant' });
  else if (!first) scrollTo({ top: 0, behavior: 'instant' });
  if (!first) (spot ?? $('#main')).focus({ preventScroll: true });
  first = false;
  enliven(view);
}

/** Brings the page on show to life once the word lists have arrived. It leaves the scroll, the focus and a playing film alone. */
export function routeWithData(): void {
  enliven(document.body.dataset.at ?? 'home');
}

function setupMenu(): void {
  const menu = $('#menu');
  const more = $('#more');
  // the open menu covers the page, so nothing under it can take the focus
  const cover = (covered: boolean) => {
    for (const part of all('main,footer')) part.inert = covered;
    document.body.classList.toggle('locked', covered);
  };
  const shut = () => {
    more.hidden = true;
    menu.setAttribute('aria-expanded', 'false');
    menu.textContent = 'Menu';
    cover(false);
  };
  menu.onclick = () => {
    if (!more.hidden) {
      shut();
      return;
    }
    more.hidden = false;
    menu.setAttribute('aria-expanded', 'true');
    menu.textContent = 'Close';
    cover(true);
    more.querySelector('a')?.focus();
  };
  more.onclick = (event) => {
    if (event.target instanceof Element && event.target.closest('a')) shut();
  };
  // the menu is only for narrow screens, and a page opened with Back comes with it closed
  matchMedia('(min-width: 860px)').addEventListener('change', shut);
  addEventListener('hashchange', shut);
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !more.hidden) {
      shut();
      menu.focus();
    }
  });
}

// the large name in the footer, one letter heavier than the last
function setupMark(): void {
  for (const mark of all('[data-mark]'))
    [...'adaptiveweights'].forEach((letter, i) => {
      const span = el('span', { textContent: letter, ariaHidden: 'true' });
      span.style.fontWeight = weight(i / 14);
      mark.append(span);
    });
}

function setupCopy(): void {
  const button = $('#copy');
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText($('.code').textContent ?? '');
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Copy blocked. Select the text instead';
    }
    setTimeout(() => {
      button.textContent = 'Copy the commands';
    }, 2500);
  };
}

// headings, text and pictures rise once as they come into view
function setupRise(): void {
  const items = all('.rise');
  if (calm.matches) {
    for (const item of items) item.classList.add('in');
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in');
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.12 },
  );
  for (const item of items) observer.observe(item);
}

function watchWidth(): void {
  let timer = 0;
  let width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === width) return;
    width = innerWidth;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const view = document.body.dataset.at;
      if (view === 'home') {
        resizeStory();
        drawBubble();
      }
      if (view === 'maps') drawWall();
    }, 120);
  });
}

/** Says that something is missing, on whichever page is on show, with the one way to put it right. */
export function askToReload(problem: string): void {
  if (document.querySelector('.notice')) return;
  document.body.append(
    el(
      'div',
      { className: 'notice', role: 'alert' },
      el('p', { textContent: problem }),
      el('button', { className: 'btn gold', type: 'button', textContent: 'Reload', onclick: () => location.reload() }),
    ),
  );
}

export function setupSite(): void {
  setupMark();
  setupCopy();
  setupMenu();
  setupRise();
  watchWidth();
  document.addEventListener(
    'click',
    (event) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
      if (!link || link.hash === location.hash || event.ctrlKey || event.metaKey || event.shiftKey) return;
      left.set(location.hash, scrollY);
      followed = true;
    },
    true,
  );
  addEventListener('hashchange', route);
  // a phone can take the graphics away from a page it has put to sleep; the event does not bubble
  document.addEventListener('webglcontextlost', () => askToReload('The word maps stopped drawing.'), true);
}
