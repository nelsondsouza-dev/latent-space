'use strict';
let catModel = history.state?.catModel ?? 0,
  points = [],
  phaseCat = 0,
  pickedCat = new Set(history.state?.picks || []),
  catFrame,
  angle = history.state?.angle ?? 0.72,
  busy = false,
  catReq = 0;
const catId = graph.words.indexOf('cat');
rootLab.innerHTML = `<div class="eyeline">The vanishing neighbourhood</div><h1>Which words really are close to cat?</h1><p>Pick any of the ten closest dots in 3D. Which will also make the model’s top ten?</p>
<div id="field"><canvas aria-label="3D neighbourhood of cat. Drag to rotate."></canvas><em>cat</em><span></span></div>
<div id="bets"></div><div id="checkCat" aria-live="polite"></div><div class="acts">${action('spin', 'Rotate')}${action('fade', 'Reveal the ten', 'solid')}<select aria-label="Model" id="catPick">${[0, 2, 8].map((i) => `<option value="${i}">${modelsLab[i].name}</option>`)}</select></div><div id="catLinks"></div>`;
const fieldLab = elLab('#field canvas'),
  catG = fieldLab.getContext('2d');
function catPaint() {
  const w = fieldLab.clientWidth,
    h = fieldLab.clientHeight,
    dpr = Math.min(devicePixelRatio, 3);
  if (fieldLab.width !== Math.round(w * dpr) || fieldLab.height !== Math.round(h * dpr)) {
    fieldLab.width = Math.round(w * dpr);
    fieldLab.height = Math.round(h * dpr);
    catG.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const g = catG,
    dark = document.documentElement.dataset.theme === 'dark',
    c = Math.cos(angle),
    s = Math.sin(angle);
  g.clearRect(0, 0, w, h);
  if (!points.length) return;
  history.replaceState({ catModel, angle, picks: [...pickedCat], revealed: phaseCat === 1 }, '');
  const scale =
    Math.min(w * 0.43, h * 0.44) /
    Math.exp(Math.log(points[700].d) * (1 - phaseCat) + Math.log(points.filter((p) => p.nn).at(-1).d) * phaseCat);
  const projected = (p) => [w / 2 + scale * (p.x * c + p.z * s), h / 2 + scale * (p.y * 0.88 + 0.47 * (p.x * s - p.z * c))];
  g.fillStyle = dark ? '#88c6ff' : '#194f87';
  g.globalAlpha = (1 - phaseCat) * 0.64;
  if (phaseCat < 1)
    for (const p of points) {
      const [x, y] = projected(p);
      if (x < 0 || y < 0 || x > w || y > h) continue;
      const r = p.rank <= 100 ? 2.25 : 1.45;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  const labelled = points.filter((p) => p.nn || p.rank <= 10);
  const target = points.filter((p) => (phaseCat > 0.5 ? p.nn : p.rank <= 10)).sort((a, b) => projected(a)[0] - projected(b)[0]);
  const side = [target.slice(0, 5), target.slice(5)].map((col) => col.sort((a, b) => projected(a)[1] - projected(b)[1]));
  for (const p of labelled) {
    const [x, y] = projected(p);
    if (x < 0 || y < 0 || x > w || y > h) continue;
    const hot = pickedCat.has(p.w),
      color = hot ? (dark ? '#ffaf7f' : '#ae411d') : dark ? '#6be2cf' : '#006858';
    const amount = (p.rank <= 10 ? 1 - phaseCat : 0) + (p.nn ? phaseCat : 0);
    if (amount <= 0) continue;
    g.fillStyle = g.strokeStyle = color;
    if (phaseCat && p.nn) {
      g.globalAlpha = phaseCat * 0.4;
      g.beginPath();
      g.moveTo(w / 2, h / 2);
      g.lineTo(x, y);
      g.stroke();
    }
    g.globalAlpha = amount;
    g.beginPath();
    g.arc(x, y, hot ? 6 : 4, 0, Math.PI * 2);
    g.fill();
    g.font = '600 15px system-ui';
    const word = p.w,
      tw = g.measureText(word).width + 12;
    const right = side[1].includes(p),
      index = side[right ? 1 : 0].indexOf(p);
    if (index < 0) continue;
    const extent = Math.min(w * 0.47, h * 0.84);
    const tx = right ? w / 2 + extent - tw : w / 2 - extent;
    const ty = h * (0.11 + 0.174 * index) - 8;
    g.globalAlpha = amount * 0.55;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(tx + tw / 2, ty + 9);
    g.stroke();
    g.beginPath();
    g.arc(x, y, 9, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = amount;
    g.fillStyle = dark ? '#14171f' : '#fff9e9';
    g.fillRect(tx, ty, tw, 18);
    g.fillStyle = color;
    g.fillText(word, tx + 6, ty + 14);
  }
  g.globalAlpha = 1;
}
function catState() {
  const result = phaseCat === 1;
  const list = points.slice(0, 10);
  elLab('#bets').innerHTML = list
    .map(
      (p) =>
        `<button class="act" data-do="cat-${p.w}" aria-pressed="${pickedCat.has(p.w)}" ${result ? 'disabled' : ''}>${p.w}${result ? (p.nn ? ' ✓' : ' ×') : ''}</button>`,
    )
    .join('');
  const first = points.find((p) => p.nn === 1);
  elLab('#stage h1').textContent = result ? 'What the map left out' : 'Which words really are close to cat?';
  elLab('#stage h1+p').textContent = result
    ? 'The cloud compressed many dimensions into three. The model’s original ten are still here.'
    : 'Pick any of the ten closest dots in 3D. Which will also make the model’s top ten?';
  elLab('#checkCat').innerHTML = result
    ? `<p>${list.filter((p) => p.nn).length} of these 10 survive. ${pickedCat.size ? 'You matched ' + list.filter((p) => p.nn && pickedCat.has(p.w)).length + ' of your ' + pickedCat.size + ' picks. ' : ''}<strong>${first.w}</strong> ranks first in the model and ${first.rank.toLocaleString('en')} by 3D distance.</p>${action('ranks', 'Inspect both rankings')}`
    : '';
  elLab('[data-do=fade]').textContent = result ? 'Restore the cloud' : 'Reveal the ten';
  elLab('#field span').textContent = result ? 'Original top ten' : '3D view · drag to rotate';
  elLab('#catLinks').innerHTML =
    `<div class="relatedTools">${go(mapLink('cat', catModel), 'Open cat on Map')}${go(compareLink('cat', 'cats', catModel), 'Compare cat → cats')}</div>`;
  catPaint();
}
async function loadCat(initial = false) {
  const token = ++catReq;
  busy = true;
  cancelAnimationFrame(catFrame);
  phaseCat = initial && history.state?.revealed ? 1 : 0;
  if (!initial) pickedCat.clear();
  try {
    const res = await fetch('/data/' + modelsLab[catModel].nn.replace('.nn.bin', '.bin'));
    const buf = new Int16Array(await res.arrayBuffer());
    if (!res.ok || buf.length !== graph.words.length * 3) throw Error();
    if (token !== catReq) return;
    const actual = lookup(catModel, 'cat');
    points = graph.words
      .map((w, i) => {
        const [x, y, z] = [0, 1, 2].map((k) => buf[i * 3 + k] - buf[catId * 3 + k]);
        return { w, x, y, z, d: Math.hypot(x, y, z), nn: actual.indexOf(w) + 1 };
      })
      .filter((p) => p.w !== 'cat')
      .sort((a, b) => a.d - b.d);
    points.forEach((p, j) => (p.rank = j + 1));
    busy = false;
    catState();
  } catch {
    if (token === catReq) failedLab();
  }
}
rootLab.onclick = (e) => {
  const k = e.target.closest('[data-do]')?.dataset.do;
  if (!k || busy) return;
  if (k.startsWith('cat-')) {
    const word = k.slice(4);
    if (pickedCat.has(word)) pickedCat.delete(word);
    else pickedCat.add(word);
    e.target.setAttribute('aria-pressed', pickedCat.has(word));
    catPaint();
  } else if (k === 'spin') {
    angle += 0.61;
    catPaint();
  } else if (k === 'ranks') {
    details(
      'Before and after projection',
      `<p>${modelsLab[catModel].name} · L${modelsLab[catModel].layer}. The left rank uses the original model vectors. The right rank uses straight-line distance in the 3D layout.</p>` +
        points
          .filter((p) => p.nn || p.rank <= 10)
          .sort((a, b) => (a.nn || 11) - (b.nn || 11))
          .map((p) => `<div class="data"><span>${p.w}</span><strong>${fmt(p.nn)} · 3D #${p.rank.toLocaleString('en')}</strong></div>`)
          .join(''),
    );
  } else if (k === 'fade') {
    const from = phaseCat,
      start = performance.now();
    busy = true;
    function step(t) {
      const u = reduceLab.matches ? 1 : Math.min(1, Math.max(0, (t - start) / 1450));
      phaseCat = from + (1 - 2 * from) * u * u * (3 - 2 * u);
      catPaint();
      if (u === 1) {
        busy = false;
        catState();
      } else catFrame = requestAnimationFrame(step);
    }
    step(start);
  }
};
let grabCat;
fieldLab.onpointerdown = (e) => {
  grabCat = [e.clientX, angle];
  fieldLab.setPointerCapture(e.pointerId);
};
fieldLab.onpointermove = (e) => {
  if (grabCat) {
    angle = grabCat[1] + (e.clientX - grabCat[0]) * 0.01;
    catPaint();
  }
};
fieldLab.onlostpointercapture = () => (grabCat = null);
elLab('#catPick').onchange = (e) => {
  catModel = +e.target.value;
  loadCat();
};
elLab('#theme').addEventListener('click', catPaint);
new ResizeObserver(catPaint).observe(fieldLab);
elLab('#catPick').value = catModel;
loadCat(true);
