'use strict';
const chapters = [
  ['way', 'The way home', 'Can you get to kitchen and back?', 2],
  ['cat', 'Vanishing neighbourhood', 'Which dots disappear when you check the map?', 1],
  ['poem', 'A poem of neighbours', 'Write a poem, one nearby word at a time.', 3],
  ['layers', 'The life of a word', 'Follow a word through a model’s layers.', 2],
  ['tomorrow', 'Tomorrow', 'What if tomorrow leads back to yesterday?', 1],
  ['return', 'Can you get back?', 'Test the same route in reverse.', 1],
  ['home', 'Home', 'Compare your first thought with 28 models.', 1],
  ['first', 'First instinct', 'Would you pick family or house?', 1],
  ['distance', 'Distance', 'Find a connection between two words.', 2],
  ['love', 'Love', 'Does hate appear more often than joy?', 1],
  ['bank', 'Bank', 'Follow a word toward money or a river.', 1],
  ['mother', 'Mother', 'Predict the first word on each list.', 1],
];
const queryLab = new URLSearchParams(location.search);
const chapter = chapters.find((c) => c[0] === queryLab.get('chapter')) || chapters[0];
const isLab = location.pathname.endsWith('human.html');
const urlLab = (slug, extra = {}) => './human.html?' + new URLSearchParams({ chapter: slug, ...extra });
const shelfKey = 'aw-tabs:2ab34876:v1';
function shelf() {
  try {
    return JSON.parse(sessionStorage.getItem(shelfKey)) || {};
  } catch {
    return {};
  }
}
function saveLabProgress() {
  if (!isLab || !document.querySelector('body[data-chapter]')) return;
  const slug = chapter[0],
    s = shelf(),
    state = history.state;
  const active =
    state &&
    (state.way?.page > 0 ||
      state.kind ||
      state.answer ||
      state.poem ||
      state.layerParams ||
      state.opened ||
      state.picks?.length ||
      state.revealed ||
      state.catModel ||
      state.cut < 10);
  if (active) s[slug] = { state, at: Date.now(), args: slug === 'return' || slug === 'poem' ? location.search : '' };
  else delete s[slug];
  try {
    sessionStorage.setItem(shelfKey, JSON.stringify(s));
  } catch {}
}
const continueLink = (slug) => urlLab(slug, shelf()[slug] ? { resume: 1 } : {});
const artLab = (slug) => {
  const index = chapters.findIndex((c) => c[0] === slug);
  const loops = [2, 5, 6, 3, 1, 2, 4, 7, 2, 3, 4, 5][index];
  let strokes = '';
  for (let j = 0; j < 10; j++) {
    const pts = [];
    for (let z = 0; z <= 110; z++) {
      const u = (z * Math.PI) / 55,
        f = j / 9,
        t = u + f * 0.28;
      let r = 26 + (5 + f * 6) * Math.sin(loops * u + f * 2.8) + f * 3;
      let x = Math.cos(t) * r,
        y = Math.sin(t) * r;
      if (slug === 'way' || slug === 'return') {
        x = 36 * Math.cos(u);
        y = (22 + f * 10) * Math.sin(2 * u + f * 0.3) * 0.76 + x * (slug === 'way' ? -0.19 : 0.15);
      }
      if (slug === 'layers') {
        x = 33 * Math.cos(t);
        y = 12 * Math.sin(t) + 44 * f - 22 - x * 0.22;
      }
      if (slug === 'tomorrow') {
        x = 30 * Math.cos(u) + 5 * Math.cos(3 * t);
        y = 30 * Math.sin(u) + 6 * Math.sin(7 * t);
      }
      if (slug === 'poem') {
        x = 26 * Math.cos(u) + 8 * Math.sin(5 * t);
        y = 29 * Math.sin(u) + 6 * Math.sin(4 * t);
      }
      pts.push((x + 44).toFixed(1) + ',' + (y + 44).toFixed(1));
    }
    strokes += `<polyline points="${pts.join(' ')}" stroke="${j < 5 ? 'currentColor' : 'var(--sun)'}" ${j % 3 === 0 ? 'stroke-dasharray="1 3"' : ''}/>`;
  }
  return `<svg aria-hidden="true" class="specimen art-${slug}" width="64" height="64" viewBox="0 0 88 88" fill="none" stroke-width="1.1" stroke-linecap="round">${strokes}</svg>`;
};
function menuRow([slug, title, description, time], menu = false) {
  const current = menu && slug === chapter[0],
    saved = shelf()[slug];
  return `<a data-entry="${slug}" href="${continueLink(slug)}" ${current ? 'aria-current="page"' : ''}>${artLab(slug)}<span><strong>${title}</strong><small>${description}</small></span><span class="meta">${current ? '✓' : saved ? 'Resume' : menu ? '↗' : time + ' min'}</span></a>`;
}

