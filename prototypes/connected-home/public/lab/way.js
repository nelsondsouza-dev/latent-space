(function wayHome() {
  'use strict';
  const phi = modelsLab.findIndex((m) => m.id === 'phi-4-mini-reasoning'),
    llama = modelsLab.findIndex((m) => m.id === 'llama-3.1-70b');
  const out = graph.routes(phi, 'home', 'kitchen')[0],
    back = graph.routes(phi, 'kitchen', 'home')[0],
    long = graph.routes(llama, 'home', 'kitchen')[0];
  if (
    out.join() !== 'home,house,kitchen' ||
    back.join() !== 'kitchen,household,home' ||
    long.join() !== 'home,room,bedroom,kitchen' ||
    rank(phi, 'house', 'home')
  )
    throw Error('Data edition mismatch');
  const counts = (k, rev = false) =>
    modelsLab.map((_, i) => !!graph.routes(i, rev ? 'kitchen' : 'home', rev ? 'home' : 'kitchen', k).length);
  const $ = elLab,
    stage = rootLab,
    s = history.state?.way || {};
  let page = s.page || 0,
    k = s.k || 10,
    guess = s.guess || '',
    tried = s.tried || '',
    broken = s.broken || false;
  let paused = false,
    drag,
    keyboard = false;
  const still = () => reduceLab.matches || paused;
  const names = ['The way home', 'Two paths out', 'The way back', 'The missing step', 'The detour', 'Round trip'];
  const btn = (key, text, cls = '') => `<button data-way="${key}" class="${cls}">${text}</button>`;
  const arrow =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>';
  const goNext = (text) => btn('next', text + ' ' + arrow, 'go');
  stage.innerHTML = `<div id="wayBar">${btn('back', '← Back')}<div><button id="wayTitle" data-library aria-haspopup="dialog"></button><div id="waySteps" aria-hidden="true"></div></div>${btn('pause', 'Pause')}</div>
<div id="field"><canvas aria-hidden="true"></canvas>
<em id="fromWord">home</em><em id="toWord">kitchen</em>
<em id="house">house</em><em id="room">room</em><em id="bedroom">bedroom</em><em id="viaWord"></em></div>
<section id="narrative"><div id="byline"></div><h1 tabindex="-1"></h1><p id="reason"></p><div id="decide"></div></section>
<div id="wayFoot">${btn('reset', '↻ Restart')}${btn('proof', 'Inspect the ranks ↗')}</div><div class="srWay" role="status"></div>`;
  const field = $('#field'),
    canvas = $('#field canvas'),
    ctx = canvas.getContext('2d');
  const a = $('#fromWord'),
    b = $('#toWord'),
    deck = $('#decide');
  const find = (key) => stage.querySelector('[data-way="' + key + '"]');
  const screen = $('#narrative h1'),
    say = $('#reason'),
    note = $('#byline');
  const nodes = ['house', 'room', 'bedroom', 'viaWord'].map((key) => $('#' + key));
  const save = () => history.replaceState({ way: { page, k, guess, tried, broken } }, '');
  function explain() {
    const result = counts(k);
    screen.textContent = result.filter(Boolean).length + ' of 28 models reach kitchen.';
    note.innerHTML = `<span class="beads" aria-hidden="true">${result.map((hit) => `<i class="${hit ? 'lit' : ''}"></i>`).join('')}</span>`;
    say.innerHTML =
      k === 8
        ? 'Llama loses its route. <b>Room</b> is ninth on home’s list. Phi’s shorter route still works.'
        : broken
          ? 'The link to <b>room</b> is back. Llama needs nine choices. Phi goes through <b>house</b>.'
          : 'Each step follows one of the ten closest words. Pull <b>kitchen</b> toward home to try eight.';
    $('#choiceCount').textContent = k;
    $('#limit').value = k;
    b.setAttribute('aria-valuenow', k);
    b.setAttribute('aria-valuetext', k + ' choices per step');
    find('next').innerHTML = (broken ? 'Follow Phi home' : 'Try eight choices') + ' ' + arrow;
    $('#room').classList.toggle('lost', k === 8);
    $('.srWay').textContent = screen.textContent + ' ' + say.textContent;
  }
  function setLimit(n, instant = false) {
    n = Math.max(8, Math.min(10, n));
    if (n === k) return;
    k = n;
    if (k === 8) broken = true;
    for (const el of document.querySelectorAll('.site-bar nav a[href*="trail=home"]')) {
      const url = new URL(el.href);
      url.searchParams.set('limit', k);
      el.href = url;
    }

    explain();
    save();
    move(instant ? 0 : 300);
  }
  function render(initial = false) {
    stage.dataset.step = page;
    $('#wayTitle').innerHTML = 'The way home <span aria-hidden="true">⌄</span>';
    $('#waySteps').title = names[page];
    $('#waySteps').innerHTML = names.map((_, i) => `<i class="${i <= page ? 'done' : ''}"></i>`).join('');
    find('back').textContent = page ? '← Back' : '← Map';
    find('pause').textContent = paused ? 'Resume' : 'Pause';
    find('pause').hidden = reduceLab.matches;
    $('#wayFoot').hidden = !page;
    note.textContent = page ? 'Phi-4 Mini  ·  Layer ' + modelsLab[phi].layer + '  ·  Top 10' : '28 models  ·  One word at a time';
    b.hidden = !page;
    for (const attr of [
      'role',
      'tabindex',
      'aria-label',
      'aria-valuemin',
      'aria-valuemax',
      'aria-valuenow',
      'aria-valuetext',
      'aria-orientation',
    ])
      b.removeAttribute(attr);
    for (const [i, el] of nodes.entries()) el.hidden = ![page, page === 1, page === 1, page >= 4][i];
    $('#viaWord').textContent = page === 5 ? back[1] : tried || '?';
    $('#viaWord').classList.toggle('lost', page === 4 && !!tried);
    $('#house').classList.toggle('lost', page === 3);
    for (const node of nodes) node.removeAttribute('data-rank');
    if (page === 5) {
      $('#house').dataset.rank = 'Outward';
      $('#viaWord').dataset.rank = 'Return';
    }
    let title = '',
      reason = '',
      buttons = '';
    if (!page) {
      title = 'Can you find your way back?';
      reason = 'Can AI models get from <b>home</b> to <b>kitchen</b> in three steps or fewer? Let’s try the round trip.';
      buttons = goNext('Go to kitchen') + `<a href="${urlLab('home')}">Choose my own word</a>`;
    } else if (page === 1) {
      b.setAttribute('role', 'slider');
      b.tabIndex = 0;
      b.setAttribute('aria-label', 'Drag kitchen to change choices per step');
      b.setAttribute('aria-valuemin', 8);
      b.setAttribute('aria-valuemax', 10);
      buttons =
        `<label id="limitRow">Choices per step<input type="range" min="8" max="10" id="limit" value="${k}" aria-label="Choices per step"><output id="choiceCount"></output></label>` +
        goNext('Try eight choices');
    } else if (page === 2) {
      title = 'Can Phi retrace both steps?';
      reason = 'Back at ten choices, can Phi go from <b>kitchen</b> to <b>house</b>, then from house to <b>home</b>?';
      buttons = btn('yes', 'Yes, same way') + btn('no', 'It gets stuck');
    } else if (page === 3) {
      title = 'Phi gets stuck at house.';
      reason =
        (guess === 'no' ? 'You called it. ' : '') + 'Kitchen lists <b>house</b> fifth. But <b>home</b> is missing from house’s top ten.';
      buttons = goNext('Find another way');
    } else if (page === 4) {
      title = tried ? 'One more turn.' : 'Which word leads home?';
      reason = tried
        ? `Kitchen lists <b>${tried}</b> at #${rank(phi, 'kitchen', tried)}. Its own top ten leave out home. Try another.`
        : 'All three are close to kitchen. Only one has <b>home</b> in its own top ten.';
      buttons = ['bedroom', 'household', 'garden'].map((w) => btn(w, w, tried === w ? 'miss' : '')).join('');
    } else {
      title = 'You found another way home.';
      reason =
        'Out through <b>house</b>, back through <b>household</b>. Only ' +
        counts(10, true).filter(Boolean).length +
        ' of 28 models find any way back in three steps.';
      buttons = `<a class="go" href="${urlLab('distance')}">Try your own pair ${arrow}</a>` + btn('card', 'Keep this route');
    }
    screen.textContent = title;
    say.innerHTML = reason;
    deck.innerHTML = buttons;
    if (page === 1) explain();
    if (page === 4 && tried) $('.srWay').textContent = say.textContent;
    $('.site-bar #explore').href = mapLink(page >= 2 && page !== 5 ? 'kitchen' : 'home', phi);
    const focus = new URLSearchParams({
      trail: 'home',
      step: page === 0 ? 'start' : page === 3 ? 'stuck' : page >= 5 ? 'done' : page === 4 ? 'detour' : page === 2 ? 'predict' : 'arrived',
      limit: k,
      via: 'way',
      guess,
    });
    for (const [sel, path] of [
      ['#explore', './'],
      ['.journey', './journey.html'],
      ['#compare-lists', './compare.html'],
      ['[data-tab=Learnings]', './learnings.html'],
    ]) {
      $('.site-bar ' + sel).href = path + '?' + focus;
    }

    save();
    move(initial || keyboard ? 0 : page === 1 ? 1850 : page === 5 ? 1600 : 920);
    if (!initial) {
      screen.focus({ preventScroll: true });
      if (deck.getBoundingClientRect().bottom > innerHeight - parseFloat(getComputedStyle(document.body).paddingBottom))
        deck.scrollIntoView({ block: 'nearest' });
      else scrollTo(0, 0);
    }
  }
  function proof() {
    const group = (i, path) =>
      `<h3>${modelsLab[i].name} · layer ${modelsLab[i].layer}</h3>` +
      path
        .slice(1)
        .map((y, j) => {
          const x = path[j],
            r = rank(i, x, y);
          return `<a class="data" href="${i === phi && x === 'house' && y === 'home' ? `./compare.html?trail=home&step=stuck&limit=${k}` : compareLink(x, y, i)}"><span>${x} → ${y}</span><strong>${r ? (r > k ? '#' + r + ' · excluded' : '#' + r) : 'Outside top ten'} ↗</strong></a>`;
        })
        .join('');
    details(
      'Follow the ranks',
      `<p>Each arrow follows the first word’s list. Rank 1 is its closest neighbour. We allow the first ${k} choices at each step. Open a row to inspect the lists.</p>` +
        group(phi, out) +
        (page === 1 ? group(llama, long) : '') +
        (page >= 3 ? group(phi, [...out].reverse()) : '') +
        (page === 5 ? group(phi, back) : '') +
        `<p>Counts use each model’s default layer. A missing route means we couldn’t reach the word within three steps under this rule.</p>`,
    );
  }
  stage.addEventListener('click', (e) => {
    const key = e.target.closest('[data-way]')?.dataset.way;
    if (!key) return;
    keyboard = e.detail === 0;
    if (key === 'proof') return proof();
    if (key === 'card') return postcard();
    if (key === 'pause') {
      paused = !paused;
      find('pause').textContent = paused ? 'Resume' : 'Pause';
      move(0);
      return;
    }
    if (key === 'back' && !page) {
      location.href = './';
      return;
    }
    if (key === 'next' && page === 1 && !broken) {
      setLimit(8, keyboard);
      return;
    }
    if (key === 'reset') {
      page = 0;
      broken = false;
      k = 10;
      tried = guess = '';
    } else if (key === 'back') {
      page--;
      if (page === 4) tried = '';
      if (page === 1 && broken) k = 8;
    } else if (page === 4) {
      if (!rank(phi, key, 'home')) {
        tried = key;
        render();
        find(key).focus({ preventScroll: true });
        return;
      }
      page++;
    } else {
      if (page === 2) guess = key;
      page++;
      if (page === 2) k = 10;
    }
    render();
  });
  stage.addEventListener('input', (e) => {
    if (e.target.id === 'limit') setLimit(+e.target.value, true);
  });
  b.onkeydown = (e) => {
    if (page !== 1) return;
    const n = { ArrowLeft: k - 1, ArrowDown: k - 1, ArrowRight: k + 1, ArrowUp: k + 1, Home: 8, End: 10 }[e.key];
    if (n) {
      e.preventDefault();
      setLimit(n, true);
    }
  };
  b.onpointerdown = (e) => {
    if (page !== 1) return;
    b.setPointerCapture(e.pointerId);
    drag = { pos: portrait ? e.clientY : e.clientX, k };
  };
  b.onpointermove = (e) => {
    if (!drag || page !== 1) return;
    setLimit(drag.k + Math.round(((portrait ? e.clientY : e.clientX) - drag.pos) / Math.max(21, axis * 0.054)), true);
  };
  b.onlostpointercapture = () => {
    drag = null;
  };

  let w,
    h,
    dpr,
    portrait,
    axis,
    cross,
    anim = 0,
    t0 = 0,
    duration = 0,
    start = 0,
    split = 0,
    dest = 0,
    clock = 0,
    last = 0;
  let theme, colors;
  const tau = Math.PI * 2,
    { cos, sin, PI } = Math;
  const clamp = (n) => Math.min(1, Math.max(0, n));
  const ease = (n) => n * n * (3 - 2 * n);
  let seed = 3771;
  const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;

  const dots = Array.from({ length: 14000 }, (_, i) => {
    const strand = i % 8,
      v = rand() * tau,
      side = strand < 4 ? 0 : 1;
    const theta = (rand() + side) * PI + 0.14 * sin(v * 2);
    const fine = (rand() + rand() + rand() - 1.5) * (i % 8 === 0 || i % 8 === 4 ? 0.36 : 0.043);
    const wave = theta * 3 + v * 0.3 + strand * 1.57;
    const r = 1 + 0.152 * cos(wave) + 0.052 * sin(5 * theta + v) + fine;
    const u = theta * 2,
      t = rand();
    return {
      x: cos(theta) * r,
      y: sin(theta) * r,
      z: sin(wave) * 0.65,
      dx: cos(u),
      dy: sin(u),
      fine,
      side,
      r: rand() ** 4 * 0.88 + 0.36,
      t,
      v,
      theta,
      u,
      bucket: strand % 4,
    };
  });
  const bins = Array.from({ length: 16 }, () => []);
  dots.forEach((d, i) => {
    d.index = i;
    bins[d.side * 8 + d.bucket * 2 + (d.t > 0.53 ? 1 : 0)].push(d);
  });
  let hoverX = 0,
    hoverY = 0,
    leanX = 0,
    leanY = 0;
  field.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || still()) return;
    const r = field.getBoundingClientRect();
    hoverX = (e.clientX - r.x) / r.width - 0.5;
    hoverY = (e.clientY - r.y) / r.height - 0.5;
  });
  field.onpointerleave = () => {
    hoverX = hoverY = 0;
  };
  function palette() {
    theme = document.documentElement.dataset.theme;
    const css = getComputedStyle(document.documentElement);
    const color = (x) => css.getPropertyValue('--' + x).trim();
    colors = ['ice', 'sea', 'copper', 'ink', 'edge', 'bg', 'paper'].map(color);
    colors.push(theme === 'dark' ? '#ffd388' : '#ac5109');
  }
  function resize() {
    const W = field.clientWidth,
      H = field.clientHeight;
    if (w === W && h === H && devicePixelRatio === dpr) return;
    w = W;
    h = H;
    portrait = w < 660 && h > w * 0.68;
    axis = portrait ? h : w;
    cross = portrait ? w : h;
    dpr = Math.min(3.5, Math.max(devicePixelRatio, Math.min(2, 2560 / w)));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(1);
  }
  const place = (e, x, y) => {
    e.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) translate(-50%,-50%)`;
  };
  function draw(t) {
    if (!w || !h) return;
    const c = ctx;
    const [blue, green, copper, ink, line, bg, paper, gold] = colors;
    c.clearRect(0, 0, w, h);
    const reach = axis * (portrait ? 0.35 : 0.345),
      left = axis / 2 - reach * Math.min(1, split),
      right = axis / 2 + reach * split;
    const startAt = page ? left : axis / 2,
      endAt = right,
      span = endAt - startAt;
    const mid = cross / 2,
      radius = Math.min(w * 0.33, h * 0.391);
    const pos = (x, y) => (portrait ? [mid + y, x] : [x, mid + y]);
    const from = pos(left, 0),
      to = pos(right, 0);
    place(a, ...from);
    place(b, ...to);
    a.style.fontSize = Math.min(radius * 0.68, 144) * (1 - 0.4 * split) + 'px';
    b.style.fontSize = Math.min(radius * 0.38, portrait ? 84 : w * 0.085, 84) + 'px';
    if (page === 1 && b.getAttribute('aria-orientation') !== (portrait ? 'vertical' : 'horizontal'))
      b.setAttribute('aria-orientation', portrait ? 'vertical' : 'horizontal');
    const time = clock * 0.00029;

    const n = w < 650 ? 8100 : dots.length;
    const burst = page === 5 ? sin(t * PI) : 0;
    const xrad = portrait ? radius * 0.7 : Math.min(radius * 0.71, w * 0.144),
      yrad = portrait ? Math.min(h * 0.137, radius * 0.54) : radius * 0.68;
    const swell = 1 + 0.024 * sin(2 * time) + burst * 0.14;
    leanX += (hoverX - leanX) * 0.1;
    leanY += (hoverY - leanY) * 0.1;
    const q = page === 1 ? ease(clamp(split / 0.73)) : split;
    c.save();
    for (const [j, group] of bins.entries()) {
      c.fillStyle = [blue, blue, green, green, copper, copper, gold, gold][j >> 1];
      c.globalAlpha = (j % 2 ? 0.91 : 0.46) * (q > 0.49 ? 0.87 : 1);
      c.beginPath();
      for (const d of group) {
        if (d.index >= n) break;
        const center = d.side ? to : from;
        const wave = d.v + d.theta * 3 + time;
        const radial = 1 + 0.138 * cos(wave) * sin(d.theta * 2 + time * 0.5) + d.fine + 0.065 * sin(d.theta * 5 + time);
        const z = sin(wave);
        const x = (cos(d.theta + time * 0.24) * radial + 0.066 * z + 0.13 * z * leanX) * radius * 1.08;
        const y = (sin(d.theta + time * 0.24) * radial + 0.115 * z + 0.15 * z * leanY) * radius * 0.92;
        const depth = (0.92 + 0.115 * cos(d.u * 3 + time + d.v) + d.fine + 0.086 * sin(d.u * 4 + time)) * swell;
        const xx = w / 2 + x + (center[0] - w / 2 + (d.dx * depth + 0.11 * z * leanX) * xrad - x) * q;
        const yy = h / 2 + y + (center[1] - h / 2 + (d.dy * depth + 0.14 * z * (1 + leanY)) * yrad - y) * q;
        const size = d.r * (1 + 0.21 * z) * (w > 1750 ? 1.48 : 1);
        c.moveTo(xx + size, yy);
        c.arc(xx, yy, size, 0, tau);
      }
      c.fill();
    }
    c.restore();

    if (!page) return;
    const opening = page === 1 && start === 0;
    const fade = opening ? clamp((t - 0.32) * 4) : 1;
    b.style.opacity = opening ? clamp((t - 0.12) * 3) : 1;
    for (const node of nodes) node.style.opacity = fade;
    if (opening && t < 0.31) return;
    const arc = Math.min(cross * (portrait ? 0.264 : 0.29), span * 0.48);
    function pt(u, side) {
      return pos(startAt + span * u, side * sin(PI * u) * arc);
    }
    const at = (el, u, side) => {
      const [x, y] = pt(u, side);
      place(el, x + (portrait ? side * 6 : 0), y + (portrait ? 0 : side * 6));
    };
    at(nodes[0], 0.5, -1);
    at(nodes[1], 0.32, 1);
    at(nodes[2], 0.68, 1);
    at(nodes[3], 0.5, 1);
    function track(side, col, reversed, cut, progress) {
      const p = (u) => pt(reversed ? 1 - u : u, side);
      c.save();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      const stop = cut ? (reversed ? 0.73 : 0.16) : 1;
      const run = Math.min(stop, progress);
      const path = (end, offset = 0) => {
        c.beginPath();
        for (let i = 0; i <= 100; i++) {
          const u = (i * end) / 100,
            [x, y] = p(u),
            v = sin(PI * u) * offset;
          c.lineTo(x + (portrait ? v : 0), y + (portrait ? 0 : v));
        }
        c.stroke();
      };
      c.strokeStyle = cut ? line : col;
      c.setLineDash([1, 5]);
      c.globalAlpha = 0.64;
      c.lineWidth = 1.1;
      path(1);
      if (page === 4 && side === 1 && !tried) {
        c.restore();
        return;
      }
      c.setLineDash([]);
      c.globalAlpha = 0.15;
      c.lineWidth = 0.7;
      c.strokeStyle = col;
      for (let j = -5; j <= 5; j++) path(run, j * (3 + sin(j * 0.43 + time)));
      c.globalAlpha = 0.95;
      c.lineWidth = 1.5;
      path(run);
      c.fillStyle = col;
      for (let j = 0; j < 350; j++) {
        const d = dots[j],
          u = (d.t + time * 0.39) % 1;
        if (u > run) continue;
        const [x, y] = p(u),
          v = sin(u * PI) * (d.z * 9 + sin(d.v + 8 * u + time) * 5);
        c.globalAlpha = d.t * 0.72 + 0.15;
        c.beginPath();
        c.arc(x + (portrait ? v : 0), y + (portrait ? 0 : v), d.r * 0.83, 0, tau);
        c.fill();
      }
      c.globalAlpha = 1;
      for (let u of [0.2, 0.8]) {
        if (u > run) continue;
        const [x, y] = p(u),
          [X, Y] = p(u + 0.003);
        c.save();
        c.translate(x, y);
        c.rotate(Math.atan2(Y - y, X - x));
        c.beginPath();
        c.moveTo(-5, -4);
        c.lineTo(1, 0);
        c.lineTo(-5, 4);
        c.stroke();
        c.restore();
      }
      if (cut && progress >= stop) {
        const [x, y] = p(stop);
        c.fillStyle = paper;
        c.beginPath();
        c.arc(x, y, 10, 0, tau);
        c.fill();
        c.strokeStyle = copper;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(x - 4, y - 4);
        c.lineTo(x + 4, y + 4);
        c.moveTo(x + 4, y - 4);
        c.lineTo(x - 4, y + 4);
        c.stroke();
      }
      const u = ((time * 0.55) % 1) * run,
        [x, y] = p(progress < 1 ? run : u);
      c.fillStyle = col;
      c.beginPath();
      c.arc(x, y, 3.3, 0, tau);
      c.fill();
      c.restore();
    }
    track(-1, blue, page === 3, page === 3, opening ? clamp((t - 0.25) * 1.7) : page === 3 ? t : 1);
    if (page === 1) track(1, green, false, k === 8, opening ? clamp((t - 0.36) * 1.6) : 1);
    if (page >= 4) track(1, green, true, page === 4 && !!tried, t);
    if (page === 5 && t > 0.72) {
      c.strokeStyle = green;
      c.globalAlpha = (1 - t) * 3.5;
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(...from, (t - 0.72) * radius * 4, 0, tau);
      c.stroke();
      c.globalAlpha = 1;
    }
  }
  function frame(now) {
    anim = 0;
    if (document.hidden) return;
    const t = duration ? clamp((now - t0) / duration) : 1;
    if (last && !still()) clock += Math.min(48, now - last);
    last = now;
    split = start + (dest - start) * ease(clamp(t * (page === 1 ? 1.85 : 1)));
    draw(t);
    if (!still()) anim = requestAnimationFrame(frame);
  }
  function move(ms) {
    cancelAnimationFrame(anim);
    duration = still() ? 0 : ms;
    t0 = performance.now();
    start = split;
    dest = page === 0 ? 0 : page === 1 ? 1 - (10 - k) * 0.13 : 1;
    frame(t0);
  }
  function postcard() {
    const card = document.createElement('canvas');
    card.width = 1800;
    card.height = 2100;
    const c = card.getContext('2d');
    c.fillStyle = colors[5];
    c.fillRect(0, 0, 1800, 2100);
    c.textAlign = 'center';
    const label = (txt, y, font, col = 3) => {
      c.fillStyle = colors[col];
      c.font = font;
      c.fillText(txt, 900, y);
    };
    label('A D A P T I V E   W E I G H T S     /     L A T E N T   S P A C E', 156, '34px system-ui');
    for (const d of dots) {
      const r = 585 + 42 * d.z;
      c.fillStyle = colors[d.y > 0 ? 1 : 0];
      c.beginPath();
      c.arc(900 + d.x * r, 981 + d.y * r, d.r * 3, 0, tau);
      c.fill();
    }
    label('home', 724, 'italic 158px News');
    label('house   →   kitchen', 958, 'italic 118px News', 0);
    label('household   →   home', 1152, 'italic 118px News', 1);
    label('The way home', 1840, 'italic 132px News');
    label('Phi-4 Mini    ·    Layer 6    ·    Top ten neighbours', 1960, '42px system-ui');
    details(
      'Your round trip',
      '<img id="printWay" alt="Home to house to kitchen, back via household to home"><div class="acts"><a id="saveWay" class="act solid" download="the-way-home.png">Save image</a><button class="act" id="shareWay">Copy replay link</button></div>',
    );
    const src = card.toDataURL();
    $('#printWay').src = src;
    $('#saveWay').href = src;
    $('#shareWay').onclick = (e) => copyLab(new URL(urlLab('way'), location.href).href, e.currentTarget);
  }
  palette();
  resize();
  render(true);
  new ResizeObserver(resize).observe(field);
  new MutationObserver(() => {
    palette();
    draw(1);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  reduceLab.addEventListener('change', () => {
    find('pause').hidden = reduceLab.matches;
    move(0);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) move(0);
  });
})();
