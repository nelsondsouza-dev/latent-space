'use strict';
const $ = (q) => document.querySelector(q);
const icons = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  close: 'M6 6l12 12m0-12L6 18',
  external: 'M6 18 18 6H7m11 0v11',
  reset: 'M4 10a8.5 8.5 0 1 1 1 7M4 4v6h6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
  sound: 'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6m3-9q6 6 0 12',
  mute: 'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
  moon: 'M20.5 15A9 9 0 0 1 9 3.5a9 9 0 0 0 11.5 11.5Z',
  light: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5M18.5 18.5 20 20M4 20l1.5-1.5M18.5 5.5 20 4',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.2',
  pause: 'M9 5v14m6-14v14',
  play: 'M6 4v16l13-8Z',
  flip: 'M4 8h16l-4-4M20 16H4l4 4',
  down: 'm6 9 6 6 6-6',
  save: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  other: 'M4 7h15l-4-4M20 17H5l4 4M20 17v-5M4 7v5',
  card: 'M2 4h20v16H2zM3 16l6-6 8 9m-3-4 3-3 5 5M16 8h.1',
};
const icon = (name, size = 18) =>
  `<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="${name === 'pause' ? 3 : 1.7}" stroke-linecap="round" stroke-linejoin="round" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;
document.querySelectorAll('[data-i]').forEach((el) => (el.innerHTML = icon(el.dataset.i, el.dataset.i === 'external' ? 14 : 17)));
const btn = (act, text, cls = '', v = '', title = '') =>
  `<button type="button" class="${cls}" data-act="${act}" data-value="${v}" ${title ? `title="${title}" aria-label="${title}"` : ''}>${text}</button>`;
const primary = (act, text) => btn(act, text + icon('arrow'), 'primary');
const mq = matchMedia('(prefers-reduced-motion: reduce)');
let night = document.documentElement.dataset.theme === 'dark',
  paused = mq.matches,
  sound = false,
  keyboard = false,
  audio,
  notes = [];
const distanceLab = id === 'distance';
let mode = 'ask',
  origin = distanceLab ? 'coffee' : 'home',
  answer = '',
  dist = 0.56,
  k = 10,
  models = [2, 8],
  variant = [0, 0],
  routes = [[], []],
  paths = [[], []],
  counts = [],
  reverse = false,
  note = '';
const src = () => (reverse ? answer : origin),
  dst = () => (reverse ? origin : answer);
const name = (i) => (i === 2 ? 'Llama 3.1 70B' : i === 8 ? 'Gemma 3 27B' : graph.models[i].name);
const short = (i) =>
  i === 18
    ? 'Phi-4 Mini'
    : name(i)
        .replace('DeepSeek-R1-Distill-', 'R1 · ')
        .replace('Mistral-Small-24B-Base-2501', 'Mistral Small')
        .replace('Mistral-Nemo-Base-2407', 'Mistral Nemo')
        .replace('Qwen2.5-Coder-7B', 'Qwen Coder')
        .replace('-Instruct', '');
const layer = (i) => graph.models[i].layer;
const all = (i) => graph.routes(i, src(), dst(), k);
const steps = (n) => (n === 1 ? '1 step' : n + ' steps');
const noPath = 'No path in ≤3 steps';
const describe = (p) => (p.length ? p.join(' → ') : noPath);
const sheet = $('#sheet');
function chime(tone = 0, delay = 0) {
  if (!sound || !window.AudioContext) return;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') audio.resume();
  const time = audio.currentTime + delay;
  for (const mult of [1, 2, 3]) {
    const osc = audio.createOscillator(),
      gain = audio.createGain();
    osc.frequency.value = 220 * mult * 2 ** (tone / 12);
    gain.gain.setValueAtTime(0.00001, time);
    gain.gain.exponentialRampToValueAtTime(0.048 / mult ** 2, time + 0.022);
    gain.gain.exponentialRampToValueAtTime(0.00001, time + 1.5);
    osc.connect(gain).connect(audio.destination);
    osc.start(time);
    osc.stop(time + 1.51);
    osc.onended = () => {
      notes = notes.filter((v) => v !== osc);
    };
    notes.push(osc);
  }
}
function hush() {
  notes.forEach((o) => o.stop());
  notes = [];
}
function tools() {
  document.documentElement.dataset.theme = night ? 'dark' : 'light';
  $('meta[name=theme-color]').content = night ? '#050609' : '#f5efdf';
  for (const [id, on, label, key] of [
    ['#sound', sound, sound ? 'Mute' : 'Enable sound', sound ? 'sound' : 'mute'],
    ['#theme', night, night ? 'Light mode' : 'Dark mode', night ? 'light' : 'moon'],
  ]) {
    const el = $(id);
    el.title = label;
    el.setAttribute('aria-pressed', on);
    el.innerHTML = icon(key, 20);
  }
  const pause = $('#pause');
  const transport = $('.playback button');
  if (transport) {
    transport.innerHTML = icon(paused ? 'play' : 'pause');
    transport.setAttribute('aria-label', paused ? 'Play reveal' : 'Pause reveal');
  }
  pause.hidden = film.active;
  pause.title = paused ? 'Play motion' : 'Pause motion';
  pause.setAttribute('aria-label', pause.title);
  pause.innerHTML = icon(paused ? 'play' : 'pause', 15) + `<span>${pause.title}</span>`;
}
function orbit(fast = false) {
  sky.set({ mode, night, paused, dist, paths }, fast || mq.matches);
}
function headline(h, text = '') {
  return `<h1 tabindex="-1">${h}</h1>${text ? `<p class="hint">${text}</p>` : ''}`;
}
function render(fast = false) {
  drag = null;
  document.body.dataset.scene = mode;
  tools();
  if (mode === 'ask') history.replaceState(null, '');
  const controls = $('#actions'),
    back = $('#back'),
    a = $('#source'),
    b = $('#dest');
  a.textContent = mode === 'remember' ? origin : src();
  b.textContent = mode === 'ask' ? '' : mode === 'remember' ? answer : dst();
  for (const attr of [
    'tabindex',
    'role',
    'aria-valuenow',
    'aria-label',
    'aria-valuetext',
    'aria-valuemin',
    'aria-valuemax',
    'aria-orientation',
  ])
    b.removeAttribute(attr);
  $('#top').innerHTML =
    mode === 'paths'
      ? ''
      : `<span class="eyebrow">${mode === 'ask' ? (distanceLab ? 'Two distant words' : 'The human experiment') : 'Your connection'}</span>`;
  $('#annotation').innerHTML = '';
  $('#annotation').style.opacity = 1;
  $('#net').innerHTML = '';
  $('#restart').hidden = mode === 'ask';
  $('.privacy').hidden = mode !== 'ask';
  back.dataset.act = mode === 'ask' ? 'original' : 'back';
  back.innerHTML = mode === 'ask' ? icon('external', 16) + 'Map' : icon('back', 16) + 'Back';
  if (mode === 'ask') {
    controls.innerHTML =
      headline(`What does ${origin} bring to mind?`, `Can 28 AI models get from ${origin} to your word in three steps?`) +
      `<form class="introform" autocomplete="off"><input type="text" maxlength="40" aria-label="Your association" aria-describedby="error" placeholder="One English word" autocapitalize="none" spellcheck="false" autocorrect="off" enterkeyhint="go"><button class="circle solid" aria-label="Reveal the paths" type="submit">${icon('arrow', 22)}</button></form>
    <p id="error" role="alert" class="error"></p>` +
      btn('example', `Try <strong>${origin === 'kitchen' ? 'home' : 'kitchen'}</strong> ${icon('external', 15)}`, 'try');
    if (distanceLab) {
      controls.innerHTML =
        headline('How far apart are two words?', 'Pick two words that feel unrelated. Can any model bridge them in three steps?') +
        '<form class="introform dual" autocomplete="off"><input id="aLab" maxlength="18" aria-label="First word" placeholder="coffee" spellcheck="false">→<input id="bLab" maxlength="18" aria-label="Second word" placeholder="moon" spellcheck="false"><button type="submit" aria-label="Find paths" class="circle solid">' +
        icon('arrow') +
        '</button></form><p id="error" role="alert" class="error"></p>' +
        btn('example', 'Try <strong>coffee → moon</strong>', 'try');
      if (answer) {
        $('#aLab').value = origin;
        $('#bLab').value = answer;
      }
    } else if (answer) $('.introform input').value = answer;
  } else if (mode === 'remember') {
    controls.innerHTML =
      headline('What did you picture?', 'Add a private memory to your card, or leave it blank.') +
      `<form id="memory"><input id="note" aria-label="A private memory" placeholder="A memory, if you like…" maxlength="62" autocomplete="off" spellcheck="false"><div class="tray">${btn('reset', 'Start over', 'outline')}<button class="primary" type="submit">See my card ${icon('arrow')}</button></div></form>`;
    $('#note').value = note;
  } else {
    controls.innerHTML =
      '<div id="tally" aria-hidden="true">' + '<i></i>'.repeat(28) + '</div>' + headline(' ', ' ') + '<div id="deck"></div>';
    refresh();
    if (film.active) {
      $('#net').inert = true;
      $('#deck').innerHTML =
        '<div class="row playback">' +
        btn('pause', '', 'circle outline') +
        '<div class="track"><i id="elapsed"></i></div>' +
        btn('skip', 'Skip ' + icon('arrow', 16), 'mini') +
        '</div><p class="legend">Each dot is a model. Each step follows a nearby word.</p>';
      tools();
    } else finish();
  }
  orbit(fast);
  if (!fast && !keyboard && !paused && !mq.matches)
    controls.animate(
      [
        { opacity: 0.2, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 240, easing: 'cubic-bezier(.23,1,.32,1)' },
    );
  if (!fast) {
    window.scrollTo(0, 0);
    $('h1').focus({ preventScroll: true });
  }
}

let depths = [],
  baseline = 0;
function calculate(auto = false) {
  counts = [0, 0, 0, 0];
  depths = graph.models.map((_, i) => (all(i)[0]?.length || 1) - 1);
  depths.forEach((n) => counts[n]++);
  baseline = k === 10 ? 28 - counts[0] : graph.models.filter((_, i) => graph.routes(i, src(), dst(), 10).length).length;
  if (auto) {
    const order = [18, 2, 23, 8, 27, ...depths.keys()].filter((i) => depths[i]);
    const first = order.find((i) => depths[i] === 2) ?? order.find((i) => depths[i] === 1) ?? order[0];
    const second =
      order.find((i) => depths[i] === 3 && depths[first] !== 3) ??
      order.find((i) => depths[i] !== depths[first]) ??
      order.find((i) => describe(all(i)[0]) !== describe(all(first)[0])) ??
      order.find((i) => i !== first);
    models = [first ?? 18, second ?? (first === 2 ? 18 : 2)];
    variant = [0, 0];
  }
  routes = models.map(all);
  paths = routes.map((r, j) => r[variant[j]] || []);
}
function result() {
  const n = 28 - counts[0];
  return n === 1 ? 'Only 1 of 28 models finds a path within 3 steps.' : `${n} of 28 models find a path within 3 steps.`;
}
function explain() {
  if (reverse && k === 10) return 'Same models, opposite direction. Each word has its own list of neighbours.';
  if (counts[0] === 28 && k === 10) return 'Try reversing the search. Each word has its own list of neighbours.';
  if (k < 10) {
    const lost = baseline - (28 - counts[0]);
    if (!baseline) return 'No path within three steps. Try reversing the search.';
    if (k === 1)
      return !reverse && counts[0] === 28
        ? 'Only your link remains. Pull the words apart to bring model paths back.'
        : `Only the closest word counts. Pull ${dst()} away to widen the search.`;
    if (!lost) return `The count hasn’t changed yet. Keep dragging ${dst()} closer.`;
    if (lost === baseline && !reverse) return 'Only your pair remains. Pull the words apart to bring model paths back.';
    return `${lost} ${lost === 1 ? 'model loses its path' : 'models lose their paths'} when each list shrinks from 10 words to ${k}.`;
  }
  return `Drag ${dst()} closer to allow fewer choices at each step.`;
}
function paintDots(stage = 3) {
  const dots = $('#tally').children;
  depths.forEach((n, i) => {
    const value = n && n <= stage ? n : 0;
    if (+dots[i].dataset.n !== value) {
      dots[i].dataset.n = value;
      if (value && !paused && !mq.matches)
        dots[i].animate([{ transform: 'scale(.7)' }, { transform: 'scale(1.58)', offset: 0.35 }, { transform: 'scale(1)' }], {
          duration: 370,
          delay: film.active ? ((i * 11) % 28) * 19 : 0,
          easing: 'ease-out',
        });
    }
  });
}
function finish() {
  const deck = $('#deck'),
    focus = deck.contains(document.activeElement);
  $('#net').inert = false;
  tools();
  deck.innerHTML = `<div class="row bound"><label for="near" id="ruleText"></label><input type="range" id="near" min="1" max="10" value="${k}" aria-label="Choices per step">
 </div>
 <div class="tray">${btn('replay', icon('reset', 15), 'mini', '', 'Replay with 10 choices per step')}${btn('reverse', icon('flip', 16) + (reverse ? 'Go forward' : 'Can you get back?'), 'primary reverse-lab')}${btn('all', 'All 28', 'outline')}${btn('keep', icon('card', 17), 'mini', '', 'Make a card')}</div><div id="labGo"></div>`;
  const el = $('#dest');
  el.tabIndex = 0;
  el.setAttribute('aria-orientation', innerWidth <= 680 ? 'vertical' : 'horizontal');
  for (const [key, value] of Object.entries({
    role: 'slider',
    'aria-label': 'Drag ' + dst() + ' to change choices per step',
    'aria-valuemin': 1,
    'aria-valuemax': 10,
  }))
    el.setAttribute(key, value);
  stats();
  if (focus) $('h1').focus({ preventScroll: true });
  if (!paused && !mq.matches)
    deck.animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
}
function stats() {
  const b = $('#dest'),
    text = k === 1 ? 'Closest word only' : `${k} closest words`;
  b.setAttribute('aria-valuenow', k);
  b.setAttribute('aria-valuetext', text + ' per step');
  $('#near').value = k;
  $('#near').setAttribute('aria-valuetext', text + ' per step');
  $('#ruleText').textContent = text;
  $('h1').textContent = result();
  $('.hint').textContent = explain();
  paintDots();
  history.replaceState({ origin, answer, k, reverse, models, variant }, '');
  $('#labGo').innerHTML = relatedTools(src(), dst(), models[0], k);
  $('#spoken').textContent = `${src()} to ${dst()}. ${result()} ${counts[1]} direct, ${counts[2]} in two steps, ${counts[3]} in three.`;
}
function refresh() {
  $('#net').innerHTML = models
    .map((m, i) => {
      const p = paths[i],
        n = routes[i].length;
      const title = `${short(m)} L${layer(m)} · ${name(m)} · Layer ${layer(m)}. ${describe(p)}. Inspect route`;
      const chip = btn('detail', `<i></i>${short(m)} <small>L${layer(m)}</small>`, '', i, title);
      const extra =
        n > 1
          ? btn(
              'cycle',
              `${variant[i] + 1}/${n} ${icon('other', 14)}`,
              '',
              i,
              `${variant[i] + 1}/${n} · Show another shortest route for ${name(m)}`,
            )
          : '';
      const nodes = p.length >= 3 ? p.slice(1, -1) : [p.length ? 'Direct' : 'No path'];

      return (
        ` <div class="badge chipbox route${i}" data-n="${p.length - 1}" ${!n ? 'hidden' : ''}>${chip}${extra}</div>` +
        (n ? nodes : [])
          .map((v, j) => btn('node', `<span>${v}</span>`, `waypoint route${i}`, `${i}-${j}`, `${name(m)} · ${v} · See neighbours`))
          .join('')
      );
    })
    .join('');
  $('#annotation').textContent = reverse ? 'Reverse search' : distanceLab ? 'Your pair' : 'Your link';
  if ($('#near')) stats();
}
function traceHint(e) {
  const b = e.target.closest('[data-act=node]');
  if (!b || mode !== 'paths' || film.active || drag) return;
  if (e.type === 'pointerout' || e.type === 'focusout') {
    $('.hint').textContent = explain();
    return;
  }
  const [i, j] = b.dataset.value.split('-').map(Number),
    p = paths[i];
  if (!p.length) return;
  const rank = graph.row(models[i], p[j]).indexOf(p[j + 1]) + 1;
  $('.hint').textContent = `${name(models[i])} puts ${p[j + 1]} at #${rank} for ${p[j]}. Select it to see the list.`;
}
for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout']) $('#net').addEventListener(event, traceHint);
async function enter(v, first) {
  if (first !== undefined) {
    const a = first.trim().toLowerCase();
    if (!/^[a-z]{1,18}$/.test(a) || !graph.has(a)) {
      $('#error').textContent = 'Choose a first word in the 30,000-word list.';
      return;
    }
    origin = a;
  }
  const s = v.trim().toLowerCase();
  if (!/^[a-z]+$/.test(s) || s.length > 18 || s === origin) {
    $('#error').textContent = s === origin ? 'Try a word other than ' + origin + '.' : 'Try one English word with up to 18 letters.';
    $('.introform input').focus();
    return;
  }
  if (!atlas.anchors.includes(origin)) {
    const field = $('#error');
    field.textContent = 'Loading the word lists…';
    try {
      await graph.ensure(origin);
    } catch {
      field.textContent = 'The lists didn’t load. Try again.';
      return;
    }
    if (!field.isConnected) return;
  }
  answer = s;
  reverse = false;
  note = '';
  reveal();
}
function reset() {
  film.stop();
  origin = distanceLab ? 'coffee' : 'home';
  answer = '';
  reverse = false;
  mode = 'ask';
  note = '';
  k = 10;
  render();
}
function reveal(replay = false) {
  if (!graph.has(answer)) {
    show(
      'Outside the list',
      `<p>We don’t have <strong>${answer}</strong> among these 30,000 words. Keep your connection as a card, or try another word.</p><div class="row">${btn('back', 'Change word', 'outline')}${btn('keep', 'Keep my connection', 'primary')}</div>`,
    );
    return;
  }
  mode = 'paths';
  dist = 1;
  k = 10;
  calculate(true);
  history.replaceState({ origin, answer, k, reverse, models, variant }, '');
  film.stop();
  if (replay || (!paused && !mq.matches)) film.start();
  render();
}
function update(quick = true, auto = false) {
  calculate(auto);
  refresh();
  orbit(quick);
}
function show(title, html) {
  $('#heading').textContent = title;
  $('#content').innerHTML = html;
  if (!sheet.open) {
    film.freeze();
    sheet.showModal();
    if (!keyboard && !paused && !mq.matches)
      sheet.animate(
        [
          { opacity: 0, transform: 'translateY(10px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 205, easing: 'cubic-bezier(.23,1,.32,1)' },
      );
  }
  $('.bar button').focus({ preventScroll: true });
  sheet.scrollTop = 0;
}
function about() {
  show(
    'Word paths',
    `<p>What does <strong>home</strong> bring to mind? Think of one word. Watch for ten seconds. Each dot below the map represents one model. Blue means two steps, green means three and purple means a direct match. An empty dot means no path so far.</p>
 <p>The straight line is your association. For each AI model, we look for a chain of words between your pair. Each arrow is one step to a nearby word on that model’s list.</p>
 <p>With 10 choices per step, we can follow any of the ten closest words. Drag the second word toward the first to narrow each list. At 1 we can only follow the closest word. The two labelled curves show examples. We stop after three steps. These paths describe patterns in the data. They can’t tell us how a model thinks.</p>
 <details><summary>How the search works</summary><p>For 30,000 English words, each model produced a pattern of numbers for the last token in “The word is …”. The lists rank the ten closest patterns by cosine similarity at a layer selected using WordNet.</p>
 <p>We search outgoing neighbours for the shortest paths up to three steps, in list order. A missing path only tells us about these bounds. The clouds are decorative. Related models can share training history.</p>
 <small>Adaptive Weights · Latent Space · edition ${graph.edition}. Vocabulary from wordfreq by Robyn Speer · CC BY-SA 4.0 · creativecommons.org/licenses/by-sa/4.0/</small></details>
 <h3>Private by default</h3><p>Everything runs on this device. No answers are sent or saved. You can download a card with your words and an optional note.</p>
 <a href="./?trail=home" class="outline">Investigate the way home ${icon('external', 16)}</a>`,
  );
}
function listModels(slot = null) {
  show(
    slot === null ? 'All 28 models' : 'Choose a model',
    `<p><strong>${src()} → ${dst()}</strong> · ${k === 1 ? 'Only the closest word counts.' : `Each step can go to one of the ${k} closest words.`}</p>
 <div id="counts">${[1, 2, 3, 0].map((i) => `<div><b>${counts[i]}</b>${i ? steps(i) : 'No path'}</div>`).join('')}</div>
 <p>${slot === null ? 'Select a model to inspect its shortest paths.' : 'Choose a replacement for ' + name(models[slot]) + '.'}</p>` +
      graph.models
        .map((m, i) => {
          const r = all(i),
            other = slot !== null && i === models[1 - slot];
          return btn(
            slot === null || !r.length ? 'inspect' : 'replace',
            `<span>${name(i)}<small>Layer ${layer(i)}</small></span><b class="${r.length ? '' : 'muted'}">${r.length ? steps(r[0].length - 1) : 'No path'}</b>`,
            'list' + (models.includes(i) ? ' chosen' : ''),
            slot === null || !r.length ? i : `${slot}-${i}`,
            other ? 'Swap the two models' : '',
          );
        })
        .join(''),
  );
}
function detail(i, slot = null, index = 0) {
  const r = all(i),
    p = r[index];
  const badge = `<p>Layer ${layer(i)} · ${k} ${k === 1 ? 'neighbour' : 'neighbours'} per step</p>`;
  const rows = p
    ? p
        .slice(0, -1)
        .map((v, j) =>
          btn(
            'edge',
            `<span>${v} → <strong>${p[j + 1]}</strong></span><b>Rank ${graph.row(i, v).indexOf(p[j + 1]) + 1} ›</b>`,
            'list',
            `${i}-${index}-${j}`,
          ),
        )
        .join('')
    : `<p>No route from <strong>${src()}</strong> to <strong>${dst()}</strong> within three steps.</p>${btn('edge', 'Explore neighbours of ' + src() + icon('arrow'), 'outline', `${i}-0-0`)}`;
  const alternatives =
    r.length > 1
      ? `<div class="row">${btn('alternative', icon('back'), 'circle outline', `${i}-${(index + r.length - 1) % r.length}`, 'Previous path')} ${index + 1} of ${r.length} shortest paths ${btn('alternative', icon('arrow'), 'circle outline', `${i}-${(index + 1) % r.length}`, 'Next path')}</div>`
      : '';
  show(
    name(i),
    badge +
      rows +
      alternatives +
      `<div class="row">${!p ? '' : slot === null ? btn('replace', 'Show on map', 'primary', `0-${i}-${index}`) : btn('switch', 'Change model', 'outline', slot)}${btn('all', 'All models', 'mini')}</div>`,
  );
}
function edge(i, index, j) {
  const p = all(i)[index] || [src()],
    v = p[j],
    next = p[j + 1];
  show(
    `Around ${v}`,
    `<p>${name(i)} · Layer ${layer(i)}. ${next ? `<strong>${next}</strong> ranks #${graph.row(i, v).indexOf(next) + 1} for ${v}.` : ''} Choose a neighbour for a new connection.</p>` +
      (next && j < p.length - 2 ? btn('edge', `Around ${next} ${icon('arrow')}`, 'mini', `${i}-${index}-${j + 1}`) : '') +
      graph
        .row(i, v)
        .map((s, n) =>
          btn(
            'follow',
            `<span>${n + 1} &nbsp; ${s}</span><small>${n >= k ? 'Outside cutoff' : s === next ? 'On path' : s === src() ? 'Origin' : 'Explore →'}</small>`,
            'list' + (s === next ? ' chosen' : ''),
            graph.wordId(s),
          ),
        )
        .join('') +
      btn('inspect', icon('back') + 'Model path', 'mini', i),
  );
}

function keep() {
  if (sheet.open) sheet.close();
  mode = 'remember';
  render();
  chime(7);
  chime(14, 0.18);
}
function preview() {
  show(
    'Your connection',
    `<canvas id="postcard" width="3200" height="3840" aria-label="Word path postcard"></canvas>
 <div class="row">${btn('download', icon('save') + 'Save PNG', 'primary')}${btn('close', 'Edit card', 'outline')}</div><small>Saving downloads a picture including your words and any note you added.</small>`,
  );
  postcard();
}
function postcard() {
  const c = $('#postcard'),
    g = c.getContext('2d'),
    style = getComputedStyle(document.documentElement);
  g.setTransform(c.width / 1200, 0, 0, c.height / 1440, 0, 0);
  const ink = style.getPropertyValue('--ink'),
    copper = style.getPropertyValue('--copper'),
    paper = style.getPropertyValue('--bg');
  g.fillStyle = paper;
  g.fillRect(0, 0, 1200, 1440);
  function write(s, x, y, font, color = ink, max = 1060) {
    g.textAlign = 'center';
    g.fillStyle = color;
    g.font = font;
    g.fillText(s, x, y, max);
  }
  g.strokeStyle = copper;
  g.lineWidth = 4;
  for (let i = 0; i < 20; i++) {
    const a = i * Math.PI * 0.1;
    g.beginPath();
    g.moveTo(600 + 14 * Math.cos(a), 112 + 14 * Math.sin(a));
    g.lineTo(600 + Math.cos(a) * (i % 2 ? 27 : 38), 112 + Math.sin(a) * (i % 2 ? 27 : 38));
    g.stroke();
  }
  write('T H E   H U M A N   E X P E R I M E N T', 600, 213, '600 22px system-ui');
  const width = 340 + dist * 368,
    x = 600 - width / 2,
    u = 600 + width / 2;
  sky.drawCloud(g, { x, y: 537, u, v: 537, r: Math.min(180, width * 0.39), spread: 1, power: 1 }, 0.51, 0.7, true);
  const size = Math.min(width * 0.68, 360);
  write(origin, x, 555, 'italic 420 94px News', ink, size);
  write(answer, u, 555, 'italic 420 94px News', copper, size);
  g.strokeStyle = copper;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x + size * 0.52, 528);
  g.lineTo(u - size * 0.52, 528);
  g.stroke();
  if (note) write(note, 600, 827, 'italic 420 48px News');
  if (graph.has(answer)) {
    paths.forEach((p, i) => {
      const color = style.getPropertyValue(i ? '--sea' : '--ice');
      write(`${name(models[i])}  ·  Layer ${layer(models[i])}`, 600, 940 + i * 158, '550 27px system-ui', color);
      write(p.length ? describe(p) : `${src()} → ${dst()}  ·  No path within 3 steps`, 600, 997 + i * 158, '500 41px system-ui');
    });
    write(`First ${k} ${k === 1 ? 'neighbour' : 'neighbours'} per step  ·  ${graph.edition}`, 600, 1246, '400 22px system-ui');
  } else write('A personal association', 600, 1075, 'italic 420 54px News', copper);
  write('adaptiveweights', 600, 1350, '750 32px system-ui');
}

function back() {
  film.stop();
  if (mode === 'remember' && graph.has(answer)) mode = 'paths';
  else if (mode === 'paths' || mode === 'remember') {
    mode = 'ask';
    reverse = false;
  } else return;
  render();
}
function navigate(act, v) {
  const [i, j, q] = v.split('-').map(Number);
  switch (act) {
    case 'about':
      about();
      break;
    case 'close':
      sheet.close();
      break;
    case 'example':
      distanceLab ? enter('moon', 'coffee') : enter(origin === 'kitchen' ? 'home' : 'kitchen');
      break;
    case 'back':
      if (sheet.open) sheet.close();
      back();
      break;
    case 'reset':
      if (sheet.open) sheet.close();
      reset();
      break;

    case 'skip':
      film.stop();
      finish();
      orbit(true);
      break;
    case 'replay':
      paused = false;
      reveal(true);
      break;
    case 'pause':
      film.freeze();
      paused = !paused;
      tools();
      orbit(true);
      break;
    case 'theme':
      toggleLab();
      night = !night;
      tools();
      orbit(true);
      break;
    case 'sound':
      sound = !sound;
      tools();
      if (sound) chime(7);
      else hush();
      break;
    case 'original':
      location.href = './';
      break;

    case 'reverse': {
      const field = $('.hint');
      field.textContent = 'Checking the return route…';
      graph
        .ensure(dst())
        .then(() => {
          if (!field.isConnected) return;
          reverse = !reverse;
          calculate(true);
          render(true);
          chime(3);
        })
        .catch(() => (field.textContent = 'Couldn’t load this word. Try again.'));
      break;
    }
    case 'cycle':
      variant[i] = (variant[i] + 1) % routes[i].length;
      update();
      $(`[data-act=cycle][data-value="${i}"]`)?.focus({ preventScroll: true });
      chime(7);
      break;
    case 'all':
      listModels();
      break;
    case 'switch':
      listModels(i);
      break;
    case 'detail':
      detail(models[i], i, variant[i]);
      break;
    case 'inspect':
      detail(i, models.includes(i) ? models.indexOf(i) : null);
      break;
    case 'alternative':
      detail(i, null, j);
      break;
    case 'node':
      edge(models[i], variant[i], j);
      break;
    case 'edge':
      edge(i, j, q);
      break;
    case 'replace':
      if (j === models[1 - i]) {
        models.reverse();
        variant.reverse();
      }
      models[i] = j;
      variant[i] = q || 0;
      sheet.close();
      update();
      break;
    case 'follow': {
      // Buttons carry a vocabulary index. Never render a word supplied by the DOM.
      if (!/^\d+$/.test(v) || !Number.isSafeInteger(i)) return;
      const selected = graph.words[i];
      if (!selected) return;
      sheet.close();
      if (selected !== src() && selected !== dst()) {
        origin = src();
        answer = selected;
        note = '';
        reverse = false;
        reveal();
      }
      break;
    }
    case 'keep':
      keep();
      break;
    case 'download': {
      const a = document.createElement('a');
      a.href = $('#postcard').toDataURL();
      a.download = 'word-path.png';
      a.click();
      break;
    }
  }
}
document.addEventListener('click', (e) => {
  if (e.target === sheet) {
    sheet.close();
    return;
  }
  const b = e.target.closest('[data-act]');
  if (b) navigate(b.dataset.act, b.dataset.value || '');
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.matches('.introform')) distanceLab ? enter($('#bLab').value, $('#aLab').value) : enter($('.introform input').value);
  if (e.target.id === 'memory') preview();
});

