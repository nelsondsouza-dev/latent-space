import { endings, type Finding, type Index, link, pair, type Rows } from './findings';
import { save } from './notebook';
import { get, method, name } from './research-ui';
import { track as trackEvent } from './track';

export function compare(index: Index, load: (w: string) => Promise<Rows>) {
  const { models, words, version } = index;
  const main = get('main');
  const tour = ['sicily', 'ruby', 'single', 'love', 'venus', 'midnight', 'blue', 'chess', 'fox'].filter((w) => words.includes(w));
  let word: string, a: number, b: number, active: number, rows: Rows;
  const fragment = (w: string, i = a, j = b) => `#${new URLSearchParams({ w, m: models[i].id, vs: models[j].id, version })}`;
  const picker = (side: string) =>
    `<label><span aria-hidden="true"></span><select aria-label="${side} model">${models.map((m, k) => `<option value="${k}">${name(m)}</option>`).join('')}</select><small></small></label>`;
  main.innerHTML = `<div id="unavailable" role="alert"></div>
 <section id="question">
 <div class="pickers">${picker('Left')}${picker('Right')}</div>
 <div class="split">
 <h1>Closest to <button id="anchor" aria-expanded="false" aria-controls="search"></button></h1>
 <button class="winner"></button>
 <button class="winner"></button>
 </div>
 <form id="search" hidden><input type="search" autocomplete="off" aria-label="Search for a word" placeholder="Type a word" spellcheck="false"><div id="matches"></div></form>
 <div class="summary"><p id="overlap" aria-live="polite"></p><p id="outside" role="note"></p><a id="another"></a></div>
 </section>
 <div id="lists">
 <div>
  <div id="result" aria-live="polite" aria-atomic="true"></div>
  <div id="chart"></div>
 </div>
 <small>Lines connect matches. Select a word to see its ranks.</small>
 <details id="all"><summary>See all ${models.length} models</summary><div></div></details>
 <div class="actions"><button id="save" class="solid">Save to my notebook</button><button id="copy">Copy finding link</button></div>
 <div role="status"></div>${method(index)}</div>`;
  const anchor = get('#anchor'),
    form = get<HTMLFormElement>('#search'),
    input = get<HTMLInputElement>('#search input');
  function suggestions() {
    const value = input.value.trim().toLowerCase();
    const options = value
      ? words
          .filter((w) => w.startsWith(value))
          .sort((x, y) => x.length - y.length)
          .slice(0, 6)
      : tour.slice(0, 5);
    get('#matches').innerHTML =
      options.map((w) => `<a href="${fragment(w)}">${w}</a>`).join('') || '<small role="status">No match. Try one word, like “bank”.</small>';
    get('#matches > :first-child').scrollIntoView({ block: 'nearest' });
  }
  function close() {
    form.hidden = true;
    anchor.setAttribute('aria-expanded', 'false');
  }
  anchor.onclick = () => {
    if (!form.hidden) return close();
    form.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    input.value = '';
    input.focus();
    suggestions();
  };
  input.oninput = suggestions;
  form.onsubmit = (e) => {
    e.preventDefault();
    form.querySelector('a')?.click();
  };
  form.onkeydown = (e) => {
    if (e.key === 'Escape') {
      close();
      anchor.focus();
    }
  };
  function dismiss(e: Event) {
    if (e.target instanceof Node && !form.contains(e.target) && !anchor.contains(e.target)) close();
  }
  document.addEventListener('click', dismiss);
  document.addEventListener('focusin', dismiss);
  window.addEventListener('resize', () => {
    if (document.activeElement !== anchor) return;
    const { top, bottom } = anchor.getBoundingClientRect();
    if (bottom > 0 && top < innerHeight) anchor.scrollIntoView({ block: 'nearest' });
  });
  const status = get('main [role=status]');
  const another = get<HTMLAnchorElement>('#another');
  function advance() {
    const nextWord = tour[(tour.indexOf(word) + 1) % tour.length];
    another.hidden = tour.length < 2;
    another.href = fragment(nextWord);
    another.textContent = `Next · ${nextWord} →`;
  }
  const winners = document.querySelectorAll<HTMLButtonElement>('.winner');
  const pickers = document.querySelectorAll<HTMLSelectElement>('.pickers select');
  pickers.forEach((s, side) => {
    s.onchange = () => {
      if (side === 0) a = +s.value;
      else b = +s.value;
      advance();
      draw();
    };
  });

  // Keep old links readable, then let native fragment navigation handle search, Back and Forward.
  if (location.search) history.replaceState(null, '', `${location.pathname}#${location.search.slice(1)}`);
  const unavailable = get('#unavailable');
  const question = get('#question');
  const lists = get('#lists');
  function problem(message: string) {
    question.hidden = lists.hidden = true;
    unavailable.innerHTML = message;
  }
  let request = 0;
  async function show() {
    const turn = ++request;
    const hash = location.hash;
    const q = new URLSearchParams(hash.slice(1));
    const wordId = words.indexOf(q.get('w')?.trim().toLowerCase() || 'sicily');
    const selected = [q.get('m') || pair[0], q.get('vs') || pair[1]];
    if (!q.get('vs') && selected[0] === selected[1]) selected[1] = pair[0];
    [a, b] = selected.map((id) => models.findIndex((m) => m.id === id));
    close();
    if ((q.has('version') && q.get('version') !== version) || a < 0 || b < 0 || a === b || wordId < 0) {
      return problem(
        '<h1>This comparison is unavailable.</h1><p>Check the word, models and data edition in your link.</p><a class="solid" href="./compare.html">Start a new comparison</a>',
      );
    }
    // Render only the vocabulary entry, never the text supplied by a link.
    word = words[wordId];
    unavailable.replaceChildren();
    question.hidden = lists.hidden = false;
    lists.inert = true;
    question.classList.add('pending');
    advance();
    anchor.textContent = word;
    anchor.setAttribute('aria-label', `Change word, currently ${word}`);
    if (turn > 1 && document.activeElement !== another) anchor.focus();
    get('#outside').textContent = '';
    const overlap = get('#overlap');
    overlap.textContent = 'Loading neighbours…';
    const next = await load(word).catch(() => null);
    if (turn !== request || hash !== location.hash) return;
    if (!next) {
      overlap.innerHTML = 'These lists couldn’t load. <button>Try again</button>';
      get('#overlap button').onclick = show;
      return;
    }
    rows = next;
    const track = q.get('track');
    active = track ? words.indexOf(track) : rows[a][0];
    if (!rows.some((row) => row.includes(active))) {
      problem('<h1>That neighbour isn’t in these lists.</h1><a class="solid">Open the two lists</a>');
      get<HTMLAnchorElement>('#unavailable a').href = fragment(word);
      return;
    }
    lists.inert = false;
    question.classList.remove('pending');
    draw();
    if (document.activeElement === anchor) {
      // Back can restore a scroll position from a different orientation without changing focus.
      anchor.scrollIntoView({ block: 'nearest' });
      get('#result').scrollIntoView({ block: 'nearest' });
    }
  }
  // All models are in the loaded block. Keep both native controls mounted and focused.
  function draw() {
    const left = rows[a],
      right = rows[b];
    const shared = left.filter((id) => right.includes(id));
    winners.forEach((button, side) => {
      const id = (side ? right : left)[0];
      const count = rows.filter((row) => row[0] === id).length;
      button.dataset.id = String(id);
      button.innerHTML = `<strong>${words[id]}</strong> <small>First in ${count} of ${models.length}</small>`;
      button.setAttribute('aria-label', `${button.textContent} models, including ${name(models[side ? b : a])}`);
    });
    pickers.forEach((s, side) => {
      s.selectedIndex = side === 0 ? a : b;
      const model = models[side === 0 ? a : b];
      const label = s.labels[0];
      get('span', label).textContent = name(model);
      get('small', label).textContent = `Layer ${model.layer}`;
      for (const option of s.options) option.disabled = option.index === (side === 0 ? b : a);
    });
    get<HTMLAnchorElement>('#explore').href = `./?${new URLSearchParams({ m: models[a].id })}`;
    const list = (row: number[]) =>
      row
        .map((id, i) => {
          const rank = String(i + 1).padStart(2, '0');
          const model = name(models[row === left ? a : b]);
          const count = rows.filter((r) => r.includes(id)).length;
          return `<button aria-label="Rank ${rank} ${words[id]} in ${model}, top ten in ${count} of ${models.length} models" data-id="${id}" class="${shared.includes(id) ? 'both' : ''}"><small>${rank}</small> <span>${words[id]}</span><i style="--fraction:${count / models.length}"></i></button>`;
        })
        .join('');
    const lines = shared
      .map((id, i) => {
        const y = left.indexOf(id) * 44 + 22,
          z = right.indexOf(id) * 44 + 22;
        return `<g data-link="${id}" class="c${i % 4}"><path d="M0 ${y} C140 ${y} 200 ${z} 340 ${z}"/><circle cy="${y}" r="4"/><circle cx="340" cy="${z}" r="4"/></g>`;
      })
      .join('');
    get('.split').classList.toggle(
      'stack',
      [word, words[left[0]], words[right[0]]].some((w) => w.length > 9),
    );
    get('#overlap').innerHTML = word.endsWith('ly')
      ? `<b>${endings(words, left)}</b> vs <b>${endings(words, right)}</b> end in <b>–ly</b>`
      : shared.length === 1
        ? `Only <b>${words[shared[0]]}</b> in both`
        : `<b>${shared.length} of 10</b> in common`;
    const chart = get('#chart');
    chart.classList.toggle(
      'long',
      [...left, ...right].some((id) => words[id].length >= 12),
    );
    chart.innerHTML = `<div>${list(left)}</div><svg aria-hidden="true" viewBox="0 0 340 440" preserveAspectRatio="none">${lines}</svg><div>${list(right)}</div>`;
    for (const btn of main.querySelectorAll<HTMLButtonElement>('[data-id]')) {
      btn.onclick = () => {
        active = Number(btn.dataset.id);
        update(shared.length);
      };
    }
    update(shared.length);
  }
  function update(sharedCount: number) {
    const f: Finding = { version, word, models: [models[a].id, models[b].id], track: words[active] };
    const inPair = rows[a].includes(active) || rows[b].includes(active);
    const saveButton = get<HTMLButtonElement>('#save');
    saveButton.disabled = !inPair;
    const ranks = rows.map((row) => row.indexOf(active) + 1);
    const seen = ranks.filter(Boolean).length;
    const first = ranks.filter((r) => r === 1).length;
    history.replaceState(null, '', new URL(link(f), location.href).hash);
    status.textContent = inPair ? '' : 'Choose a word in either list to save this comparison.';
    get('#outside').textContent = inPair ? '' : `They share ${sharedCount} of 10. Neither list includes “${f.track}”.`;
    for (const btn of main.querySelectorAll<HTMLButtonElement>('[data-id]')) btn.setAttribute('aria-pressed', String(Number(btn.dataset.id) === active));
    for (const g of document.querySelectorAll('[data-link]')) g.classList.toggle('selected', g.getAttribute('data-link') === String(active));
    get('#result').innerHTML =
      `<p><b>${f.track}</b> near <b>${word}</b> <span>Top ten in <b>${seen} of ${models.length}</b> models · First in ${first}</span></p>
  <small>Bars count models listing each word.</small>`;
    get('#all div').innerHTML =
      `<p>Each rank is for ${f.track} near ${word}. Ranks beyond ten are unknown. Select a model to put it on the left.</p>` +
      models
        .map(
          (m, i) =>
            `<a href="${fragment(word, i, i === b || (!ranks[b] && i !== a) ? a : b)}&track=${encodeURIComponent(f.track)}"><span>${name(m)} · L${m.layer}</span><b>${ranks[i] ? `#${ranks[i]}` : 'Outside ten'}</b></a>`,
        )
        .join('');
    get('#save').onclick = () => {
      try {
        save(f);
        status.innerHTML = 'Saved in this browser. <a href="./learnings.html#notebook">Open notebook →</a>';
      } catch {
        status.textContent = 'Couldn’t save in this browser. Copy the finding link instead.';
      }
    };
    get('#copy').onclick = async () => {
      trackEvent('share_used', { where: 'finding' });
      try {
        await navigator.clipboard.writeText(location.href);
        status.textContent = 'Link copied';
      } catch {
        status.textContent = 'Copy this page’s address to share your finding.';
      }
    };
  }
  window.addEventListener('hashchange', show);
  return show();
}
