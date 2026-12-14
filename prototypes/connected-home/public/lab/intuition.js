'use strict';
const stories = {
  love: ['love', 'Which word is closer to love?', 'Which one appears in more models’ top ten?', ['joy', 'hate'], 10],
  bank: [
    'bank',
    'Which bank did you picture?',
    'Pick a destination. We’ll look for paths to both, one step at a time.',
    ['money', 'river'],
    3,
  ],
  mother: [
    'mother',
    'What comes to mind first?',
    'Keep your own association in mind. Which word will the most models rank first?',
    ['mom', 'child', 'father', 'mothers'],
    1,
  ],
  tomorrow: [
    'tomorrow',
    'Where does tomorrow lead?',
    'Follow the closest word again and again. Guess the first stop.',
    ['today', 'tonight', 'yesterday'],
    1,
  ],
  first: [
    'home',
    'What feels closest to home?',
    'Keep your first thought to yourself. Then pick one of these two words.',
    ['family', 'house'],
    10,
  ],
  sicily: ['sicily', 'What sits closer to Sicily?', 'A place, a person or a sound? Guess before you compare.', ['sicilian', 'sickly'], 10],
};
let kind = id,
  guess = '',
  limit = stories[id][4],
  frame,
  started = 0,
  stopped = false,
  still = reduceLab.matches,
  clockLab = 0,
  lastLab = 0;