function choose(n) {
  n = Math.min(10, Math.max(1, Math.round(n)));
  if (k === n) return;
  k = n;
  dist = (k - 1) / 9;
  const left = counts[0];
  update(true, true);
  chime([0, 2, 4, 7, 9, 12, 14, 16, 19, 21][k - 1]);
  if (counts[0] !== left) chime(k + 7, 0.052);
}
document.addEventListener('input', (e) => {
  if (e.target.id === 'near') choose(+e.target.value);
  if (e.target.id === 'note') note = e.target.value;
  if (e.target.matches('.introform input')) $('#error').textContent = '';
});
document.addEventListener('keydown', (e) => {
  keyboard = true;
  if (e.key === 'Escape' && !sheet.open && !$('#library').open && !dLab.open) back();
  if (mode !== 'paths' || film.active || e.target !== $('#dest')) return;
  const delta = { ArrowUp: sky.vertical ? -1 : 1, ArrowDown: sky.vertical ? 1 : -1, ArrowRight: 1, ArrowLeft: -1 };
  if (e.key in delta) {
    e.preventDefault();
    choose(k + delta[e.key]);
  } else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    choose(e.key === 'Home' ? 1 : 10);
  }
});
let drag;
document.addEventListener('pointerdown', (e) => {
  keyboard = false;
  if (mode !== 'paths' || film.active || !e.target.closest('#dest,#grip') || !e.isPrimary || e.button !== 0) return;
  const vertical = sky.vertical;
  drag = { id: e.pointerId, start: vertical ? e.clientY : e.clientX, value: k, vertical, length: sky.travel };
  $('#dest').setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove', (e) => {
  if (drag?.id !== e.pointerId) return;
  const dx = (drag.vertical ? e.clientY : e.clientX) - drag.start;
  choose(drag.value + (9 * dx) / drag.length);
});
document.addEventListener('pointerup', () => {
  drag = null;
});
document.addEventListener('pointercancel', () => {
  if (drag) choose(drag.value);
  drag = null;
});
document.addEventListener('visibilitychange', film.freeze);
mq.addEventListener('change', () => {
  paused = mq.matches;
  if (paused && film.active) {
    film.stop();
    finish();
  }
  tools();
  orbit(true);
});
async function restoreLab() {
  const state = history.state;
  if (state && graph.has(state.origin) && graph.has(state.answer)) {
    origin = state.origin;
    answer = state.answer;
    reverse = state.reverse;
    try {
      await graph.ensure(src());
      mode = 'paths';
      k = state.k;
      dist = (k - 1) / 9;
      models = state.models;
      variant = state.variant;
      calculate();
    } catch {
      mode = 'ask';
      reverse = false;
    }
  }
  tools();
  render();
}
restoreLab();
