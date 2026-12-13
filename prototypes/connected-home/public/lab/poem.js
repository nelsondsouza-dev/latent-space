'use strict';
const modelPoem = modelsLab[0];
const sample = ['rain', 'snow', 'winter', 'night', 'dawn'];
function lastComparison() {
  const w = poem.at(-2) || 'rain';
  return labLink('compare.html', {
    w,
    ...(poem.length > 1 ? { track: poem.at(-1) } : {}),
    m: modelPoem.id,
    vs: modelsLab[8].id,
    version: graph.edition,
  });
}
let poem = [],
  lines = new Set(),
  book,
  verses,
  poemFrame,
  poemRows;
function optionsPoem(w) {
  const slot = graph.words.indexOf(w) * 10;
  return Array.from(poemRows.slice(slot, slot + 10), (i) => graph.words[i]);
}
function drawPoem() {
  const width = book.width,
    height = book.height,
    g = book.getContext('2d');
  const dark = document.documentElement.dataset.theme === 'dark';
  const bg = dark ? '#0d101b' : '#fff9e9',
    ink = dark ? '#fffbf1' : '#272521',
    sun = dark ? '#ffb079' : '#ad4026',
    blue = dark ? '#82cfff' : '#07537d';
  g.fillStyle = bg;
  g.fillRect(0, 0, width, height);
  const last = poem.length - 1;
  const R = width * 0.41;
  g.save();
  g.translate(width / 2, height / 2);
  for (let j = 0; j < 4200; j++) {
    const f = j * 2.399963,
      phase = ((j * 41) % 197) / 197;
    const r = R * (0.937 + 0.045 * Math.sin(7 * f) + phase * 0.18 + 0.125 * Math.cos(f * (poem.length + 2) + phase));
    g.fillStyle = j % 4 === 0 ? sun : blue;
    g.globalAlpha = 0.34 + 0.55 * phase;
    g.beginPath();
    g.arc(Math.cos(f) * r, Math.sin(f) * r * 1.04, 1.1 + phase * 1.95, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  const paths = verses.map((v) => v.join(' '));
  g.font = 'italic 420 158px News, serif';
  const max = Math.max(...paths.map((t) => g.measureText(t).width));
  const size = Math.min(168, (158 * width * 0.68) / max, (height * 0.59) / paths.length);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  paths.forEach((v, i) => {
    g.font = `italic 420 ${size}px News, serif`;
    g.fillStyle = i === paths.length - 1 ? sun : ink;
    g.fillText(v, width / 2, height / 2 + (i - (paths.length - 1) * 0.5) * size * 1.1 + size * 0.095);
  });
  g.font = '500 30px system-ui';
  g.fillStyle = ink;
  g.fillText('A D A P T I V E   W E I G H T S', width / 2, 77);
  g.fillText(`${modelPoem.name}   ·   L${modelPoem.layer}   ·   ${last} ${last === 1 ? 'step' : 'steps'}`, width / 2, height - 76);
}
function updatePoem() {
  history.replaceState({ poem, lines: [...lines].join('.') }, '');
  verses = [[]];
  poem.forEach((w, i) => {
    if (i && lines.has(i)) verses.push([]);
    verses.at(-1).push(w);
  });
  drawPoem();
  book.setAttribute('aria-label', verses.map((v) => v.join(' ')).join(' / '));
  elLab('#verseline').innerHTML = poem
    .map(
      (v, i) =>
        `<button type="button" data-break="${i}" ${!i ? 'disabled' : ''} aria-pressed="${lines.has(i)}">${lines.has(i) ? '↵ ' : ''}${v}</button>`,
    )
    .join('');
  elLab('#nextWord').textContent = poem.length >= 16 ? 'The poem is full. Undo a turn to keep writing.' : `What follows ${poem.at(-1)}?`;
  elLab('#wordChoices').innerHTML =
    poem.length >= 16
      ? ''
      : optionsPoem(poem.at(-1))
          .map((w, i) => `<button class="act" data-word="${w}"><small>${i + 1}</small> ${w}</button>`)
          .join('');
  elLab('[data-do=undo]').disabled = poem.length === 1;
  elLab('[data-do=copy]').textContent = 'Copy poem link';
  elLab('#poemLinks').innerHTML =
    `<div class="relatedTools">${go(mapLink(poem.at(-1)), 'Map ' + poem.at(-1))}${go(lastComparison(), poem.length > 1 ? 'Compare the last step' : 'Compare rain')}</div>`;
  elLab('.site-bar #explore').href = mapLink(poem.at(-1));
  elLab('.site-bar #compare-lists').href = lastComparison();
}
async function writePoem() {
  const raw = await fetch('/data/' + modelPoem.nn);
  poemRows = new Uint16Array(await raw.arrayBuffer());
  if (!raw.ok || poemRows.length !== graph.words.length * 10) throw Error();
  poem = history.state?.poem || queryLab.get('words')?.split('.') || sample.slice();
  if (
    poem[0] !== 'rain' ||
    poem.length > 16 ||
    poem.some((w, i) => i && !optionsPoem(poem[i - 1]).includes(w)) ||
    (queryLab.has('version') && queryLab.get('version') !== graph.edition) ||
    (queryLab.has('m') && queryLab.get('m') !== modelPoem.id)
  )
    throw Error();
  lines = new Set(
    (history.state?.lines ?? queryLab.get('lines') ?? '2.4')
      .split('.')
      .map(Number)
      .filter((n) => n > 0 && n < poem.length && Number.isInteger(n)),
  );
  rootLab.innerHTML = `<div class="atelier"><canvas width="1600" height="1860" role="img"></canvas><section>
 <div class="eyeline">A poem of neighbours</div><h1 id="nextWord"></h1><p>Choose a word from Qwen’s top ten. Each choice changes the words that come next.</p>
 <div id="wordChoices" class="acts"></div><p>Tap a word below to start a line there. Tap again to join it.</p><div id="verseline"></div>
 <div class="acts">${action('undo', 'Undo')}${action('reset', 'Start with rain')}${action('evidence', 'See ranks')}</div>
 <div class="acts">${action('save', 'Save image', 'solid')}${action('copy', 'Copy poem link')}</div><div id="poemLinks"></div></section></div>`;
  book = elLab('.atelier canvas');
  await document.fonts.load('italic 420 92px News');
  updatePoem();
  elLab('#theme').addEventListener('click', drawPoem);
  rootLab.onclick = async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const { word, break: pos, do: k } = btn.dataset;
    if (word && poem.length < 16 && optionsPoem(poem.at(-1)).includes(word)) {
      poem.push(word);
    } else if (pos) {
      if (lines.has(+pos)) lines.delete(+pos);
      else lines.add(+pos);
    } else if (k === 'undo' && poem.length > 1) {
      lines.delete(poem.length - 1);
      poem.pop();
    } else if (k === 'reset') {
      poem = ['rain'];
      lines.clear();
    } else if (k === 'save') {
      const a = document.createElement('a');
      a.href = book.toDataURL();
      a.download = 'neighbour-poem.png';
      a.click();
      return;
    } else if (k === 'copy') {
      const u = new URL(
        urlLab('poem', { words: poem.join('.'), lines: [...lines].join('.'), m: modelPoem.id, version: graph.edition }),
        location.href,
      );
      await copyLab(u.href, btn);
      return;
    } else if (k === 'evidence') {
      details(
        'Retrace the poem',
        `<p>${modelPoem.name} · L${modelPoem.layer}. Each turn follows the original ten nearest words.</p>` +
          poem
            .slice(1)
            .map(
              (v, i) =>
                `<a class="data" href="${labLink('compare.html', { w: poem[i], track: v, m: modelPoem.id, vs: modelsLab[8].id, version: graph.edition })}"><span>${poem[i]} → ${v}</span><strong>#${optionsPoem(poem[i]).indexOf(v) + 1} →</strong></a>`,
            )
            .join(''),
      );
      return;
    }
    updatePoem();
    if (!reduceLab.matches)
      book.animate(
        [
          { opacity: 0.74, transform: 'scale(.988)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 260, easing: 'ease-out' },
      );
    if (pos) elLab(`[data-break="${pos}"]`).focus({ preventScroll: true });
  };
}
writePoem().catch(() => {
  rootLab.innerHTML = '<h1>This poem couldn’t be verified.</h1>' + go(urlLab('poem'), 'Open the original');
});
