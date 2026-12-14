'use strict';
const id = chapter[0],
  rootLab = document.querySelector('#stage'),
  dLab = document.querySelector('#details');
const elLab = (q) => document.querySelector(q),
  modelsLab = graph.models,
  reduceLab = matchMedia('(prefers-reduced-motion: reduce)');
const lookup = (i, w) => graph.row(i, w),
  rank = (i, a, b) => lookup(i, a).indexOf(b) + 1;
const fmt = (r) => (r ? '#' + r : 'Outside ten');
const go = (href, t, cl = '') => `<a class="act ${cl}" href="${href}">${t}</a>`;
const action = (key, t, cl = '') => `<button type="button" class="act ${cl}" data-do="${key}">${t}</button>`;
const bounds = (label, min, max, val, kind = 'limit') =>
  `<label class="scale"><span>${label}</span><input aria-label="${label}" data-range="${kind}" type="range" min="${min}" max="${max}" value="${val}"><output>${val}</output></label>`;
const labLink = (page, o) => './' + page + '?' + new URLSearchParams({ ...o, via: id });
const mapLink = (w, i = 0, l) => labLink('', { w, m: modelsLab[i].id, ...(l == null ? {} : { layer: l }) });
function compareLink(w, v, i = 2, j = 8) {
  const track = v && modelsLab.some((_, m) => rank(m, w, v)) ? v : null;
  return labLink('compare.html', {
    w,
    ...(track ? { track } : {}),
    m: modelsLab[i].id,
    vs: modelsLab[i === j ? (i + 1) % 28 : j].id,
    version: graph.edition,
  });
}
function journeyLink(from, to, preferred) {
  if ([from, to].some((w) => atlas.hidden.includes(w))) return null;
  const ids = Array.from(new Set([preferred, ...modelsLab.keys()])).filter(
    (i) => i != null && graph.routes(i, from, to, 10).some((p) => !p.some((w) => atlas.hidden.includes(w))),
  );
  if (!ids.length) return null;
  const play = Array.from(new Set([...ids, ...modelsLab.keys()]))
    .slice(0, 4)
    .map((i) => modelsLab[i].id);
  return labLink('journey.html', { from, to, m: play[0], play: play.join(',') });
}
function relatedTools(from, to, i = 2, limit = 10) {
  if (limit !== 10) {
    elLab('.site-bar #explore').href = mapLink(from, i);
    elLab('.site-bar #compare-lists').href = './compare.html';
    elLab('.site-bar .journey').href = './journey.html';
    return '<div class="relatedTools">' + go(mapLink(from, i), 'Map ' + from) + action('ten', 'Restore 10 choices for Journey') + '</div>';
  }
  const game = journeyLink(from, to, i);
  const path = graph.routes(i, from, to)[0] || modelsLab.map((m, j) => graph.routes(j, from, to)[0]).find(Boolean);
  const target = path?.[1] || to;
  const chosen = modelsLab.some((_, j) => rank(j, from, target));
  const comp = compareLink(from, target, i, i === 8 ? 2 : 8);
  elLab('.site-bar #explore').href = mapLink(from, i);
  elLab('.site-bar #compare-lists').href = comp;
  elLab('.site-bar .journey').href = game || './journey.html';
  return `<div class="relatedTools">${go(mapLink(from, i), 'Map ' + from)}${go(comp, chosen ? 'Compare ' + from + ' → ' + target : 'Compare ' + from)}${game ? go(game, 'Play ' + from + ' → ' + to) : ''}</div>`;
}
function details(title, body) {
  dLab.innerHTML = `<div class="dbar"><h2 id="details-title">${title}</h2><button aria-label="Close" data-do="dismiss">×</button></div>${body}`;
  if (!dLab.open) dLab.showModal();
  dLab.scrollTop = 0;
}
function labHelp() {
  details(
    'How it works',
    `<p>Each model saw the same prompt, “The word is …”, for 30,000 English words. A neighbour is one of the ten closest word representations by cosine similarity. Related meanings, spelling and even opposites can bring words together.</p>
 <p>Each step follows one list forward. Reverse links can differ. A missing entry means we don’t know the rank beyond ten. Model counts describe this set of 28, including related models.</p>
 <p>The moving particles are illustrations except where a diagram labels a measurement. The cat experiment uses actual 3D coordinates. All rankings come from the original higher-dimensional space.</p>
 <p>Use the page links to inspect a word or play a route. Those links put the selected words in the destination URL. Private notes stay out of links. Journey saves progress in this browser.</p><small>Edition ${graph.edition} · wordfreq by Robyn Speer · CC BY-SA 4.0</small>`,
  );
}
elLab('#manual').onclick = labHelp;
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-do=ten]')) {
    const r = elLab('#near');
    r.value = 10;
    r.dispatchEvent(new Event('input', { bubbles: true }));
    r.focus();
  }
  if (e.target === dLab || e.target.closest('[data-do=dismiss]')) dLab.close();
});
function toggleLab() {
  const night = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = night ? 'dark' : 'light';
  try {
    localStorage.setItem('ls-theme', night ? 'dark' : 'light');
  } catch {}
}
const loadLab = (src) =>
  new Promise((ok, fail) => {
    const script = document.createElement('script');
    script.src = '/lab/' + src + '.js';
    script.onload = ok;
    script.onerror = fail;
    document.body.append(script);
  });
const failedLab = () => {
  rootLab.innerHTML = '<h1>We couldn’t load this experiment.</h1><button class="act solid" onclick="location.reload()">Try again</button>';
};
async function openLab() {
  document.body.dataset.chapter = id;
  if (id === 'way') {
    elLab('#theme').onclick = toggleLab;
    await loadLab('way');
  } else if (id === 'home' || id === 'distance') {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/lab/paths.css';
    document.head.append(css);
    rootLab.id = 'homeArea';
    rootLab.replaceChildren(elLab('#home-template').content.cloneNode(true));
    elLab('#sound').hidden = false;
    for (const s of ['particles', 'sky', 'reveal', 'play']) await loadLab(s);
  } else {
    elLab('#theme').onclick = toggleLab;
    await loadLab(['cat', 'layers', 'poem', 'return'].includes(id) ? id : 'intuition');
  }
}
openLab().catch(failedLab);

async function copyLab(url, b) {
  try {
    await navigator.clipboard.writeText(url);
    b.textContent = 'Copied';
  } catch {
    details('Copy this link', '<input type="text" aria-label="Result link" readonly style="width:100%">');
    const input = dLab.querySelector('input');
    input.value = url;
    input.select();
  }
}
