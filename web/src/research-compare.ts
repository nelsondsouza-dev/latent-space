import { evidence, type Finding, type Index, link, pair, type Rows } from './findings';
import { save } from './notebook';
import { get, method, name } from './research-ui';

export async function compare(index: Index, load: (w: string) => Promise<Rows>) {
  const { models, words, version } = index;
  const q = new URLSearchParams(location.search);
  const word = q.get('w')?.trim().toLowerCase() || 'sicily';
  const main = get('main');
  const selected = [q.get('m') || pair[0], q.get('vs') || pair[1]];
  if (!q.get('vs') && selected[0] === selected[1]) selected[1] = pair[0];
  const [a, b] = selected.map((id) => models.findIndex((m) => m.id === id));
  if ((q.has('version') && q.get('version') !== version) || a < 0 || b < 0 || a === b || !words.includes(word)) {
    main.innerHTML =
      '<h1>This comparison is unavailable.</h1><p>Check the word, models and data edition in your link.</p><a class="solid" href="./compare.html">Start a new comparison</a>';
    return;
  }
  const rows = await load(word);
  const left = rows[a],
    right = rows[b];
  const shared = left.filter((id) => right.includes(id));
  const track = q.get('track');
  let active = track ? words.indexOf(track) : (shared[0] ?? left[0]);
  if (!rows.some((row) => row.includes(active))) {
    q.delete('track');
    main.innerHTML = '<h1>That neighbour isn’t in these lists.</h1><a class="solid">Open the two lists</a>';
    get<HTMLAnchorElement>('main a').href = `?${q}`;
    return;
  }
  const query = (w: string, i = a, j = b) => `?${new URLSearchParams({ w, m: models[i].id, vs: models[j].id, version })}`;
  get<HTMLAnchorElement>('#explore').href = `./${query(word)}`;
  const list = (row: number[]) =>
    row
      .map(
        (id, i) =>
          `<button aria-label="${words[id]}, rank ${i + 1} in ${name(models[row === left ? a : b])}" data-id="${id}" class="${shared.includes(id) ? 'both' : ''}"><small>${String(i + 1).padStart(2, '0')}</small><span>${words[id]}</span></button>`,
      )
      .join('');
  const picker = (i: number, j: number) =>
    `<label><span aria-hidden="true">${name(models[i])} ⌄</span><select aria-label="${i === a ? 'Left' : 'Right'} model">${models.map((m, k) => `<option value="${k}" ${k === j ? 'disabled' : ''} ${k === i ? 'selected' : ''}>${name(m)}</option>`).join('')}</select><small>Layer ${models[i].layer}</small></label>`;
  const lines = shared
    .map((id, i) => {
      const y = left.indexOf(id) * 44 + 22,
        z = right.indexOf(id) * 44 + 22;
      return `<g data-link="${id}" class="c${i % 4}"><path d="M0 ${y} C140 ${y} 200 ${z} 340 ${z}"/><circle cy="${y}" r="4"/><circle cx="340" cy="${z}" r="4"/></g>`;
    })
    .join('');
  main.innerHTML = `<section id="question">
 <h1>Closest words to <button id="anchor" aria-label="Change word, currently ${word}" aria-expanded="false">${word}</button></h1>
 <form id="search" hidden><input type="search" autocomplete="off" aria-label="Search for a word" placeholder="Type a word" spellcheck="false"><div id="matches"></div></form>
 <p>${shared.length === 1 ? `Only <b>${words[shared[0]]}</b> appears in both lists.` : shared.length ? `They share <b>${shared.length} of 10</b> neighbours.` : 'These lists have no words in common.'}
 ${left[0] === right[0] ? `Both rank <b>${words[left[0]]}</b> first.` : `The closest words are <b>${words[left[0]]}</b> and <b>${words[right[0]]}</b>.`}</p>
 </section>
 <p id="outside" role="note"></p>
 <div class="pickers">${picker(a, b)}${picker(b, a)}</div>
 <div id="chart" class="${[...left, ...right].some((id) => words[id].length >= 12) ? 'long' : ''}"><div>${list(left)}</div><svg aria-hidden="true" viewBox="0 0 340 440" preserveAspectRatio="none">${lines}</svg><div>${list(right)}</div></div>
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
  document.querySelectorAll('select').forEach((s, side) => {
    s.onchange = () => {
      const i = side === 0 ? +s.value : a;
      const j = side === 0 ? b : +s.value;
      location.replace(`${query(word, i, j)}&track=${words[active]}`);
    };
  });
  const status = get('main [role=status]');
  const buttons = document.querySelectorAll<HTMLButtonElement>('#chart button');
  function update() {
    const f: Finding = { version, word, models: [models[a].id, models[b].id], track: words[active] };
    const inPair = left.includes(active) || right.includes(active);
    const saveButton = get<HTMLButtonElement>('#save');
    saveButton.disabled = !inPair;
    const ranks = rows.map((row) => row.indexOf(active) + 1);
    const { seen, first } = inPair ? evidence(index, rows, f) : { seen: ranks.filter(Boolean).length, first: ranks.filter((r) => r === 1).length };
    history.replaceState(null, '', link(f).replace('./compare.html', location.pathname));
    status.textContent = inPair ? '' : 'Choose a word in either list to save this comparison.';
    get('#outside').textContent = inPair ? '' : `Neither model puts “${f.track}” in its top ten. Choose another word below or switch models.`;
    for (const btn of buttons) btn.setAttribute('aria-pressed', String(Number(btn.dataset.id) === active));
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
      try {
        await navigator.clipboard.writeText(location.href);
        status.textContent = 'Link copied';
      } catch {
        status.textContent = 'Copy this page’s address to share your finding.';
      }
    };
  }
  for (const btn of buttons)
    btn.onclick = () => {
      active = Number(btn.dataset.id);
      update();
      const result = get('#all summary');
      const tabs = get('.site-bar nav');
      const edge = getComputedStyle(tabs).position === 'fixed' ? tabs.getBoundingClientRect().top : innerHeight;
      if (result.getBoundingClientRect().bottom > edge)
        result.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    };
  update();
}