const val = (i, a, b) => rank(i, a, b) || 11;
let anchor, question, hint, options, canvasLab, cx, cy, contextLab, wLab, hLab;
let randSeed = 21010;
const randomLab = () => (randSeed = (Math.imul(randSeed, 1664525) + 1013904223) >>> 0) / 4294967296;
const shape = Array.from({ length: 6800 }, (_, i) => [i * 2.39996323, randomLab(), randomLab(), randomLab()]);
function createStory() {
  [anchor, question, hint, options, limit] = stories[kind];
  history.replaceState(null, '');
  guess = '';
  started = 0;
  cancelAnimationFrame(frame);
  rootLab.innerHTML = `<div class="loom"><canvas aria-hidden="true"></canvas><em>${anchor}</em></div>
 <section id="verdict" aria-live="polite"><h1>${question}</h1><p>${hint}</p></section>
 <div class="acts" id="ideas">${options.map((v) => action(v, v)).join('')}</div>
 <section id="adjust"></section><div id="research"></div>
 <button id="still" aria-label="Pause artwork">Ⅱ</button>`;
  canvasLab = elLab('.loom canvas');
  contextLab = canvasLab.getContext('2d');
  elLab('#still').onclick = () => {
    still = !still;
    paintLab(performance.now());
  };
  rootLab.dataset.kind = kind;
  paintLab(performance.now());
}
function paintLab(t) {
  cancelAnimationFrame(frame);
  if (!canvasLab.isConnected) return;
  const canvas = canvasLab,
    g = contextLab,
    ratio = Math.min(devicePixelRatio || 1, 3);
  wLab = canvas.clientWidth;
  hLab = canvas.clientHeight;
  if (canvas.width !== Math.round(wLab * ratio) || canvas.height !== Math.round(hLab * ratio)) {
    canvas.width = Math.round(wLab * ratio);
    canvas.height = Math.round(hLab * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  const W = wLab,
    H = hLab,
    X = W / 2,
    Y = H / 2,
    R = Math.min(H * 0.4, W * 0.34),
    A = Math.min(X * 0.82, R * 2);
  if (!still) clockLab += Math.max(0, Math.min(60, t - lastLab)) * 0.001;
  lastLab = t;
  const progress = guess ? (still ? 1 : Math.min(1, (t - started) / 1000)) : 0;
  const a = clockLab,
    turn = Math.sin(a * 0.25) * 0.09;
  const night = document.documentElement.dataset.theme === 'dark';
  const palette = night ? ['#ff8359', '#ffbd71', '#73dfff', '#888eff', '#54e3bb'] : ['#ab3218', '#eb7917', '#135f9c', '#6f3697', '#007769'];
  g.clearRect(0, 0, W, H);
  const activated = guess ? Math.min(1, Math.max(0, (limit - 1) / (kind === 'bank' ? 2 : 9))) : 0.5;
  for (let i = 0; i < shape.length; i++) {
    const [b, s, z, v] = shape[i],
      j = i % 2,
      side = j ? 1 : -1;
    const theta = b + turn + side * a * 0.019;
    let x,
      y,
      c = j ? 2 : 0;
    const r = R * (0.922 + (s - 0.5) * 0.24 + v ** 6 * 0.26 + Math.sin(5 * b + a * 0.35) * 0.04);
    const noise = (v - 0.5) * z * z * R * 0.21;
    if (kind === 'love') {
      const angle = theta + Math.sin(a) * 0.028;
      x = side * A * (0.31 + 0.14 * progress * activated) + r * Math.cos(angle) * 0.83;
      y = r * 0.86 * Math.sin(angle) + Math.cos(angle) * side * 0.28 * R;
      c = j ? 3 : 0;
    } else if (kind === 'bank') {
      const u = (s + a * 0.024) % 1;
      x = (u - 0.5) * W;
      y =
        R *
          (side * (0.47 + z * 0.35 + progress * 0.16 * activated) * (0.59 + 0.41 * Math.cos(u * 6.28 + 3.14)) +
            0.16 * Math.sin(u * 12 + a + z * 3) +
            0.25 * Math.sin(u * 6.28 + a * 0.3)) +
        noise;
      c = j ? 2 : 4;
    } else if (kind === 'mother') {
      const l = (0.72 + 0.24 * Math.sin(theta * 12 + a * 0.35 + s * 2) + 0.1 * Math.cos(theta * 6 - a * 0.23)) * r;
      x = l * Math.cos(theta) * (1.16 + activated * 0.24);
      y = l * Math.sin(theta);
      c = i % 3 === 0 ? 3 : 1;
    } else if (kind === 'tomorrow') {
      const arc = (Math.floor(s * 24) * Math.PI) / 12,
        ang = arc + z * 0.205 + a * 0.013;
      const d = R * (0.72 + v * 0.23 + 0.071 * Math.cos(arc * 3 + a) + 0.11 * progress * Math.cos(arc + limit));
      x = Math.cos(ang) * d;
      y = Math.sin(ang) * d;
      c = Math.sin(ang + limit * 0.75) > 0 ? 2 : 1;
    } else {
      x = (r + noise) * Math.cos(theta) * (1.17 + 0.07 * Math.cos(a));
      y = r * Math.sin(theta) * 0.92;
      c = x > 0 ? 2 : 0;
    }
    const clearance = Math.abs(y) / (0.37 * R) + Math.max(0, Math.abs(x) / R - 0.78) * 1.1;
    if (clearance < 0.72) continue;
    const flare = progress > 0 ? Math.sin(progress * Math.PI) * 0.18 : 0;
    g.fillStyle = palette[c];
    g.globalAlpha = Math.min(1, (clearance - 0.72) * 4) * (0.28 + 0.7 * z) * Math.min(1, (X - Math.abs(x)) / 24);
    g.beginPath();
    g.arc(X + x * (1 + flare), Y + y * (1 + flare), 0.48 + 1.12 * s * s, 0, 6.283);
    g.fill();
  }
  g.globalAlpha = 1;
  elLab('#still').textContent = still ? '▷' : 'Ⅱ';
  elLab('#still').setAttribute('aria-label', still ? 'Play artwork' : 'Pause artwork');
  if (!still && !document.hidden && !dLab.open && !elLab('#library').open) frame = requestAnimationFrame(paintLab);
}
document.addEventListener('visibilitychange', () => paintLab(performance.now()));
for (const dlg of [dLab, elLab('#library')]) dlg.addEventListener('close', () => paintLab(performance.now()));
window.addEventListener('resize', () => paintLab(performance.now()));
elLab('#theme').addEventListener('click', () => paintLab(performance.now()));
function flow(i) {
  let arr = [anchor];
  for (let t = 0; t < limit; t++) arr.push(lookup(i, arr.at(-1))[0]);
  return arr;
}
function reports() {
  if (kind === 'tomorrow') return modelsLab.map((_, i) => flow(i));
  return modelsLab.map((_, i) =>
    options.map((v) => (kind === 'bank' ? graph.routes(i, anchor, v)[0]?.length - 1 || 0 : rank(i, anchor, v))),
  );
}
function updateStory() {
  history.replaceState({ kind, guess, limit }, '');
  const data = reports(),
    names = kind === 'tomorrow' ? [...new Set(data.map((d) => d.at(-1)))] : options;
  let counts = names.map((n, j) => data.filter((d) => (kind === 'tomorrow' ? d.at(-1) === n : d[j] && d[j] <= limit)).length);
  const first = kind === 'first' || kind === 'sicily';
  const pair = kind === 'first' ? [2, 8] : [1, 8];
  const max = Math.max(...counts),
    lead = names[counts.indexOf(max)];
  let title,
    copy,
    word = guess,
    model = 2;
  switch (kind) {
    case 'love':
      title = `${counts[1]} lists include hate. ${counts[0]} include joy.`;
      copy = 'An opposite can be a close neighbour. A model can include both words.';
      break;
    case 'bank': {
      const both = data.filter((d) => d.every((n) => n && n <= limit)).length;
      title = limit === 1 ? 'Neither word is one step away.' : `${counts[0]} reach money. ${counts[1]} reach river.`;
      copy =
        limit === 1
          ? 'All 28 include banking. Now allow a second step.'
          : `${both} reach both within ${limit} steps. We used one fixed prompt for bank, so this can’t tell us which meaning a sentence would evoke.`;
      break;
    }
    case 'mother':
      title =
        limit === 1
          ? '15 put father first. 13 put mothers first.'
          : `${counts[options.indexOf(guess)]} include ${guess} in the top ${limit}.`;
      copy = 'Try widening the list. Similarity and the first word you thought of can differ.';
      break;
    case 'tomorrow':
      title = `${max} of 28 ${lead === anchor ? 'return to' : 'reach'} ${lead}.`;
      copy =
        limit === 1
          ? 'Take another step. Each model follows its own first-ranked word.'
          : 'Each move follows rank one. Repeating the same word means you’ve found a loop.';
      word = lookup(2, anchor)[0];
      break;
    default: {
      const win = (i) => (val(i, anchor, options[0]) < val(i, anchor, options[1]) ? options[0] : options[1]);
      title = `${kind === 'first' ? 'Llama' : 'DeepSeek'} favours ${win(pair[0])}. Gemma favours ${win(pair[1])}.`;
      copy = `You chose ${guess}. See the exact positions in the two lists.`;
      model = pair[0];
    }
  }
  const j0 = data.findIndex((d) => d[options.indexOf(word)] > 0);
  if (!first && kind !== 'tomorrow' && j0 >= 0) model = j0;
  if (!first) copy = 'You chose ' + guess + '. ' + copy;
  const tracks = first
    ? pair
        .map(
          (i) =>
            `<div class="track-lab"><strong>${i === 2 ? 'Llama 3.1 70B' : i === 8 ? 'Gemma 3 27B' : 'DeepSeek R1 · Llama 70B'} · L${modelsLab[i].layer}</strong>${options.map((v) => `<span class="${v === guess ? 'copper' : ''}">${v} ${fmt(rank(i, anchor, v))}</span>`).join('')}</div>`,
        )
        .join('')
    : names
        .map(
          (n, j) =>
            `<div class="track-lab"><strong class="${n === guess ? 'copper' : ''}">${n}</strong><div class="beads" aria-hidden="true">${data.map((d) => `<i class="${(kind === 'tomorrow' ? d.at(-1) === n : d[j] && d[j] <= limit) ? 'lit' : ''}"></i>`).join('')}</div><b>${counts[j]}</b></div>`,
        )
        .join('');
  elLab('#verdict').innerHTML = `<h1>${title}</h1><p>${copy}</p><div class="tracks ${first ? 'pair-lab' : ''}">${tracks}</div>`;
  elLab('#research').innerHTML =
    relatedTools(anchor, word, model) + (kind === 'bank' ? go(urlLab('layers'), 'Follow bank across layers →', 'textlink') : '');
  paintLab(performance.now());
}
function revealStory(value) {
  guess = value;
  started = performance.now();
  rootLab.classList.add('read');
  elLab('#ideas').innerHTML = '';
  elLab('#adjust').innerHTML =
    (['first', 'sicily'].includes(kind)
      ? ''
      : bounds(
          kind === 'bank' ? 'Steps allowed' : kind === 'tomorrow' ? 'Steps taken' : 'Words per list',
          1,
          kind === 'bank' ? 3 : kind === 'tomorrow' ? 6 : 10,
          limit,
        )) +
    `<div class="acts">${action('again', 'Try again')}${action('evidence', 'All 28 models', 'solid')}${kind === 'first' ? action('sicily', 'Try Sicily →') : ''}</div>`;
  updateStory();
  elLab('#verdict h1').tabIndex = -1;
  elLab('#verdict h1').focus({ preventScroll: true });
}
rootLab.addEventListener('input', (e) => {
  if (e.target.dataset.range) {
    limit = +e.target.value;
    elLab('#adjust output').textContent = limit;
    updateStory();
  }
});
rootLab.addEventListener('click', (e) => {
  const key = e.target.closest('[data-do]')?.dataset.do;
  if (options.includes(key)) revealStory(key);
  if (key === 'again' || key === 'sicily') {
    if (key === 'sicily') kind = 'sicily';
    rootLab.classList.remove('read');
    createStory();
  }
  if (key === 'evidence') {
    const rows = reports();
    const explanation =
      kind === 'tomorrow'
        ? 'Follow the top word from each list.'
        : kind === 'bank'
          ? 'Shortest routes within your step limit.'
          : 'Each word’s rank in the full top ten. A dash means outside the ten.';
    details(
      'All 28 models',
      `<p>${explanation} Select a row to compare.</p>` +
        rows
          .map((r, i) => {
            const value =
              kind === 'tomorrow'
                ? r.join(' → ')
                : kind === 'bank'
                  ? options
                      .map((v, j) => (r[j] && r[j] <= limit ? graph.routes(i, anchor, v)[0].join(' → ') : v + ' outside limit'))
                      .join('<br>')
                  : options.map((v, j) => v + ' ' + (r[j] ? '#' + r[j] : '–')).join(' · ');
            const next = kind === 'tomorrow' ? r[1] : kind === 'bank' ? graph.routes(i, anchor, guess)[0]?.[1] : guess;
            return `<a class="data" href="${compareLink(anchor, next, i)}"><span>${modelsLab[i].name} · L${modelsLab[i].layer}</span><strong>${value}</strong></a>`;
          })
          .join(''),
    );
  }
});
const savedLab = history.state;
if (savedLab?.kind === 'sicily' && id === 'first') kind = 'sicily';
createStory();
if (savedLab?.kind === kind && options.includes(savedLab.guess)) {
  revealStory(savedLab.guess);
  if (elLab('#adjust input')) {
    elLab('#adjust input').value = savedLab.limit;
    elLab('#adjust input').dispatchEvent(new Event('input', { bubbles: true }));
  }
}
