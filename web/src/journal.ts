import { mountButter } from './butter-ui';
import { endings, examples, type Index, link, pair, type Study } from './findings';
import { notebook } from './notebook';
import { get, method, name } from './research-ui';
import { track } from './track';

export function journal(index: Index, study: Study) {
  const { words, models, version } = index;
  const ids = pair.map((id) => models.findIndex((m) => m.id === id));
  const nouns = study.nouns.map((id) => words[id]);
  const cutoffs = [3, 5, 7];
  const total = models.length;
  const compareUrl = (w: string, track = '') => `./compare#${new URLSearchParams({ w, version, ...(track ? { track } : {}) })}`;
  let word = examples[0];
  let threshold = 5;
  const group = (list: string[]) => list.map((w) => `<button aria-pressed="false">${w}</button>`).join('');
  const fields = document.querySelector<HTMLElement>('#fields');
  const reviewed = study.reviewed
    .map(
      ({ finding: f, seen, first }) =>
        `<a class="entry" href="${link(f)}"><strong>${f.word} → ${f.track}</strong><span>Top ten in ${seen} of ${total} models · First in ${first} ↗</span></a>`,
    )
    .join('');
  const main = get('main');
  main.replaceChildren(get('h1', main), get<HTMLTemplateElement>('#lesson').content);
  get('#words').innerHTML = group(examples);
  get('#threshold span').innerHTML = group(cutoffs.map(String));
  const investigateLabel = `Check all ${nouns.length} nouns ↓`;
  get('#investigate').textContent = investigateLabel;
  get('#word-count').textContent = words.length.toLocaleString('en-US');
  get('#model-count').textContent = String(total);
  if (reviewed) get('#community p').outerHTML = reviewed;
  main.insertAdjacentHTML('beforeend', method(index));
  get('#directions').insertAdjacentHTML(
    'beforeend',
    study.directions
      .map(
        ({ word: w, track, forward, reverse, first }) => `<div class="entry">
 <a href="${compareUrl(w, track)}">${w} → ${track} <b>${forward}/${total}</b></a>
 <a href="${compareUrl(track, w)}">${track} → ${w} <b>${reverse}/${total}</b></a>
 <small>${first === 1 ? 'One ranks' : `${first} rank`} ${track} first for ${w}.</small></div>`,
      )
      .join(''),
  );
  const slider = get<HTMLInputElement>('#scrub');
  const copy = get('#copy-step');
  const viewLink = () => `${location.origin}${location.pathname}#${new URLSearchParams({ example: word, step: slider.value, version })}`;
  copy.onclick = async () => {
    track('share_used', { where: 'view' });
    const url = viewLink();
    try {
      await navigator.clipboard.writeText(url);
      if (url === viewLink()) copy.textContent = 'Copied ✓';
    } catch {
      window.prompt('Copy this view', url);
    }
  };
  function explore(depth: Study['examples'][string]['depth']) {
    const last = depth[0].length - 1;
    get('#trace').hidden = copy.hidden = get('#proof').hidden = !last;
    if (!last) return;

    slider.max = String(last);
    const plot = get('#plot');
    depth.forEach((samples, i) => {
      plot.querySelectorAll('polyline')[i].setAttribute('points', samples.map(({ row }, j) => `${(100 * j) / last},${10 - endings(words, row)}`).join(' '));
    });
    const paint = () => {
      const j = slider.valueAsNumber;
      copy.textContent = 'Copy this view';
      plot.style.setProperty('--at', `${(100 * j) / last}%`);
      const readout = get('#readout');
      readout.innerHTML = depth
        .map((samples, i) => {
          const { layer, row } = samples[j];
          const n = endings(words, row);
          plot.querySelectorAll('i')[i].style.bottom = `${n * 10}%`;
          return `<div><span>${i ? 'Gemma' : 'DeepSeek'} <small>Layer ${layer}</small></span> <strong>${words[row[0]]}</strong> <b>${n} / 10</b></div>`;
        })
        .join(' ');
      slider.setAttribute('aria-valuetext', readout.textContent || '');
      get('#proof div').innerHTML = depth
        .map((samples, i) => `<section><b>${name(models[ids[i]])} · Layer ${samples[j].layer}</b>${illustrate(samples[j].row)}</section>`)
        .join('');
    };
    slider.oninput = paint;
    paint();
  }
  if (fields?.dataset.version === version) {
    get('#directions').before(fields);
    get('#lens a').hidden = false;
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
  const heading = () => word[0].toUpperCase() + word.slice(1);
  function survey() {
    thresholdButtons.forEach((el, i) => {
      el.setAttribute('aria-pressed', String(cutoffs[i] === threshold));
    });
    const counts = models.map((_, i) => study.counts.filter((row) => row[i] >= threshold).length);
    const [a, b] = ids;
    const scores = study.counts.map((row) => row.filter((n) => n >= threshold).length);
    const selected = scores[nouns.indexOf(word)];
    const title = heading();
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
    const title = heading();
    explore(depth);
    get('#intro span').textContent = title;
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
    investigate.textContent = section.hidden ? investigateLabel : 'Close investigation ↑';
    if (!section.hidden) investigate.scrollIntoView({ block: 'start' });
  };
  // Restore the row the reader followed, even when Back rebuilds the document.
  const saved = history.state?.study;
  if (saved && examples.includes(saved.word) && cutoffs.includes(saved.threshold)) {
    word = saved.word;
    threshold = saved.threshold;
  }
  function replay() {
    const params = new URLSearchParams(location.hash.slice(1));
    const requested = params.get('example');
    if (requested === null) {
      get('#missing-view').hidden = true;
      get('#puzzle').hidden = false;
      return false;
    }
    // Only pass words from the published lesson to the rendering code.
    const example = examples.find((w) => w === requested);
    const step = params.get('step') ?? '';
    const valid = params.get('version') === version && example !== undefined && /^\d+$/.test(step) && Number(step) < study.examples[example].depth[0].length;
    get('#missing-view').hidden = valid;
    get('#puzzle').hidden = !valid;
    if (valid) {
      word = example;
      slider.value = step;
      show();
    }
    return valid;
  }
  if (!replay()) show();
  window.addEventListener('hashchange', replay);
  if (study.sicilyStory && study.examples.sicily && !ids.includes(-1)) {
    const sicilyMeta = study.sicilyStory;
    const sicilySection = get('#sicily-story');
    const reveal = get('#sicily-reveal');
    const reverseBtn = get<HTMLButtonElement>('#sicily-reverse');
    const pickButtons = sicilySection.querySelectorAll<HTMLButtonElement>('[data-pick]');
    const fwdSic = study.examples.sicily.rows.map((r) => r.indexOf(sicilyMeta.sicilianId) + 1);
    const fwdSick = study.examples.sicily.rows.map((r) => r.indexOf(sicilyMeta.sicklyId) + 1);
    const fmtRank = (r: number) => (r ? `#${r}` : 'outside top 10');
    let guess: 'sicilian' | 'sickly' | 'skip' | null = null;
    let reversed = false;

    sicilySection.hidden = false;
    get('#jump-sicily').hidden = false;
    get('#sicily-all summary').textContent = `See all ${total} models`;

    const renderSicily = () => {
      const rSic = reversed ? sicilyMeta.revSicilian : fwdSic;
      const rSick = reversed ? sicilyMeta.revSickly : fwdSick;
      const dSic = fwdSic[ids[0]];
      const dSick = fwdSick[ids[0]];
      const gSic = fwdSic[ids[1]];
      if (guess === 'sickly') {
        get('#sicily-feedback').textContent =
          `Good catch — DeepSeek R1 puts “sickly” at ${fmtRank(dSick)} and “sicilian” at ${fmtRank(dSic)}, while Gemma 3 puts “sicilian” ${fmtRank(gSic)}. Spelling pattern (-ly) is a clue, not proof of meaning.`;
      } else if (guess === 'sicilian') {
        get('#sicily-feedback').textContent =
          `Most people guess “sicilian” — and Gemma 3 agrees (${fmtRank(gSic)}). DeepSeek R1 puts “sickly” at ${fmtRank(dSick)} ahead of “sicilian” (${fmtRank(dSic)}). Spelling pattern (-ly) is a clue, not proof of meaning.`;
      } else {
        get('#sicily-feedback').textContent =
          `DeepSeek R1 puts “sickly” at ${fmtRank(dSick)} and “sicilian” at ${fmtRank(dSic)}, while Gemma 3 puts “sicilian” ${fmtRank(gSic)}. Spelling pattern (-ly) is a clue, not proof of meaning.`;
      }

      reverseBtn.setAttribute('aria-pressed', String(reversed));
      reverseBtn.textContent = reversed ? 'Reversed: pair → Sicily' : 'Reverse: Sicily → pair';
      get<HTMLAnchorElement>('#sicily-compare').href =
        `./compare#${new URLSearchParams({ w: reversed ? 'sickly' : 'sicily', track: reversed ? 'sicily' : 'sickly', m: models[ids[0]].id, vs: models[ids[1]].id, version })}`;

      get('#sicily-cards').innerHTML = ids
        .map((i) => {
          const sRank = rSic[i];
          const kRank = rSick[i];
          let summary: string;
          if (reversed) {
            summary = `sicilian → sicily ${fmtRank(sRank)} · sickly → sicily ${fmtRank(kRank)}`;
          } else if (sRank && kRank) {
            summary = kRank < sRank ? `#${kRank} sickly · #${sRank} sicilian` : `#${sRank} sicilian · #${kRank} sickly`;
          } else if (sRank) {
            summary = `#${sRank} sicilian · sickly outside top 10`;
          } else if (kRank) {
            summary = `#${kRank} sickly · sicilian outside top 10`;
          } else {
            summary = 'both outside top 10';
          }
          return `<div class="sicily-card"><div class="model"><b>${name(models[i])}</b><small>Layer ${models[i].layer}</small></div><p>${summary}</p></div>`;
        })
        .join('');

      let sicWins = 0;
      let sickWins = 0;
      let neither = 0;
      const neitherNames: string[] = [];
      for (let i = 0; i < total; i++) {
        const s = rSic[i];
        const k = rSick[i];
        if (s > 0 && (k === 0 || s < k)) sicWins++;
        else if (k > 0 && (s === 0 || k < s)) sickWins++;
        else {
          neither++;
          neitherNames.push(models[i].name);
        }
      }
      const label = reversed ? 'pair → Sicily' : 'Sicily → pair';
      get('#sicily-tally').innerHTML = `<div class="sicily-bar" aria-hidden="true">
          <span class="seg-sic" style="flex:${sicWins}"></span>
          <span class="seg-sick" style="flex:${sickWins}"></span>
          <span class="seg-none" style="flex:${neither}"></span>
        </div>
        <p class="sicily-counts"><b>${total} models (${label}):</b> <span>Sicilian closer <b>${sicWins}</b></span> · <span>Sickly closer <b>${sickWins}</b></span> · <span>Neither <b>${neither}</b>${neitherNames.length ? ` (${neitherNames.join(', ')})` : ''}</span></p>`;

      get('#sicily-table').innerHTML =
        `<div class="sicily-row sicily-head"><span>Model</span><span>${reversed ? 'Sicilian → Sicily' : 'Sicilian'}</span><span>${reversed ? 'Sickly → Sicily' : 'Sickly'}</span></div>` +
        models
          .map(
            (m, i) =>
              `<div class="sicily-row"><span>${name(m)}</span><span data-label="${reversed ? 'Sicilian → Sicily' : 'Sicilian'}">${fmtRank(rSic[i])}</span><span data-label="${reversed ? 'Sickly → Sicily' : 'Sickly'}">${fmtRank(rSick[i])}</span></div>`,
          )
          .join('');
    };

    pickButtons.forEach((btn) => {
      btn.onclick = () => {
        const p = btn.dataset.pick as 'sicilian' | 'sickly' | 'skip';
        guess = p;
        pickButtons.forEach((b) => {
          b.setAttribute('aria-pressed', String(b === btn));
        });
        reveal.hidden = false;
        renderSicily();
        if (p === 'skip') get('#lens').scrollIntoView({ block: 'start' });
      };
    });

    reverseBtn.onclick = () => {
      reversed = !reversed;
      renderSicily();
    };

    if (new URLSearchParams(location.hash.slice(1)).has('example')) get('#lens').scrollIntoView({ block: 'start' });
  }
  mountButter(index);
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
