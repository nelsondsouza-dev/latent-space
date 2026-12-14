(() => {
  'use strict';
  const $ = (q) => document.querySelector(q),
    $$ = (q) => Array.from(document.querySelectorAll(q));
  const tabs = ['Map', 'Journey', 'Experiments', 'Compare', 'Learnings'];
  const paths = ['./', './journey.html', './experiments.html', './compare.html', './learnings.html'];
  let tab = tabs.indexOf(document.body.dataset.page);
  const main = $('#trail'),
    reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const steps = ['start', 'find', 'via', 'arrived', 'predict', 'stuck', 'clear', 'detour', 'done'];
  const ref = 'aw-investigation-v1';
  let data,
    models,
    phi,
    model,
    coords,
    coordsPromise,
    S,
    stopScene = () => {},
    instant = false,
    paused = false,
    change = 0,
    pointAt = null;
  const svg = (d) =>
    `<svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const arrow = svg('M4 12h16m-6-6 6 6-6 6');

  const swapIcon = svg('M4 8h16l-4-4M20 16H4l4 4');
  const btn = (act, txt, cls = '', extra = '') => `<button type="button" class="${cls}" data-key="${act}" ${extra}>${txt}</button>`;
  const primary = (key, text) => btn(key, text + arrow, 'primary');
  const word = (w) => `<em>${w}</em>`;
  const rank = (a, b, i = phi) => models[i].rows[a].indexOf(b) + 1;
  const has = (a, b, i = phi, k = S.limit) => {
    const r = rank(a, b, i);
    return !!r && r <= k;
  };
  const label = (r) => (r ? '#' + r : 'Outside 10');
  const short = (m) =>
    m.id === 'phi-4-mini-reasoning'
      ? 'Phi-4 Mini'
      : m.name
          .replace(/^gemma-/, 'Gemma ')
          .replace(/-pt$/, '')
          .replace('3-27b', '3 27B')
          .replace('DeepSeek-R1-Distill-', 'DeepSeek R1 · ');
  const reverse = () => ['stuck', 'clear', 'detour', 'done'].includes(S.step);
  function focusPair() {
    let pair;
    if (S.step === 'done') pair = ['household', 'home'];
    else if (reverse()) {
      const via = S.step === 'detour' ? 'household' : S.mid;
      pair = S.firstLeg ? ['kitchen', via] : [via, 'home'];
    }
    else if (['via', 'arrived', 'predict'].includes(S.step)) pair = [S.mid, 'kitchen'];
    else pair = ['home', S.mid];
    return S.flip ? pair.reverse() : pair;
  }
  function parse() {
    const q = new URLSearchParams(location.search);
    const step = steps.includes(q.get('step')) ? q.get('step') : 'start';
    const second = models.findIndex((m) => m.id === q.get('vs'));
    const limit = Number(q.get('limit'));
    const s = {
      step,
      mid: q.get('mid') === 'household' ? 'household' : 'house',
      guess: ['yes', 'no'].includes(q.get('guess')) ? q.get('guess') : '',
      limit: [8, 9, 10].includes(limit) ? limit : 10,
      flip: q.get('flip') === '1',
      vs: second >= 0 && second !== phi ? second : 8,
      miss: '',
      wide: q.get('wide') === '1',
      angle: Number.isFinite(Number(q.get('turn'))) ? Number(q.get('turn')) : 0,
      tilt: Math.max(-0.85, Math.min(0.85, Number(q.get('pitch') ?? 0.09) || 0)),
    };
    s.miss = model.rows[step === 'detour' ? 'kitchen' : step === 'via' ? s.mid : 'home'].find((w) => w === q.get('miss')) || '';
    if (s.step === 'done' && limit < 9) s.limit = 10;
    if (['clear', 'stuck'].includes(s.step))
      s.step = has('kitchen', s.mid, phi, s.limit) && has(s.mid, 'home', phi, s.limit) ? 'clear' : 'stuck';
    // A cutoff changes the evidence, not the pair under investigation.
    const via = s.step === 'detour' ? 'household' : s.mid;
    const start = q.get(s.flip ? 'to' : 'from');
    s.firstLeg = start === 'kitchen' || (start !== via && (s.step === 'detour' || !has('kitchen', via, phi, s.limit)));
    return s;
  }
  function href(idx) {
    const [from, to] = focusPair();
    const q = new URLSearchParams({
      trail: 'home',
      step: S.step,
      mid: S.mid,
      from,
      to,
      limit: S.limit,
      m: model.id,
      layer: model.layer,
      vs: models[S.vs].id,
      edition: data.edition,
    });
    for (const key of ['flip', 'wide', 'miss', 'guess']) if (S[key]) q.set(key, S[key] === true ? '1' : S[key]);
    if (S.angle) q.set('turn', S.angle.toFixed(3));
    if (S.tilt !== 0.09) q.set('pitch', S.tilt.toFixed(3));
    return paths[idx] + '?' + q;
  }
  function sync(push = false) {
    const [from, to] = focusPair();
    const url = href(tab);
    for (const [i, a] of $$('.site-bar nav a').entries()) {
      a.href = href(i);
      if (i === tab) {
        if (!a.hasAttribute('aria-current')) {
          a.setAttribute('aria-current', 'page');
          a.insertAdjacentHTML('afterbegin', '<i class="lens" aria-hidden="true"></i>');
        }
      } else {
        a.removeAttribute('aria-current');
        a.querySelector('.lens')?.remove();
      }
    }
    document.body.dataset.page = tabs[tab];
    document.title = tabs[tab] + ' · The way home · Latent Space';
    Object.assign(main.dataset, { step: S.step, from, to, limit: S.limit, model: model.id, layer: model.layer });
    history[push ? 'pushState' : 'replaceState']({ trail: true }, '', url);
    try {
      sessionStorage.setItem(ref, url);
    } catch {}
  }
  function reset(patch = {}) {
    S = {
      ...S,
      step: 'start',
      mid: 'house',
      limit: 10,
      flip: false,
      miss: '',
      guess: '',
      wide: false,
      angle: 0,
      tilt: 0.09,
      vs: 8,
      ...patch,
    };
  }
  function changeTo(i, updates = {}, push = true) {
    if (updates.step && updates.step !== S.step) Object.assign(S, { flip: false, miss: '' });
    Object.assign(S, updates);
    // Commit before animating. A new tap replaces only the incoming view, never the navigation controls.
    tab = i;
    sync(push);
    render();
    scrollTo(0, 0);
    $('h1')?.focus({ preventScroll: true });
    if (!instant && !reduced.matches && !paused) {
      $('.view').animate(
        [{ opacity: 0.48, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
        { duration: 180, easing: 'cubic-bezier(.2,.75,.25,1)' },
      );
    }
  }
  const top = () =>
    `<div class="trail-tools">${btn('overview', `<i></i>The way home ${svg('M7 10l5 5 5-5')}`, 'context', 'aria-haspopup="dialog"')}<span class="rule">Phi-4 Mini <span>· Layer ${model.layer}</span> · Top ${S.limit}</span>${btn('share', svg('M12 16V3m-5 5 5-5 5 5M5 13H3v8h18v-8h-2'), 'only', 'aria-label="Share this view" title="Share this view"')}</div>`;
  function title(eyebrow, heading, body) {
    return `<div class="trail-copy"><div class="caption">${eyebrow}</div><h1 tabindex="-1">${heading}</h1><p>${body}</p></div>`;
  }
  function actions(...buttons) {
    return `<div class="trail-actions">${buttons.join('')}</div>`;
  }
  function render() {
    stopScene();
    pointAt = null;
    change++;
    main.innerHTML =
      top() +
      `<section class="view">${[mapView, journeyView, experimentView, compareView, learnView][tab]()}</section><div id="alert" role="status"></div>`;
    if (tab === 0) startMap();
    else if ($('#ribbon')) startRibbon();
    if (tab === 2 && !reverse()) armDrag();
  }
  function mapView() {
    const done = S.step === 'done',
      start = S.step === 'start',
      [x, y] = focusPair();
    const heading = start ? 'What’s close to ' + word('home') + '?' : done ? 'Your way home.' : `${word(x)} → ${word(y)}`;
    const body = start
      ? 'Each dot is a word. Turn the map, then try to reach kitchen in just two steps.'
      : done
        ? `${S.mid === 'household' ? 'You retraced both steps through <b>household</b>.' : 'You went out through <b>house</b> and came back through <b>household</b>.'} Your route is part of a map of 30,000 words.`
        : `${has(x, y) ? y + ' ranks ' + label(rank(x, y)) + ' for ' + x + '.' : y + ' is outside the top ' + S.limit + ' for ' + x + '.'} The map shows an approximation. The ranking decides which steps count.`;
    const route = done ? `<div class="sentence">${['home', S.mid, 'kitchen', 'household', 'home'].map(word).join(' → ')}</div>` : '';
    return `<div id="atlas"><canvas aria-label="Phi-4 Mini word positions. Drag to rotate."></canvas><div id="pins"></div><div class="map-tools">${btn('turn', svg('M5 13a7 7 0 1 1 2 4M5 8v5h5'), 'only', 'aria-label="Rotate the word map" title="Rotate"')}${btn('wide', S.wide ? 'Zoom to route' : 'All 30,000', 'mini')}${btn('pause', paused ? 'Play' : 'Pause', 'mini', reduced.matches ? 'hidden' : '')}</div><div id="loadPoint" role="status">Loading word positions…</div></div>
 ${title(done ? 'Round trip · Phi-4 Mini' : start ? '01 / 05 · Map' : 'Map · Selected connection', heading, body)}${route}
 ${actions(done ? primary('share', 'Keep this discovery') : primary('nextMap', start ? 'Play home → kitchen' : 'Continue investigation'), done ? btn('replay', 'Start again', 'quiet') : btn('ranks', 'Inspect neighbours', 'quiet'))}`;
  }
  function ribbon(a, b, m = '') {
    return `<div id="ribbon" aria-hidden="true"><canvas></canvas><em class="a">${a}</em><em class="b">${b}</em>${m ? `<em class="m">${m}</em>` : ''}<span id="pulse"></span></div>`;
  }
  function journeyView() {
    const stage = S.step;
    if (['arrived', 'predict', 'stuck', 'clear', 'done'].includes(stage)) {
      const returning = stage === 'done',
        a = returning ? 'kitchen' : 'home',
        b = returning ? 'home' : 'kitchen',
        m = returning ? 'household' : S.mid;
      return (
        ribbon(a, b, m) +
        title(
          '02 / 05 · Journey',
          returning ? 'You made it home.' : 'You reached kitchen.',
          `<b>${a} → ${m}</b> ranks ${label(rank(a, m))}. The next step, <b>${m} → ${b}</b>, ranks ${label(rank(m, b))}.`,
        ) +
        actions(
          returning ? primary('map', 'See the round trip') : primary('experiment', 'Test the way back'),
          btn('redo', 'Play again', 'quiet'),
        )
      );
    }
    const detour = stage === 'detour',
      via = stage === 'via';
    const a = detour ? 'kitchen' : via ? S.mid : 'home',
      goal = detour ? 'home' : 'kitchen',
      miss = S.miss;
    const head = detour
      ? 'Find another way ' + word('home') + '.'
      : via
        ? `One step to ${word('kitchen')}.`
        : `Two steps to ${word('kitchen')}.`;
    const copy = miss
      ? via
        ? `You picked ${miss}. Pick the destination itself to finish.`
        : `${miss} doesn’t list ${goal} in its top ${S.limit}. Try another neighbour.`
      : detour && S.limit < 9
        ? 'At eight choices, no word here reaches home in one more step. Widen the list to nine.'
        : via
          ? `You chose ${S.mid}. Find kitchen in its closest words.`
          : detour
            ? `Pick a neighbour of kitchen that lists home in its own top ${S.limit}.`
            : 'Pick a neighbour of home that has kitchen on its own list.';
    return (
      title(detour ? 'Return journey' : '02 / 05 · Journey', head, copy) +
      `<div class="wheel"><div class="hub"><em>${a}</em></div><div class="choices">${model.rows[a]
        .slice(0, S.limit)
        .map((w, j) => btn('pick', `<small>${String(j + 1).padStart(2, '0')}</small>${w}`, w === miss ? 'wrong' : '', `data-w="${w}"`))
        .join('')}</div></div>` +
      actions(
        detour && S.limit < 9 ? primary('widen', 'Allow nine choices') : btn('hint', 'Show a hint', 'quiet'),
        via ? btn('redo', 'Try a different word', 'quiet') : btn('map', 'Back to map', 'quiet'),
      )
    );
  }
  function experimentView() {
    const m = S.mid,
      got = reverse(),
      clear = has('kitchen', m) && has(m, 'home');
    const done = S.step === 'done',
      detour = S.step === 'detour';
    const a = done || got ? 'kitchen' : 'home',
      b = a === 'home' ? 'kitchen' : 'home';
    const result = clear
      ? 'Both arrows reverse.'
      : !has('kitchen', m)
        ? `Phi gets stuck at ${word('kitchen')}.`
        : `Phi gets stuck at ${word(m)}.`;
    const correct = (S.guess === 'yes') === clear;
    const reason = clear
      ? `Kitchen lists ${m} at #${rank('kitchen', m)}, and ${m} lists home at #${rank(m, 'home')}.`
      : !has('kitchen', m)
        ? 'Kitchen lists household ninth. Only eight words can be used.'
        : `Kitchen lists ${m} fifth. But <b>home</b> is missing from ${m}’s top ten.`;
    return (
      ribbon(a, b, done ? 'household' : m) +
      title(
        '03 / 05 · Experiments',
        done ? 'A complete loop.' : got ? result : 'Can you retrace both steps?',
        done
          ? 'Your journey went through ' + S.mid + ' and returned through household.'
          : got
            ? (S.guess && correct ? 'You called it. ' : '') + reason
            : `You can go from home to kitchen through <b>${m}</b>. Does the same route work backwards?`,
      ) +
      (got
        ? actions(
            primary('compare', 'Compare the two directions'),
            btn(done ? 'map' : detour ? 'backgame' : 'retry', done ? 'View route' : detour ? 'Try the detour' : 'Predict again', 'quiet'),
          )
        : actions(btn('yes', 'Yes, same way'), btn('no', 'It breaks')) +
          `<p class="aside">${S.step === 'predict' ? 'Or drag kitchen back toward home.' : 'Testing the route through ' + m + '.'}</p>`)
    );
  }

  function compareView() {
    const [x, y] = focusPair();
    const vs = models[S.vs],
      r = rank(x, y),
      alt = rank(x, y, S.vs),
      forward = has(x, y);
    const table = (i) => {
      const m = models[i],
        target = rank(x, y, i);
      return `<div class="rank-list"><div class="rank-head">${i === phi ? `<b>${short(m)}</b>` : `<select id="against" aria-label="Comparison model">${models.map((n, j) => (j === phi ? '' : `<option value="${j}" ${j === i ? 'selected' : ''}>${short(n)}</option>`)).join('')}</select>`}<small>Layer ${m.layer}</small></div>
  <ol>${m.rows[x].map((w, j) => `<li class="${w === y ? 'tracked ' : ''}${j >= S.limit ? 'excluded' : ''}"><small>${j + 1}</small>${w}</li>`).join('')}</ol>
  <strong>${target ? y + ' · #' + target : y + ' · outside ten'}</strong></div>`;
    };
    const text = forward
      ? `Phi ranks ${y} <b>#${r}</b> for ${x}.`
      : r
        ? `${y} is #${r}, beyond the current cutoff of ${S.limit}.`
        : `Phi leaves <b>${y}</b> out of ${x}’s top ten.`;
    return (
      title('04 / 05 · Compare', `${word(x)} → ${word(y)}`, text + ` ${short(vs)} ${alt ? 'ranks it #' + alt : 'leaves it out'}.`) +
      `<div class="comparison">${table(phi)}${table(S.vs)}</div>` +
      actions(primary('learn', 'See all 28 models'), btn('flip', swapIcon + ' Reverse', 'quiet')) +
      `<p class="aside">Reverse checks ${y} → ${x} under the same rule.</p>`
    );
  }
  function learnView() {
    const [x, y] = focusPair();
    const direct = models.filter((_, i) => has(x, y, i)).length,
      other = models.filter((_, i) => has(y, x, i)).length;
    const both = models.filter((_, i) => has(x, y, i) && has(y, x, i)).length;
    const row = (a, b, num) =>
      `<div class="censusRow"><div>${word(a)} → ${word(b)}<b>${num} <small>/ 28</small></b></div><div class="lights">${models.map((m, i) => `<i class="${has(a, b, i) ? 'on ' : ''}${i === phi ? 'phi' : ''}" title="${m.name} · ${label(rank(a, b, i))}"></i>`).join('')}</div></div>`;
    return (
      title(
        '05 / 05 · Learnings',
        'Closeness has a direction.',
        `Each word has its own nearest neighbours. With ${S.limit} choices per step, <b>${both} of 28</b> models list this pair both ways.`,
      ) +
      `<div id="census">${row(x, y, direct)}${row(y, x, other)}<p class="key">One dot per model · Ring marks Phi · Filled means listed</p>
 <label id="cutline">Choices per step<input aria-label="Choices per step" id="range" type="range" min="8" max="10" value="${S.limit}"><output>${S.limit}</output></label></div>
 <p class="lesson">${has('kitchen', 'household') ? 'Phi lists household ninth for kitchen. Can you use it to get home?' : 'At eight choices, kitchen loses household. Try nine to bring it back.'}</p>` +
      actions(
        S.step === 'done'
          ? primary('map', 'See your route on Map')
          : !reverse()
            ? primary('continue', S.step === 'arrived' || S.step === 'predict' ? 'Predict the return' : 'Continue Journey')
            : primary('detour', S.mid === 'household' ? 'Play the return' : 'Find another way home'),
        btn('all', 'Inspect all ranks', 'quiet'),
      )
    );
  }
  function menu(title, body) {
    const dialog = $('#trailMenu');
    dialog.innerHTML = `<div class="dialogTop"><h2 id="dialogName">${title}</h2>${btn('close', '×', 'only', 'aria-label="Close"')}</div>${body}`;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function overview() {
    const [x, y] = focusPair();
    const targets = [
      `./?w=${x}&m=${model.id}`,
      `./journey.html?from=home&to=kitchen&m=${model.id}&play=${model.id},llama-3.1-70b,codellama-34b-hf,gemma-3-27b-pt`,
      './experiments.html',
      `./compare.html?w=${x}&track=${y}&m=${model.id}&vs=${models[S.vs].id}&version=${data.edition}`,
      './learnings.html',
    ];
    menu(
      'The way home',
      `<p>One investigation across five tabs. Your selected step is <b>${x} → ${y}</b>. Phi-4 Mini uses layer ${model.layer} with ${S.limit} choices per step.</p>
 <div class="stopList">${['Explore the map', 'Play the outward route', 'Predict the return', 'Inspect the lists', 'Check all 28 models'].map((v, i) => btn('go', `<b>${tabs[i]}</b><span>${v}</span>`, i === tab ? 'here' : '', `data-n="${i}"`)).join('')}</div>
 <p>Full tools use their usual lists and settings. Your investigation stays in this tab.</p>
 ${actions(`<a class="primary" href="${targets[tab]}${targets[tab].includes('?') ? '&' : '?'}backTrail=1">Open full ${tabs[tab]} ${arrow}</a>`, btn('reset', 'Start over', 'quiet'))}
 <small>Edition ${data.edition} · Fixed prompt “The word is …” · Rankings use cosine similarity. Map positions are a 3D projection.</small>`,
    );
  }
  function storeView() {
    const url = new URL(href(tab), location.href).href;
    const stepsText = S.step === 'done' ? `home → ${S.mid} → kitchen → household → home` : `${focusPair().join(' → ')}`;
    menu(
      'Keep this discovery',
      `<div id="souvenir"><small>Adaptive Weights · The way home</small><em>${stepsText}</em><small>Phi-4 Mini · Layer ${model.layer} · Top ${S.limit}</small></div><p>This link restores this view, including the direction and your choices.</p><input aria-label="Link to this view" readonly id="linkValue">${actions(btn('copy', 'Copy link', 'primary'), btn('close', 'Done', 'quiet'))}`,
    );
    $('#linkValue').value = url;
  }
  function selectedRanks() {
    const [x, y] = focusPair();
    menu(
      'Both directions',
      `<p>Rank 1 is closest. A dash means outside the recorded top ten. The same cutoff of ${S.limit} applies in both directions.</p>
 <table><thead><tr><th>Model</th><th>${x} → ${y}</th><th>${y} → ${x}</th></tr></thead><tbody>${models
   .map(
     (m, i) =>
       `<tr><td>${short(m)} · L${m.layer}</td>${[
         [x, y],
         [y, x],
       ]
         .map(([a, b]) => `<td>${rank(a, b, i) || '–'}${has(a, b, i) ? ' ✓' : ''}</td>`)
         .join('')}</tr>`,
   )
   .join('')}</tbody></table>`,
    );
  }
  function neighbours(source = focusPair()[0]) {
    menu(
      'Closest to ' + source,
      `<p>Phi-4 Mini · Layer ${model.layer}. The numbers come from the original ranking. The map can place them differently.</p><ol class="neighbours">${model.rows[source].map((w, i) => `<li><span>${i + 1}</span>${w}${i >= S.limit ? ' · excluded' : ''}</li>`).join('')}</ol>` +
        actions(primary('journey', 'Open Journey'), btn('close', 'Close', 'quiet')),
    );
  }
  function act(key, node) {
    const dialog = $('#trailMenu');
    if (key === 'close') {
      dialog.close();
      return;
    }
    if (key === 'copy') {
      const val = $('#linkValue');
      val.select();
      navigator.clipboard
        ?.writeText(val.value)
        .then(() => (node.textContent = 'Copied'))
        .catch(() => {
          node.textContent = 'Select and copy';
        });
      return;
    }
    if (key === 'overview') return overview();
    if (key === 'share') return storeView();
    if (key === 'ranks') return neighbours();
    if (key === 'all') return selectedRanks();
    if (key === 'hint') {
      const hint =
        S.step === 'via'
          ? 'Look for kitchen at #' + rank(S.mid, 'kitchen')
          : S.step === 'detour'
            ? 'Look for household at #9.'
            : 'Try house, the word ranked second.';
      $('#alert').textContent = hint;
      return;
    }
    if (key === 'reset')
      return menu(
        'Start over?',
        `<p>Replace this route with a fresh Home investigation.</p>${actions(btn('confirmReset', 'Start over', 'primary'), btn('close', 'Cancel', 'quiet'))}`,
      );
    if (dialog.open) dialog.close();
    switch (key) {
      case 'confirmReset':
      case 'replay':
        reset();
        return changeTo(0);
      case 'go':
        return visit(+node.dataset.n);
      case 'map':
        return visit(0);
      case 'continue':
      case 'nextMap':
        return visit(S.step === 'done' ? 0 : ['stuck', 'clear'].includes(S.step) ? 3 : ['arrived', 'predict'].includes(S.step) ? 2 : 1);
      case 'journey':
        return visit(1);
      case 'redo':
        return changeTo(1, { step: 'find', flip: false, guess: '', mid: 'house', miss: '' });
      case 'retry':
        return changeTo(2, { step: 'predict', guess: '' });
      case 'experiment':
        return changeTo(2, { step: 'predict', guess: '' });
      case 'compare':
        return visit(3);
      case 'learn':
        return visit(4);
      case 'flip':
        return changeTo(tab, { flip: !S.flip }, false);
      case 'detour':
      case 'backgame':
        return changeTo(1, { step: 'detour', firstLeg: true });
      case 'widen':
        return changeTo(1, { limit: 9, miss: '' }, false);
      case 'pick': {
        const w = node.dataset.w;
        if (S.step === 'detour') {
          if (has('kitchen', w) && has(w, 'home')) return changeTo(0, { step: 'done', firstLeg: false, wide: false });
        } else if (S.step === 'via') {
          if (w === 'kitchen') return changeTo(1, { step: 'arrived' });
        } else if (has('home', w) && has(w, 'kitchen')) return changeTo(1, { step: 'via', mid: w });
        changeTo(1, { miss: w }, false);
        return;
      }
      case 'yes':
      case 'no':
      case 'trace':
        return changeTo(2, {
          step: has('kitchen', S.mid) && has(S.mid, 'home') ? 'clear' : 'stuck',
          firstLeg: !has('kitchen', S.mid),
          guess: key === 'trace' ? '' : key,
        });
      case 'wide':
      case 'turn':
      case 'pause':
        return pointAt?.(key);
    }
  }
  function visit(index) {
    if (index === tab) return;
    changeTo(index);
  }
  function bind() {
    const d = document.createElement('dialog');
    d.id = 'trailMenu';
    d.setAttribute('aria-labelledby', 'dialogName');
    document.body.append(d);
    document.addEventListener('click', (e) => {
      instant = e.detail === 0;
      const a = e.target.closest('.site-bar nav a');
      if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        const i = $$('.site-bar nav a').indexOf(a);
        if (i === tab && i === 2) return overview();
        return visit(i);
      }
      const b = e.target.closest('[data-key]');
      if (b) act(b.dataset.key, b);
      if (e.target === d && e.target.getBoundingClientRect().top > e.clientY) d.close();
    });
    $('#theme').onclick = () => {
      const v = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = v;
      try {
        localStorage.setItem('ls-theme', v);
      } catch {}
      pointAt?.('theme');
    };
    main.addEventListener('change', (e) => {
      if (e.target.id === 'against') {
        S.vs = +e.target.value;
        sync();
        render();
        $('#against').focus({ preventScroll: true });
      }
    });
    main.addEventListener('input', (e) => {
      if (e.target.id !== 'range') return;
      const range = e.target;
      if (S.limit !== +range.value) S.guess = '';
      S.limit = +range.value;
      if (S.step === 'done' && S.limit < 9) {
        S.step = 'detour';
        S.firstLeg = false;
      }
      if (S.miss && !has(S.step === 'detour' ? 'kitchen' : S.step === 'via' ? S.mid : 'home', S.miss)) S.miss = '';
      if (['clear', 'stuck'].includes(S.step)) S.step = has('kitchen', S.mid) && has(S.mid, 'home') ? 'clear' : 'stuck';
      sync();
      const temp = document.createElement('div');
      temp.innerHTML = learnView();
      for (const sel of ['.trail-copy', '.lesson', '.trail-actions']) $(sel).replaceWith(temp.querySelector(sel));
      $$('.censusRow').forEach((r, i) => r.replaceWith(temp.querySelectorAll('.censusRow')[0]));
      $('#cutline output').textContent = S.limit;
      $('.rule').innerHTML = `Phi-4 Mini <span>· Layer ${model.layer}</span> · Top ${S.limit}`;
    });
    window.addEventListener('popstate', () => {
      if (d.open) d.close();
      tab = Math.max(
        0,
        paths.findIndex((path) => new URL(path, location.href).pathname === location.pathname),
      );
      S = parse();
      sync();
      render();
    });
  }
  function armDrag() {
    const el = $('#ribbon .b');
    el.classList.add('grip');
    let press = 0;
    el.onpointerdown = (e) => {
      press = e.clientX;
      el.setPointerCapture(e.pointerId);
    };
    el.onpointermove = (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      const delta = Math.min(0, Math.max(-el.parentElement.offsetWidth * 0.52, e.clientX - press));
      el.style.translate = delta + 'px';
    };
    el.onpointerup = (e) => {
      el.style.translate = '';
      if (press - e.clientX > 36) act('trace');
    };
    el.onpointercancel = () => {
      el.style.translate = '';
    };
  }

  const tau = Math.PI * 2,
    clamp = (v) => Math.max(0, Math.min(1, v));
  const mix = (a, b, t) => a + (b - a) * t;
  function palette() {
    const style = getComputedStyle(document.documentElement);
    return ['ice', 'sea', 'hot', 'sun', 'bg', 'ink', 'paper', 'sub', 'orchid'].map((name) => style.getPropertyValue('--' + name).trim());
  }
  function surface(canvas, paint) {
    let w,
      h,
      g = canvas.getContext('2d'),
      raf = 0,
      dead = false,
      last = -1,
      t = 0,
      colors = palette();
    const redraw = () => {
      if (!dead) {
        colors = palette();
        loop(performance.now());
      }
    };
    function loop(now) {
      if (dead) return;
      cancelAnimationFrame(raf);
      if (document.hidden || !w) return;
      const dt = last < 0 ? 0 : Math.min(50, now - last);
      last = now;
      if (!paused && !reduced.matches) t += dt * 0.001;
      const again = paint(g, w, h, colors, t, dt);
      if (again) raf = requestAnimationFrame(loop);
    }
    function resize() {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      const dpr = Math.min(3, Math.max(devicePixelRatio, Math.min(2.25, 2650 / w)));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      redraw();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    document.addEventListener('visibilitychange', redraw);
    reduced.addEventListener('change', redraw);
    stopScene = () => {
      dead = true;
      observer.disconnect();
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', redraw);
      reduced.removeEventListener('change', redraw);
    };
    return redraw;
  }
  function circle(g, x, y, r) {
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, tau);
  }
  function arrowHead(g, x, y, a, c) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.beginPath();
    g.moveTo(-6, -4);
    g.lineTo(1, 0);
    g.lineTo(-6, 4);
    g.strokeStyle = c;
    g.lineWidth = 1.9;
    g.stroke();
    g.restore();
  }
  async function startMap() {
    const canvas = $('#atlas canvas'),
      status = $('#loadPoint'),
      token = change;
    try {
      if (!coords) {
        coordsPromise ??= fetch('/data/' + data.file)
          .then(async (r) => {
            if (!r.ok) throw Error();
            const a = new Int16Array(await r.arrayBuffer());
            if (a.length !== data.count * 3) throw Error();
            return a;
          })
          .catch((e) => {
            coordsPromise = null;
            throw e;
          });
        coords = await coordsPromise;
      }
    } catch {
      if (token === change) {
        status.innerHTML = 'Map data unavailable. ' + btn('reload', 'Try again');
        status.querySelector('button').onclick = () => {
          status.textContent = 'Opening map…';
          startMap();
        };
      }
      return;
    }
    if (token !== change) return;
    status.remove();
    const done = S.step === 'done',
      begin = S.step === 'start',
      [x, y] = focusPair();
    const labels = done ? [...new Set(['home', S.mid, 'kitchen', 'household'])] : begin ? ['home', 'house', 'household'] : [x, y];
    const pins = $('#pins');
    pins.innerHTML = labels
      .map((w) => `<button class="pin ${w}" aria-label="${w}, inspect neighbours" data-word="${w}">${w}</button>`)
      .join('');
    const elements = [...pins.children];
    for (const el of elements) el.onclick = () => neighbours(el.dataset.word);
    let angle = S.angle,
      tilt = S.tilt,
      z = S.wide ? 1 : 0,
      dest = z,
      drag = null,
      showTour = done && !S.wide && !instant && !reduced.matches && !paused;
    const indices = Object.fromEntries(Object.entries(data.links).map(([k, v]) => [k, v * 3]));
    const home = indices.home;
    const cloudColors = [0, 1, 2, 3, 8];
    const clusters = Array.from({ length: 15 }, () => []);
    for (let i = 0; i < coords.length; i += 3) {
      const group = (Math.floor((coords[i] + 32768) / 9000) + Math.floor((coords[i + 2] + 32768) / 11000)) % 5;
      clusters[3 * group + ((i / 3) % 3)].push(i);
    }
    const redraw = surface(canvas, (g, w, h, C, t, dt) => {
      const light = document.documentElement.dataset.theme !== 'dark';
      if (showTour) {
        z = clamp((t - 1.05) / 2.7);
        z = z * z * (3 - 2 * z);
        if (t >= 3.75) {
          showTour = false;
          dest = 0;
        }
      }
      if (!showTour) z = paused || reduced.matches ? dest : mix(z, dest, 1 - Math.exp(-dt / 370));
      const theta = angle + 2.23 + (drag || reduced.matches || paused ? 0 : Math.sin(t * 0.32) * 0.052);
      const cs = Math.cos(theta),
        sn = Math.sin(theta),
        cx = Math.cos(tilt),
        sx = Math.sin(tilt);
      const ox = coords[home] * (1 - z),
        oy = (coords[home + 1] - 1900) * (1 - z),
        oz = coords[home + 2] * (1 - z);
      const scale = mix(Math.min(w / 18400, h / 12700), Math.min(w, h) / 67500, z);
      let px, py, pz;
      function project(i) {
        const x = coords[i] - ox,
          y = coords[i + 1] - oy,
          v = coords[i + 2] - oz,
          rot = cs * v - sn * x;
        pz = rot * cx + y * sx;
        const s = scale / (1 + pz / 110000);
        px = w * 0.5 + (cs * x + sn * v) * s;
        py = h * 0.47 + (rot * sx - y * cx) * s;
      }
      g.clearRect(0, 0, w, h);
      const base = (w < 550 ? 0.72 : 0.93) * (1 - 0.32 * z);
      for (let j = 0; j < 15; j++) {
        g.fillStyle = C[cloudColors[Math.floor(j / 3)]];
        g.globalAlpha = [0.38, 0.64, 0.87][j % 3] * (light ? 0.88 : 1);
        g.beginPath();
        for (const i of clusters[j]) {
          project(i);
          if (px < 1 || py < 1 || px >= w - 1 || py >= h - 1) continue;
          const radius = base * (0.94 + 0.23 * (j % 3)) * Math.max(0.55, 1 - Math.abs(pz) / 56000);
          circle(g, px, py, radius);
        }
        g.fill();
      }
      g.globalAlpha = 1;
      const location = {};
      for (const label of labels) {
        project(indices[label]);
        location[label] = [px, py];
      }
      const route = done ? ['home', S.mid, 'kitchen', 'household', 'home'] : begin ? [] : [x, y];
      for (let i = 1; i < route.length; i++) {
        const [a, b] = location[route[i - 1]],
          [c, d] = location[route[i]];
        const color = i < 3 ? C[0] : C[1],
          ok = has(route[i - 1], route[i]);
        const len = Math.hypot(d - b, c - a) || 1;
        const bend = done ? Math.min(27, len * 0.24) : 0;
        const q = (a + c) / 2 + ((d - b) * bend) / len,
          r = (b + d) / 2 - ((c - a) * bend) / len;
        g.beginPath();
        g.moveTo(a, b);
        g.quadraticCurveTo(q, r, c, d);
        g.strokeStyle = C[4];
        g.lineWidth = 5;
        g.stroke();
        g.setLineDash(ok ? [] : [3, 5]);
        g.lineWidth = 2;
        g.strokeStyle = ok ? color : C[2];
        g.stroke();
        g.setLineDash([]);
        if (ok) arrowHead(g, (a + 2 * q + c) / 4, (b + 2 * r + d) / 4, Math.atan2(d - b, c - a), color);
      }
      const centers = [];
      for (const [j, el] of elements.entries()) {
        const label = labels[j],
          [a, b] = location[label],
          rw = el.offsetWidth / 2 + 3;
        let best = -Infinity,
          xx,
          yy;
        for (let v = 0; v < 24; v++) {
          const dir = ((v % 8) * Math.PI) / 4,
            delta = 42 + Math.floor(v / 8) * 45;
          const x = Math.min(w - rw, Math.max(rw, a + Math.cos(dir) * (delta + rw * 0.66)));
          const y = Math.min(h - 78, Math.max(26, b + Math.sin(dir) * delta));
          let quality = -Math.hypot(x - a, y - b) - Math.abs(x - a) * 0.4;
          for (const [X, Y, R] of centers) if (Math.abs(X - x) < R + rw && Math.abs(Y - y) < 46) quality -= 500;
          for (const [X, Y] of Object.values(location)) if (Math.abs(X - x) < rw + 4 && Math.abs(Y - y) < 30) quality -= 190;
          if (quality > best) {
            best = quality;
            xx = x;
            yy = y;
          }
        }
        centers.push([xx, yy, rw]);
        el.style.transform = `translate(${Math.round(xx)}px,${Math.round(yy)}px) translate(-50%,-50%)`;
        const col = label === 'home' ? C[2] : label === 'household' ? C[1] : C[0];
        g.beginPath();
        g.moveTo(a, b);
        g.lineTo(xx, yy);
        g.lineWidth = 1;
        g.strokeStyle = col;
        g.stroke();
        g.beginPath();
        circle(g, a, b, 5.2);
        g.fillStyle = C[6];
        g.fill();
        g.lineWidth = 1.4;
        g.stroke();
        g.beginPath();
        circle(g, a, b, 2.8);
        g.fillStyle = col;
        g.fill();
        if (label === 'home') {
          g.globalAlpha = 0.56;
          g.beginPath();
          circle(g, a, b, 11 + 3 * Math.sin(t * 3));
          g.stroke();
          g.globalAlpha = 1;
        }
      }
      return !paused && !reduced.matches && !drag;
    });
    canvas.onpointerdown = (e) => {
      if (!e.isPrimary) return;
      showTour = false;
      drag = { x: e.clientX, y: e.clientY, a: angle, b: tilt };
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!drag || !e.isPrimary) return;
      angle = drag.a + (e.clientX - drag.x) * 0.008;
      tilt = Math.min(0.85, Math.max(-0.85, drag.b + (e.clientY - drag.y) * 0.005));
      redraw();
    };
    canvas.onlostpointercapture = () => {
      drag = null;
      S.angle = angle;
      S.tilt = tilt;
      sync();
      redraw();
    };
    pointAt = (key) => {
      if (key !== 'theme') showTour = false;
      if (key === 'turn') {
        angle += 0.58;
        S.angle = angle;
        sync();
      }
      if (key === 'wide') {
        dest = dest ? 0 : 1;
        S.wide = !!dest;
        sync();
        $('[data-key=wide]').textContent = dest ? 'Zoom to route' : 'All 30,000';
      }
      if (key === 'pause') {
        paused = !paused;
        $('[data-key=pause]').textContent = paused ? 'Play' : 'Pause';
      }
      redraw();
    };
  }

  function startRibbon() {
    const canvas = $('#ribbon canvas');
    // Journey replays the outward trip even after Experiments tested its reverse.
    const reverseTrip = S.step === 'done' || (tab === 2 && reverse());
    const breakFirst = !has('kitchen', S.mid);
    const broken = reverseTrip && S.step !== 'done' && (breakFirst || !has(S.mid, 'home'));
    let seed = 4421;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const dust = Array.from({ length: 5400 }, (_, i) => [
      random() * tau,
      random() * tau,
      random(),
      (random() + random() + random() - 1.5) * (i % 6 === 0 ? 0.39 : 0.094),
    ]);
    const redraw = surface(canvas, (g, w, h, c, t) => {
      g.clearRect(0, 0, w, h);
      const pad = w * 0.176,
        x = w - 2 * pad,
        y = h * 0.69,
        arc = h * 0.45;
      const turn = t * 0.22;
      for (let i = 0; i < 6; i++) {
        const side = i > 2,
          center = side ? pad + x : pad,
          hot = side ? !reverseTrip : reverseTrip;
        const r = Math.min(w * 0.148, h * 0.287);
        g.globalAlpha = 0.45 + (i % 3) * 0.21;
        g.fillStyle = c[hot ? (i % 2 ? 2 : 3) : i % 2 ? 0 : 1];
        g.beginPath();
        for (let j = i; j < dust.length; j += 6) {
          const [v, u, z, d] = dust[j],
            a = turn + v,
            rr = r * (1 + 0.14 * Math.cos(4 * a + u - t * 0.5) + d);
          circle(g, center + rr * Math.cos(a), y + rr * 0.83 * Math.sin(a) + Math.sin(u + v) * r * 0.12, 0.44 + 0.86 * z);
        }
        g.fill();
      }
      function at(u, offset = 0) {
        return [pad + x * u, y - Math.sin(u * Math.PI) * (arc + offset)];
      }
      const limit = broken ? (breakFirst ? 0.265 : 0.74) : 1;
      const head = instant || paused || reduced.matches ? limit : Math.min(limit, 0.04 + t * 0.88);
      for (let i = -11; i <= 11; i++) {
        g.globalAlpha = i ? 0.17 : 0.98;
        g.lineWidth = i ? 0.72 : 1.65;
        g.strokeStyle = reverseTrip ? c[1] : c[0];
        g.beginPath();
        for (let j = 0; j <= 110; j++) {
          const u = (head * j) / 110;
          g.lineTo(...at(u, i * (1.35 + Math.sin(8 * u + turn * 3) * 0.65)));
        }
        g.stroke();
      }
      if (broken) {
        g.setLineDash([2, 5]);
        g.strokeStyle = c[2];
        g.lineWidth = 1.4;
        g.globalAlpha = 0.87;
        g.beginPath();
        for (let j = 0; j <= 60; j++) g.lineTo(...at(limit + ((1 - limit) * j) / 60));
        g.stroke();
        g.setLineDash([]);
        const [x, y] = at(limit);
        g.beginPath();
        circle(g, x, y, 11);
        g.fillStyle = c[4];
        g.fill();
        g.beginPath();
        g.moveTo(x - 5, y - 5);
        g.lineTo(x + 5, y + 5);
        g.moveTo(x + 5, y - 5);
        g.lineTo(x - 5, y + 5);
        g.lineWidth = 2.3;
        g.stroke();
      }
      g.globalAlpha = 1;
      for (const u of [0.285, 0.72])
        if (u < head - 0.04) arrowHead(g, ...at(u), Math.atan2(-arc * Math.PI * Math.cos(u * Math.PI), x), reverseTrip ? c[1] : c[0]);
      g.fillStyle = reverseTrip ? c[1] : c[0];
      g.beginPath();
      for (let i = 0; i < 680; i++) {
        const [v, u, z] = dust[i],
          q = (z + t * 0.15) % 1;
        if (q > head) continue;
        circle(g, ...at(q, 13 * Math.sin(u + t) + 6 * Math.cos(8 * q + v)), 0.52 + 0.42 * z);
      }
      g.fill();
      if (!paused && !reduced.matches) {
        g.beginPath();
        circle(g, ...at(head === limit ? ((t * 0.37) % 1) * limit : head), 3.6);
        g.fill();
      }
      return !paused && !reduced.matches;
    });
    pointAt = redraw;
  }
  async function openInvestigation() {
    try {
      const response = await fetch('/trail-data.json');
      if (!response.ok) throw Error();
      data = await response.json();
      models = data.models;
      phi = data.phi;
      model = models[phi];
      const q = new URLSearchParams(location.search);
      if ((q.has('m') && q.get('m') !== model.id) || (q.has('layer') && q.get('layer') !== String(model.layer))) {
        main.innerHTML =
          '<h1>This investigation uses Phi-4 Mini at layer ' + model.layer + '.</h1><a href="./?trail=home">Restart with Phi-4 Mini</a>';
        return;
      }
      if (q.has('edition') && q.get('edition') !== data.edition) {
        main.innerHTML = '<h1>This link uses a different data edition.</h1><a href="./?trail=home">Restart with the current word lists</a>';
        return;
      }
      S = parse();
      bind();
      sync();
      render();
    } catch (err) {
      console.error(err);
      main.innerHTML = '<h1>Couldn’t open the word lists.</h1><p>Check your connection and retry.</p><a href="">Try again</a>';
    }
  }
  openInvestigation();
})();
