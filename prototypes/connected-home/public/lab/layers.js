'use strict';
const samples = atlas.samples;
const examples = [
  ['bank', 'banker'],
  ['milk', 'sugar'],
  ['home', 'house'],
  ['love', 'hate'],
  ['cat', 'cats'],
];
let modelLayer = 0,
  topic = 0,
  watch = 'banker',
  stepLayer = 0,
  forecast = '',
  autoLayer;
const paramsL = history.state?.layerParams ? new URLSearchParams(history.state.layerParams) : queryLab;
if (paramsL.get('version') === graph.edition && samples[+paramsL.get('model')] && examples[+paramsL.get('pair')]) {
  modelLayer = +paramsL.get('model');
  topic = +paramsL.get('pair');
  watch = examples[topic][1];
  if (samples[modelLayer].rows[topic].some((r) => r.includes(paramsL.get('watch')))) watch = paramsL.get('watch');
  if (paramsL.has('step')) {
    forecast = 'Shared view';
    stepLayer = Math.max(0, Math.min(+paramsL.get('step') || 0, samples[modelLayer].ls.length - 1)) | 0;
  }
}
function startLayers() {
  const a = examples[topic][0];
  const model = modelsLab[modelLayer],
    { ls, rows } = samples[modelLayer];
  const opts = [...new Set([examples[topic][1], ...rows[topic].flat()])];
  rootLab.innerHTML = `<div class="eyeline">The life of a word</div><div class="selects">
 <select aria-label="Source word" id="layerA">${examples.map(([w], i) => `<option value="${i}" ${topic === i ? 'selected' : ''}>${w}</option>`).join('')}</select>→
 <select id="watch" aria-label="Track neighbour">${opts.map((w) => `<option ${w === watch ? 'selected' : ''}>${w}</option>`).join('')}</select>
 <select id="layerM" aria-label="Model">${modelsLab.map((m, i) => `<option value="${i}" ${i === modelLayer ? 'selected' : ''}>${m.name}</option>`).join('')}</select></div>
 <div class="layer-scroll" role="region" aria-label="Sampled layer rankings" tabindex="0"><div class="chart" id="life"></div></div><h1></h1><p></p><div id="layerActions"></div><div id="layerLinks"></div>`;
  elLab('#life').style.minWidth = 68 + 44 * (ls.length - 1) + 'px';
  const ranks = rows[topic].map((r) => r.indexOf(watch) + 1);
  function draw() {
    const w = Math.max(290, elLab('#life').clientWidth),
      h = w < 510 ? 215 : 276;
    const x = (i) => 45 + ((w - 67) * i) / (ls.length - 1),
      y = (r) => 18 + ((h - 75) * ((r || 12) - 1)) / 11;
    const path = ranks.map((r, i) => (!r ? '' : `${i && ranks[i - 1] ? 'L' : 'M'}${x(i)},${y(r)}`)).join(' ');
    elLab('#life').innerHTML =
      `<svg width="100%" viewBox="0 0 ${w} ${h}" role="img" aria-label="Rank at each sampled layer. Outside means absent from the top ten.">${[1, 5, 10, 0].map((r) => `<text x="1" y="${y(r) + 4}">${r ? '#' + r : 'Out'}</text><path d="M28 ${y(r)}H${w - 4}" stroke="var(--line)" stroke-dasharray="3 4"/>`).join('')}
  ${forecast ? `<path d="${path}" fill="none" stroke="var(--ice)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
  ${ls.map((l, i) => `<text x="${x(i)}" y="${h - 14}" text-anchor="middle">L${l}</text>`).join('')}</svg>` +
      ls
        .map(
          (l, i) =>
            `<button class="step-dot" data-step="${i}" aria-label="Layer ${l}${forecast ? ' ' + fmt(ranks[i]) : ''}" style="left:${(x(i) / w) * 100}%;top:${(y(forecast ? ranks[i] : 6) / h) * 100}%" ${forecast ? '' : 'disabled'} aria-pressed="${!!forecast && i === stepLayer}">${forecast ? ranks[i] || '–' : '?'}</button>`,
        )
        .join('');
    if (!forecast) {
      history.replaceState(null, '');
      elLab('#stage h1').textContent = `Does ${watch} keep climbing?`;
      elLab('#stage h1+p').textContent =
        `Guess how its rank changes among the ten words closest to ${a}. Higher on the chart means closer.`;
      elLab('#layerActions').innerHTML =
        `<div class="acts">${action('climb', 'Never slips back')}${action('dip', 'Slips back')}${action('absent', 'Always outside')}</div>`;
      return;
    }
    const scroller = elLab('.layer-scroll');
    scroller.scrollLeft = x(stepLayer) - scroller.clientWidth / 2;
    const l = ls[stepLayer],
      r = ranks[stepLayer],
      sequence = ranks.map((n) => n || 11);
    history.replaceState({ layerParams: { pair: topic, watch, step: stepLayer, model: modelLayer, version: graph.edition } }, '');
    const label = sequence.every((n) => n === 11)
      ? 'Always outside'
      : sequence.some((v, j) => j && v > sequence[j - 1])
        ? 'Slips back'
        : 'Never slips back';
    elLab('#stage h1').textContent = `Layer ${l} · ${watch} ${r ? 'ranks #' + r : 'is outside the ten'}`;
    elLab('#stage h1+p').textContent =
      `${label}. ${forecast === 'Shared view' ? 'Shared view' : 'You predicted “' + forecast + '”'}. Gaps mark missing ranks. We only measured the labelled layers.`;
    if (!elLab('#layerStep')) {
      elLab('#layerActions').innerHTML =
        `<label class="scale">Layer<input id="layerStep" aria-label="Sampled layer" type="range" min="0" max="${ls.length - 1}"><output></output></label><div id="nearList"></div><div class="acts">${action('play', 'Play layers', 'solid')}${action('copy', 'Copy result')}${action('restart', 'Try again')}</div>`;
      elLab('#layerStep').oninput = (e) => {
        stop();
        stepLayer = +e.target.value;
        draw();
      };
    }
    elLab('#layerStep').value = stepLayer;
    elLab('#layerStep').setAttribute('aria-valuetext', 'Layer ' + l);
    elLab('#layerActions output').textContent = l;
    elLab('#nearList').innerHTML = rows[topic][stepLayer]
      .map((v, j) => `<button data-word="${v}" class="${v === watch ? 'selected' : ''}">${j + 1} ${v}</button>`)
      .join('');
    elLab('#layerLinks').innerHTML =
      `<div class="relatedTools">${go(mapLink(a, modelLayer, l), 'Map at layer ' + l)}${go(compareLink(a, watch, modelLayer), 'Compare at default layer ' + model.layer)}</div>`;
  }
  function stop() {
    clearInterval(autoLayer);
    autoLayer = null;
    const b = elLab('[data-do=play]');
    if (b) b.textContent = 'Play layers';
  }
  rootLab.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const k = b.dataset.do;
    if (k === 'copy') {
      const u = new URL(
        urlLab('layers', { pair: topic, watch, step: stepLayer, model: modelLayer, version: graph.edition }),
        location.href,
      );
      stop();
      await copyLab(u.href, b);
      return;
    }
    if (k === 'play') {
      if (autoLayer) {
        stop();
        return;
      }
      if (stepLayer === ls.length - 1) stepLayer = 0;
      draw();
      b.textContent = 'Pause';
      autoLayer = setInterval(() => {
        stepLayer++;
        draw();
        if (stepLayer === ls.length - 1) stop();
      }, 850);
      return;
    }
    stop();
    if (b.dataset.step != null) {
      stepLayer = +b.dataset.step;
      draw();
      elLab(`[data-step="${stepLayer}"]`).focus({ preventScroll: true });
      return;
    }
    if (b.dataset.word) {
      watch = b.dataset.word;
      startLayers();
      return;
    }
    if (k === 'restart') {
      forecast = '';
      stepLayer = 0;
      startLayers();
      return;
    }
    if (!forecast) {
      forecast = b.textContent;
      stepLayer = ls.indexOf(model.layer);
      draw();
    }
  };
  rootLab.onchange = (e) => {
    if (e.target.tagName !== 'SELECT') return;
    stop();
    forecast = '';
    stepLayer = 0;
    if (e.target.id === 'layerA') topic = +e.target.value;
    if (e.target.id === 'layerM') modelLayer = +e.target.value;
    watch = e.target.id === 'watch' ? e.target.value : examples[topic][1];
    startLayers();
  };
  window.onresize = draw;
  draw();
}
startLayers();
