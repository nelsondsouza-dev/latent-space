import { endings, examples, type Index, link, pair, type Study } from './findings';
import { notebook } from './notebook';
import { get, method, name } from './research-ui';

export function journal(index: Index, study: Study) {
  const { words, models, version } = index;
  const ids = pair.map((id) => models.findIndex((m) => m.id === id));
  const nouns = study.nouns.map((id) => words[id]);
  const cutoffs = [3, 5, 7];
  const total = models.length;
  const compareUrl = (w: string, track = '') => `./compare.html#${new URLSearchParams({ w, version, ...(track ? { track } : {}) })}`;
  let word = examples[0];
  let threshold = 5;
  const group = (list: string[]) => list.map((w) => `<button aria-pressed="false">${w}</button>`).join('');
  const fields = document.querySelector<HTMLElement>('#fields');
  const showFields = fields?.dataset.version === version;
  const reviewed = study.reviewed
    .map(
      ({ finding: f, seen, first }) =>
        `<a class="entry" href="${link(f)}"><strong>${f.word} → ${f.track}</strong><span>Top ten in ${seen} of ${total} models · First in ${first} ↗</span></a>`,
    )
    .join('');
  get('main').innerHTML = `<h1>What we’ve learned</h1>
 <p>We gave ${total} models the same ${words.length.toLocaleString('en-US')} words. Do they group words by spelling or meaning? ${showFields ? '<a href="#fields">More studies ↓</a>' : ''}</p>
 <article id="puzzle">
 <div id="intro" aria-live="polite"></div>
 <div class="choices" id="words">Try another word ${group(examples)}</div>
 <div id="pair"></div><div id="takeaway"></div>
 <figure id="range">
 <figcaption id="typical"></figcaption>
 <div id="threshold" class="choices" role="group" aria-label="Minimum number of neighbours ending in ly">Count models with at least this many “ly” endings in their top ten <span>${group(cutoffs.map(String))}</span></div>
 <div id="survey" aria-live="polite" aria-atomic="true"></div>
 </figure>
 <div class="actions"><a class="solid" id="compare">Compare these lists →</a><button id="investigate" aria-expanded="false" aria-controls="study">Check all ${nouns.length} nouns ↓</button></div>
 <section id="study" hidden>
 <h2>How do the models differ?</h2>
 <p>We checked all ${nouns.length} words ending in “ly” whose primary WordNet tag here is a noun.</p>
 <p id="totals"></p>
 <details><summary>Check every word</summary><p>For each word, compare the number of “ly” endings in two top tens. A tick marks a list that meets the cutoff. The last column counts all models that qualify.</p><div id="nouns"></div></details>
 <h2>Does the layer matter?</h2>
 <p>Each layer is a step in processing the word. Choose a sampled step to see how its list changes. At layer zero, words ending in the same token can tie.</p>
 <div id="layers"></div>
 <details><summary>What could explain this?</summary>
 <p>A shared ending might bring words closer. It might also reflect how a model splits text into tokens. A word like “Italy” shares both spelling and geography with “Sicily”.</p>
 <p>We picked the cutoff after noticing the pattern. Tags are imperfect, and this is one sentence template. A stronger test would fix a cutoff first, match words by length and frequency, then repeat in different sentences.</p></details>
 </section></article>
 <section id="directions"><h2>Does it go both ways?</h2>
 <p>Counts show how many models put the second word in the first word’s top ten. Two words have the same similarity in either direction. Each competes with a different set of neighbours for ten places.</p>
 ${study.directions
   .map(
     ({ word: w, track, forward, reverse, first }) => `<div class="entry">
 <a href="${compareUrl(w, track)}">${w} → ${track} <b>${forward}/${total}</b></a>
 <a href="${compareUrl(track, w)}">${track} → ${w} <b>${reverse}/${total}</b></a>
 <small>${first === 1 ? 'One ranks' : `${first} rank`} ${track} first for ${w}.</small></div>`,
   )
   .join('')}
 </section>
 <section id="community"><h2>From readers</h2>${reviewed || '<p>Found a pattern or a counterexample? Save it in Compare and propose it from your notebook. Reviewed findings appear here.</p>'}
 <a href="./compare.html">Explore a word →</a></section>
 <section id="notebook"></section>${method(index)}
 <p class="privacy">This site uses Google Analytics to count visits and see which features get used. It sets cookies outside Europe only, never in the EU, EEA, UK or Switzerland. It never sends words you type, your notes or your searches.</p>`;
  if (fields && showFields) {
    get('#directions').before(fields);
    fields.hidden = false;
    if (location.hash === '#fields') fields.scrollIntoView();
  }
  const highlight = (id: number) => {
    const w = words[id];
    return w.endsWith('ly') ? `${w.slice(0, -2)}<mark>ly</mark>` : w;
  };
  function illustrate(row: number[]) {
    return `<div class="meter">${row.map((i) => `<i class="${words[i].endsWith('ly') ? 'match' : ''}"></i>`).join('')}<strong>${endings(words, row)}<small> / 10</small></strong></div>
  <div class="tokens">${row.map((i) => `<span>${highlight(i)}</span>`).join('')}</div>`;
  }
  function survey() {
    thresholdButtons.forEach((el, i) => {
      el.setAttribute('aria-pressed', String(cutoffs[i] === threshold));
    });
    const counts = models.map((_, i) => study.counts.filter((row) => row[i] >= threshold).length);
    const [a, b] = ids;
    const scores = study.counts.map((row) => row.filter((n) => n >= threshold).length);
    const selected = scores[nouns.indexOf(word)];
    const title = word[0].toUpperCase() + word.slice(1);
    get('#typical').textContent = `How typical is ${title}?`;
    const bars = [word, 'family', 'easterly', 'weekly', 'monthly', 'yearly']
      .filter((w) => nouns.includes(w))
      .map((w) => {
        const score = scores[nouns.indexOf(w)];
        return `<div><span>${w === word ? title : w}</span><i aria-hidden="true" style="--count:${score}"></i><b>${score}/${total}</b></div>`;
      })
      .join('');
    get('#survey').innerHTML = `<div class="bars" style="--total:${total}">${bars}</div>
  <p><b>${scores.filter((n) => n > selected).length} of ${nouns.length} nouns</b> meet this cutoff in more models than ${title}. Spelling and meaning can overlap, as in “weekly” and “monthly”.</p>`;
    get('#totals').innerHTML =
      `At a cutoff of ${threshold}, <b>${counts[a]} of ${nouns.length}</b> qualify in DeepSeek and <b>${counts[b]}</b> in Gemma. Across all ${total} models, the range is ${Math.min(...counts)} to ${Math.max(...counts)}.`;
    get('#nouns').innerHTML =
      `<div><span>Word</span><span>DeepSeek</span><span>Gemma</span><span>Models</span></div>` +
      nouns
        .map(
          (w, i) =>
            `<a href="${compareUrl(w)}">${w}${ids.map((j, k) => `<span data-label="${k ? 'Gemma' : 'DeepSeek'}">${study.counts[i][j]} ${study.counts[i][j] >= threshold ? '✓' : ''}</span>`).join('')}<span data-label="Models">${scores[i]}/${total}</span></a>`,
        )
        .join('');
  }
  function show() {
    const { rows, depth } = study.examples[word];
    const [a, b] = ids.map((i) => rows[i]);
    const x = endings(words, a),
      y = endings(words, b);
    const title = word[0].toUpperCase() + word.slice(1);
    get('#intro').innerHTML = `<h2>${word === 'sicily' ? 'Why is “sickly” so close to “Sicily”?' : `What changes with “${title}”?`}</h2>
  <p>For ${title}, DeepSeek ranks <b>${words[a[0]]}</b> first. Gemma puts <b>${words[b[0]]}</b> first. Could the last two letters matter?</p>`;
    exampleButtons.forEach((el, i) => {
      el.setAttribute('aria-pressed', String(examples[i] === word));
    });
    get('#pair').innerHTML = ids
      .map((i) => `<div><div class="model"><b>${name(models[i])}</b><small>Layer ${models[i].layer}</small></div>${illustrate(rows[i])}</div>`)
      .join('');
    const sightings = rows.filter((row) => row.includes(a[0])).length;
    get('#takeaway').innerHTML =
      `<p><b>${x} of DeepSeek’s ten neighbours end in “ly”, compared with ${y} in Gemma.</b> “${words[a[0]]}” makes the top ten in <b>${sightings} of ${total}</b> models.</p>`;
    survey();
    get<HTMLAnchorElement>('#compare').href = compareUrl(word, words[a[0]]);
    const layers = get('#layers');
    layers.innerHTML = depth
      .map(
        (samples, i) =>
          `<section><label>${name(models[ids[i]])}<select aria-label="${name(models[ids[i]])} layer">${samples.map(({ layer }, j) => `<option value="${j}" ${models[ids[i]].layer === layer ? 'selected' : ''}>Layer ${layer}${models[ids[i]].layer === layer ? ' · default' : ''}</option>`).join('')}</select></label><div aria-live="polite"></div></section>`,
      )
      .join('');
    layers.querySelectorAll('select').forEach((s, i) => {
      const paint = () => {
        get('div', layers.children[i]).innerHTML = illustrate(depth[i][Number(s.value)].row);
      };
      s.onchange = paint;
      paint();
    });
  }
  const exampleButtons = document.querySelectorAll<HTMLButtonElement>('#words button');
  exampleButtons.forEach((el, i) => {
    const example = examples[i];
    el.onclick = () => {
      word = example;
      show();
    };
  });
  const thresholdButtons = document.querySelectorAll<HTMLButtonElement>('#threshold button');
  thresholdButtons.forEach((el, i) => {
    el.onclick = () => {
      threshold = cutoffs[i];
      survey();
    };
  });
  const investigate = get('#investigate'),
    section = get('#study');
  investigate.onclick = () => {
    section.hidden = !section.hidden;
    investigate.setAttribute('aria-expanded', String(!section.hidden));
    investigate.textContent = section.hidden ? `Check all ${nouns.length} nouns ↓` : 'Close investigation ↑';
    if (!section.hidden) investigate.scrollIntoView({ block: 'start' });
  };
  // Restore the row the reader followed, even when Back rebuilds the document.
  const saved = history.state?.study;
  if (saved && examples.includes(saved.word) && cutoffs.includes(saved.threshold)) {
    word = saved.word;
    threshold = saved.threshold;
  }
  show();
  const table = get<HTMLDetailsElement>('#study details');
  const rows = () => Array.from(table.querySelectorAll('a'));
  table.onclick = (event) => {
    const link = event.target instanceof Element && event.target.closest('a');
    if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey)
      history.replaceState({ ...history.state, study: { word, threshold, row: nouns[rows().indexOf(link)] } }, '');
  };
  const row = saved && rows()[nouns.indexOf(saved.row)];
  if (row) {
    table.open = true;
    investigate.click();
    row.focus();
    row.scrollIntoView({ block: 'center' });
    history.replaceState({ ...history.state, study: null }, '');
  }
  notebook(version);
}