if (window.inTrail) {
  // The connected investigation owns the five tabs.
} else if (isLab) {
  const slug = chapter[0],
    previous = shelf()[slug];
  if (queryLab.has('resume')) {
    queryLab.delete('resume');
    if (previous?.args)
      for (const [name, value] of new URLSearchParams(previous.args)) if (!['resume', 'chapter'].includes(name)) queryLab.set(name, value);
    history.replaceState(previous?.state || null, '', '?' + queryLab);
  }
  window.addEventListener('pagehide', saveLabProgress);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveLabProgress();
  });
  document.body.dataset.page = 'Experiments';
  document.title = chapter[1] + ' · Experiments · Latent Space';
  const selected = document.querySelector('#experiments');
  selected.setAttribute('aria-current', 'page');
  selected.setAttribute('aria-haspopup', 'dialog');
  selected.insertAdjacentHTML('afterbegin', '<i class="lens" aria-hidden="true"></i>');
  if (slug !== 'way')
    document.querySelector('#tour').innerHTML =
      `<button data-library aria-haspopup="dialog">${chapter[1]} <span aria-hidden="true">⌄</span></button>`;
  const library = document.createElement('dialog');
  library.id = 'library';
  library.setAttribute('aria-labelledby', 'libHeading');
  library.innerHTML = `<div class="lib-top"><strong id="libHeading">Experiments</strong><button type="button" aria-label="Close experiments">×</button></div><div class="lib-list"></div><div class="lib-end"><a href="./experiments.html">Explore the collection <span aria-hidden="true">→</span></a></div>`;
  document.body.append(library);
  const list = library.querySelector('.lib-list');
  const sheet = matchMedia('(max-width:680px), (max-height:540px)');
  const canMove = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let trigger, yStart;
  function position() {
    if (!library.open) return;
    if (sheet.matches) {
      library.style.left = '';
      library.style.top = '';
      return;
    }
    const r = document.querySelector('[data-library]')?.getBoundingClientRect() || selected.getBoundingClientRect();
    library.style.left = Math.max(8, Math.min(innerWidth - library.offsetWidth - 8, r.x + r.width / 2 - library.offsetWidth / 2)) + 'px';
    library.style.top = Math.max(10, Math.min(innerHeight - library.offsetHeight - 12, r.bottom + 8)) + 'px';
  }
  function openMenu(button, animated) {
    trigger = button;
    saveLabProgress();
    list.innerHTML = chapters.map((c) => menuRow(c, true)).join('');
    library.showModal();
    position();
    const row = list.querySelector('[aria-current]');
    list.scrollTop = Math.max(0, row.offsetTop - list.offsetTop - list.clientHeight / 3);
    if (animated && canMove())
      library.animate(
        [
          { opacity: 0, transform: sheet.matches ? 'translateY(36px)' : 'translateY(-5px) scale(.98)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 215, easing: 'cubic-bezier(.18,.8,.23,1)' },
      );
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-library],#experiments');
    if (!b || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    openMenu(b, e.detail > 0);
  });
  library.addEventListener('click', (e) => {
    if (e.target.closest('[aria-current]')) {
      e.preventDefault();
      library.close();
    } else if (e.target.closest('button')) library.close();
    else if (e.target === library) {
      const r = library.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) library.close();
    }
  });
  library.onclose = () => {
    library.style.transform = '';
    trigger?.focus({ preventScroll: true });
  };
  addEventListener('pageshow', () => {
    if (library.open) library.close();
  });
  addEventListener('resize', position);
  const handle = library.querySelector('.lib-top');
  handle.onpointerdown = (e) => {
    if (!sheet.matches || e.target.closest('button')) return;
    yStart = e.clientY;
    handle.setPointerCapture(e.pointerId);
  };
  handle.onpointermove = (e) => {
    if (yStart != null) library.style.transform = `translateY(${Math.max(0, e.clientY - yStart)}px)`;
  };
  handle.onpointerup = (e) => {
    if (yStart == null) return;
    if (e.clientY - yStart > 70) library.close();
    else if (canMove())
      library.animate([{ transform: library.style.transform || 'none' }, { transform: 'none' }], { duration: 165, easing: 'ease-out' });
    yStart = null;
    library.style.transform = '';
  };
  handle.onpointercancel = () => {
    yStart = null;
    library.style.transform = '';
  };
} else {
  const extra = {
    Journey: ['poem', 'Make a poem'],

    Learnings: ['layers', 'Try the layer explorer'],
  }[document.body.dataset.page];
  if (extra) {
    const target = document.body.dataset.page === 'Journey' ? document.querySelector('#rules') : document.querySelector('main');
    new MutationObserver((_, obs) => {
      if (target?.querySelector('h1') && !target.querySelector('.inline-lab')) {
        target.querySelector('h1').insertAdjacentHTML('beforebegin', `<a class="inline-lab" href="${urlLab(extra[0])}">${extra[1]} →</a>`);
        obs.disconnect();
      }
    }).observe(target, { childList: true, subtree: true });
    if (document.body.dataset.page === 'Journey')
      target.insertAdjacentHTML('beforeend', `<a class="inline-lab" href="${urlLab('poem')}">Make a poem →</a>`);
  }
}
if (!isLab && !window.inTrail) {
  const restore = () => {
    try {
      const saved = sessionStorage.getItem('aw-investigation-v1');
      if (!saved) return;
      const url = new URL(saved, location.href);
      if (url.origin !== location.origin || url.searchParams.get('trail') !== 'home') return;
      const map = document.querySelector('.invitation-lab a');
      if (map) {
        map.href = url;
        map.textContent = 'Resume the investigation →';
      }
      if (queryLab.has('backTrail')) {
        const brand = document.querySelector('.site-bar .brand');
        brand.href = url;
        brand.innerHTML = '← <span>Home <small>Investigation</small></span>';
        brand.setAttribute('aria-label', 'Home Investigation');
      }
    } catch {}
  };
  restore();
  addEventListener('pageshow', restore);
}
