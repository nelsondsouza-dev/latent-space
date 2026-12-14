'use strict';
const played = (queryLab.get('route') || 'milk.honey.sugar').split('.');
const permit = played.length > 1 && played.length <= 128 && played.every((v) => graph.has(v));
let route = permit ? played : ['milk', 'honey', 'sugar'];
const playedIndex = modelsLab.findIndex((m) => m.id === queryLab.get('model'));
const originModel = playedIndex < 0 ? 2 : playedIndex;
let backwards = history.state?.backwards ?? queryLab.get('reverse') === '1',
  opened = history.state?.opened ?? queryLab.has('reverse'),
  cut = history.state?.cut || Number(queryLab.get('limit')) || 10;
cut = Math.max(1, Math.min(10, Math.trunc(cut)));
function hops(list) {
  return list.slice(1).map((b, j) => [list[j], b]);
}
function score(list, k) {
  const pairs = hops(list);
  return modelsLab.map((_, i) =>
    pairs.map(([a, b]) => {
      const r = rank(i, a, b);
      return r <= k ? r : 0;
    }),
  );
}
function routeDraw() {
  history.replaceState({ backwards, opened, cut }, '');
  const order = backwards ? [...route].reverse() : route;
  const rows = score(order, cut),
    flip = score([...order].reverse(), cut);
  const total = (r) => r.filter((values) => values.every(Boolean)).length;
  const edges = hops(order);
  const first = edges[0];
  const saved = elLab('#cut');
  const caption = opened ? `${total(rows)} of 28 can follow this route.` : 'Can you retrace every step?';
  if (!saved) {
    rootLab.innerHTML = `<div class="eyeline">Can you get back?</div><h1></h1><p></p><div id="routeBoard"></div><div id="cut"></div><div id="turnActions"></div><div id="goRoute"></div>`;
  }
  elLab('#stage h1').textContent = caption;
  elLab('#stage h1+p').textContent = opened
    ? `In the other direction, ${total(flip)} can. Each row follows one step. Read down a column to follow the same model.`
    : `${modelsLab[originModel].name} · layer ${modelsLab[originModel].layer}. Will this model let you come back the same way?`;
  elLab('#routeBoard').innerHTML = edges
    .map(([a, b], j) => {
      const count = rows.filter((r) => r[j]).length;
      return `<button class="hop" data-hop="${j}"><span><em>${a}</em> <i>→</i> <em>${b}</em></span><span class="beads">${rows.map((r, i) => `<i class="${opened && r[j] ? 'lit' : ''} ${i === originModel ? 'chosen-model' : ''}"></i>`).join('')}</span><strong>${opened ? count : '?'}</strong></button>`;
    })
    .join('');
  if (!opened) {
    elLab('#routeBoard').inert = true;
    elLab('#turnActions').innerHTML = `<div class="acts">${action('yes', 'Yes, every step')}${action('no', 'I think it breaks')}</div>`;
    return;
  }
  elLab('#routeBoard').inert = false;
  if (!elLab('#cut input')) elLab('#cut').innerHTML = bounds('Words per list', 1, 10, cut);
  const missing = rows[originModel].findIndex((v) => !v);
  elLab('#turnActions').innerHTML =
    `<p>${modelsLab[originModel].name} ${missing < 0 ? 'keeps every step.' : `loses ${edges[missing].join(' → ')}.`} Pick a step to check the ranks.</p><div class="acts">${action('flip', backwards ? 'Go forward' : 'Reverse route', 'solid')}${action('copy', 'Copy evidence')}${action('restart', 'Reset')}</div>`;
  elLab('#goRoute').innerHTML =
    `<div class="relatedTools">${go(compareLink(...first, originModel), 'Compare ' + first.join(' → '))}${go(mapLink(first[0], originModel), 'Map ' + first[0])}${route.join('.') === 'milk.honey.sugar' ? go(journeyLink('milk', 'sugar', 2), 'Play milk → sugar') : ''}</div>`;
  elLab('.site-bar #compare-lists').href = compareLink(...first, originModel);
  elLab('.site-bar #explore').href = mapLink(first[0], originModel);
  rootLab.onclick = async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.hop != null) {
      const j = +btn.dataset.hop,
        [a, b] = edges[j];
      details(
        a + ' → ' + b,
        `<p>Cutoff ${cut}. Each row shows both directions at the model’s default layer. A dash means outside the top ten.</p>${go(compareLink(a, b, originModel), 'Open in Compare', 'solid')}` +
          modelsLab
            .map(
              (m, i) =>
                `<a href="${compareLink(a, b, i)}" class="data"><span>${m.name} · L${m.layer}</span><strong>→ ${rank(i, a, b) || '–'} &nbsp; ← ${rank(i, b, a) || '–'}</strong></a>`,
            )
            .join(''),
      );
    } else if (btn.dataset.do === 'flip') {
      backwards = !backwards;
      routeDraw();
      elLab('[data-do=flip]').focus({ preventScroll: true });
    } else if (btn.dataset.do === 'restart') {
      location.href = urlLab('return', { route: route.join('.'), model: modelsLab[originModel].id });
    } else if (btn.dataset.do === 'copy') {
      const url = new URL(
        urlLab('return', {
          route: route.join('.'),
          model: modelsLab[originModel].id,
          reverse: +backwards,
          limit: cut,
          version: graph.edition,
        }),
        location.href,
      );
      await copyLab(url.href, btn);
    }
  };
}
async function startReturn() {
  if (!permit || (queryLab.has('version') && queryLab.get('version') !== graph.edition) || (queryLab.has('model') && playedIndex < 0))
    throw Error();
  for (const w of route) await graph.ensure(w);
  if (!hops(route).every(([a, b]) => rank(originModel, a, b))) throw Error();
  rootLab.onclick = (e) => {
    if (e.target.closest('[data-do]')) {
      opened = true;
      backwards = true;
      routeDraw();
    }
  };
  rootLab.oninput = (e) => {
    cut = +e.target.value;
    elLab('#cut output').textContent = cut;
    routeDraw();
  };
  routeDraw();
}
startReturn().catch(() => {
  rootLab.innerHTML = '<h1>This route couldn’t be verified.</h1>' + go(urlLab('return'), 'Use milk → honey → sugar');
});
