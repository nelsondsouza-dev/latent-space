import { evidence, type Finding, type Index, link, pair, type Rows } from './findings';
import { save } from './notebook';
import { get, method, name } from './research-ui';
import { track as trackEvent } from './track';

export async function compare(index: Index, load: (w: string) => Promise<Rows>) {
  const { models, words, version } = index;
  const q = new URLSearchParams(location.search);
  const word = q.get('w')?.trim().toLowerCase() || 'sicily';
  const main = get('main');
  const selected = [q.get('m') || pair[0], q.get('vs') || pair[1]];
  if (!q.get('vs') && selected[0] === selected[1]) selected[1] = pair[0];
  let [a, b] = selected.map((id) => models.findIndex((m) => m.id === id));
  if ((q.has('version') && q.get('version') !== version) || a < 0 || b < 0 || a === b || !words.includes(word)) {
    main.innerHTML =
      '<h1>This comparison is unavailable.</h1><p>Check the word, models and data edition in your link.</p><a class="solid" href="./compare.html">Start a new comparison</a>';
    return;
  }
  const rows = await load(word);
  const firstShared = rows[a].find((id) => rows[b].includes(id));
  const track = q.get('track');
  let active = track ? words.indexOf(track) : (firstShared ?? rows[a][0]);
  if (!rows.some((row) => row.includes(active))) {
    q.delete('track');
    main.innerHTML = '<h1>That neighbour isn’t in these lists.</h1><a class="solid">Open the two lists</a>';
    get<HTMLAnchorElement>('main a').href = `?${q}`;
    return;
  }
  const query = (w: string, i = a, j = b) => `?${new URLSearchParams({ w, m: models[i].id, vs: models[j].id, version })}`;
  const picker = (i: number) =>
    `<label><span aria-hidden="true"></span><select aria-label="${i === a ? 'Left' : 'Right'} model">${models.map((m, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${name(m)}</option>`).join('')}</select><small></small></label>`;
  main.innerHTML = `<section id="question">
 <h1>Closest words to <button id="anchor" aria-label="Change word, currently ${word}" aria-expanded="false">${word}</button></h1>
 <form id="search" hidden><input type="search" autocomplete="off" aria-label="Search for a word" placeholder="Type a word" spellcheck="false"><div id="matches"></div></form>
 <div class="summary"><p id="overlap"></p><p id="outside" role="note"></p></div>
 </section>
 <div class="pickers">${picker(a)}${picker(b)}</div>
 <div id="chart"></div>
 <small>Select a word to see its rank across all ${models.length} models.</small>
 <div id="result" aria-live="polite"></div>
 <details id="all"><summary>See all ${models.length} models</summary><div></div></details>
 <div class="actions"><button id="save" class="solid">Save to my notebook</button><button id="copy">Copy finding link</button></div>
 <div role="status"></div>${method(index)}`;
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
      : ['sicily', 'python', 'love', 'crane', 'weather'];
    get('#matches').innerHTML = options.map((w) => `<a href="${query(w)}">${w}</a>`).join('') || '<small>No match. Try one word, like “bank”.</small>';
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
    suggestions();
    input.focus();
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
  document.addEventListener('click', (e) => {
    if (e.target instanceof Node && !form.contains(e.target) && !anchor.contains(e.target)) close();
  });
  const status = get('main [role=status]');
  const pickers = document.querySelectorAll<HTMLSelectElement>('.pickers select');
  pickers.forEach((s, side) => {
    s.onchange = () => {
      if (side === 0) a = +s.value;
      else b = +s.value;
      draw();
    };
  });
  // All models are in the loaded block. Keep both native controls mounted and focused.
  function draw() {
    const left = rows[a],
      right = rows[b];
    const shared = left.filter((id) => right.includes(id));
    pickers.forEach((s, side) => {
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
          return `<button aria-label="Rank ${rank} ${words[id]} in ${model}" data-id="${id}" class="${shared.includes(id) ? 'both' : ''}"><small>${rank}</small> <span>${words[id]}</span></button>`;
        })
        .join('');
    const lines = shared
      .map((id, i) => {
        const y = left.indexOf(id) * 44 + 22,
          z = right.indexOf(id) * 44 + 22;
        return `<g data-link="${id}" class="c${i % 4}"><path d="M0 ${y} C140 ${y} 200 ${z} 340 ${z}"/><circle cy="${y}" r="4"/><circle cx="340" cy="${z}" r="4"/></g>`;
      })
      .join('');
    get('#overlap').innerHTML =
      `${shared.length === 1 ? `Only <b>${words[shared[0]]}</b> appears in both lists.` : shared.length ? `They share <b>${shared.length} of 10</b> neighbours.` : 'These lists have no words in common.'}
 ${left[0] === right[0] ? `Both rank <b>${words[left[0]]}</b> first.` : `The closest words are <b>${words[left[0]]}</b> and <b>${words[right[0]]}</b>.`}`;
    const chart = get('#chart');
    chart.classList.toggle(
      'long',
      [...left, ...right].some((id) => words[id].length >= 12),
    );
    chart.innerHTML = `<div>${list(left)}</div><svg aria-hidden="true" viewBox="0 0 340 440" preserveAspectRatio="none">${lines}</svg><div>${list(right)}</div>`;
    for (const btn of chart.querySelectorAll('button')) {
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
    const { seen, first } = inPair ? evidence(index, rows, f) : { seen: ranks.filter(Boolean).length, first: ranks.filter((r) => r === 1).length };
    history.replaceState(null, '', link(f).replace('./compare.html', location.pathname));
    status.textContent = inPair ? '' : 'Choose a word in either list to save this comparison.';
    get('#outside').textContent = inPair ? '' : `They share ${sharedCount} of 10. Neither list includes “${f.track}”.`;
    for (const btn of document.querySelectorAll<HTMLButtonElement>('#chart button'))
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.id) === active));
    for (const g of document.querySelectorAll('[data-link]')) g.classList.toggle('selected', g.getAttribute('data-link') === String(active));
    get('#result').innerHTML =
      `<p><b>${f.track}</b> makes the top ten for <b>${word}</b> in <b>${seen} of ${models.length}</b> models. ${first === 1 ? 'One ranks' : `${first} rank`} it first.</p>
  <div class="ranks" aria-hidden="true">${ranks.map((r) => `<i class="${r === 1 ? 'first' : r ? 'in' : ''}"></i>`).join('')}</div>`;
    get('#all div').innerHTML =
      `<p>Each rank is for ${f.track} near ${word}. Select a model to put it on the left.</p>` +
      models
        .map(
          (m, i) =>
            `<a href="${query(word, i, i === b || (!ranks[b] && i !== a) ? a : b)}&track=${f.track}"><span>${name(m)} · L${m.layer}</span><b>${ranks[i] ? `#${ranks[i]}` : 'Outside ten'}</b></a>`,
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
  draw();
}
