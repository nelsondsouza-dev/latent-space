'use strict';
(() => {
  if (window.inTrail) return;
  const $ = (q) => document.querySelector(q);
  const groups = [
    ['Start with yourself', ['way', 'home', 'first']],
    ['Question the map', ['cat', 'layers', 'bank']],
    ['Play with language', ['tomorrow', 'return', 'distance']],
    ['Follow an association', ['poem', 'love', 'mother']],
  ];
  const features = [
    ['The way home', 'Follow nearby words from home to kitchen. Can you find your way back?', ['home', 'kitchen']],
    ['Vanishing neighbourhood', 'Pick the words that look closest to cat. See what the map left out.', ['cat']],
    ['A poem of neighbours', 'Start with rain. Choose each new word from the last one’s ten closest neighbours.', ['rain', 'dawn']],
    ['The life of a word', 'Follow bank and banker through a model. When do the two come closest?', ['bank', 'banker']],
  ];
  let focus = history.state?.feature || 0;
  const icon = (d) =>
    `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const arrow = icon('M4 12h16m-6-6 6 6-6 6');
  $('#collection').innerHTML = `<div class="collection-head"><h1>Experiments</h1><div id="resume"></div></div>
<section class="exhibit" aria-label="Featured experiments">
 <div class="ex-copy"><span id="cue">Featured experiment</span>
 <div aria-live="polite" aria-atomic="true"><h2></h2><p></p></div>
 <div class="ex-action"><a id="featureLink"></a><span id="time"></span></div></div>
 <div id="art" aria-hidden="true"><canvas></canvas><div id="artLabels"></div></div>
 <div class="paging"><button id="prevFeature" aria-label="Previous featured experiment">${icon('M20 12H4m6-6-6 6 6 6')}</button>
 <span id="featureNo"></span><button id="nextFeature" aria-label="Next featured experiment">${arrow}</button>
 </div>
 <button id="freeze" aria-label="Pause illustration"></button>
</section>
<a id="trailInvite" href="./?trail=home"><span>Home → Kitchen</span> <b>Follow one discovery through all five tabs →</b></a><div class="browse"><h2>All experiments <sup>12</sup></h2><a href="#groups" aria-label="Browse all experiments">${icon('M12 4v16m-6-6 6 6 6-6')}</a></div>
<div id="groups"></div><footer>Time estimates are approximate. Progress stays in this browser tab. <button id="clear">Clear progress</button></footer>
<dialog id="confirm"><strong>Clear experiment progress?</strong><p>This removes saved results for these experiments in this tab.</p><form method="dialog"><button value="cancel">Cancel</button><button value="clear">Clear progress</button></form></dialog>`;
  const art = $('#art'),
    canvas = $('#art canvas'),
    ctx = canvas.getContext('2d'),
    motion = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = motion.matches,
    t = 0,
    last = 0,
    raf = 0,
    w = 0,
    h = 0,
    visible = true,
    old = focus,
    progress = 1;
  let targetX = 0,
    targetY = 0,
    tiltX = 0,
    tiltY = 0,
    start;
  const { sin, cos, PI } = Math;
  let seed = 13099;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const clouds = Array.from({ length: 16 }, (_, i) =>
    Array.from({ length: 925 }, (_, j) => {
      const v = rand() * 2 * PI,
        u = rand() * PI + (i > 7 ? PI : 0);
      const scatter = (rand() + rand() + rand() - 1.5) * (j % 9 ? 0.03 : 0.255);
      return { u, v, s: scatter, r: 0.37 + rand() ** 3 * 0.94, offset: i % 4, side: i > 7 ? 1 : -1 };
    }),
  );
  let paint = [];
  function palette() {
    const style = getComputedStyle(document.documentElement);
    paint = ['ice', 'sea', 'ice', 'sea', 'sun', 'hot', 'sun', 'hot'].map((k) => style.getPropertyValue('--' + k).trim());
  }
  function project(m, d, out) {
    const { u, v, side, s, offset } = d;
    const d1 = t * 0.38 + u * 3 + v;
    const tilt = 0.14 * tiltY;
    let x, y, z;
    if (m === 0) {
      const a = u - PI / 2;
      const f = 0.076 * cos(v + u * 4 + t * 0.49) + s;
      x = sin(a) * (0.827 + f) + 0.07 * cos(a) * sin(d1);
      y = 0.39 * sin(2 * a) + 0.09 * sin(d1) + s - x * 0.102;
      z = sin(v + u * 4 + t * 0.49);
    } else if (m === 1) {
      const r = 0.52 + 0.18 * cos(v) + s,
        theta = u + t * 0.12;
      x = cos(theta) * r * 1.25;
      y = sin(theta) * r * 0.63 + 0.1 * sin(theta * 2 + t + v) + side * 0.033;
      z = sin(v + u);
    } else if (m === 2) {
      const radius = 0.68 + 0.16 * sin(6 * u + 0.85 * sin(v) + t * 0.43) + s;
      x = cos(u) * radius * 1.03 + 0.04 * sin(v);
      y = sin(u) * radius * 0.65 + 0.05 * sin(5 * u + 0.33 * t + v) - x * 0.06;
      z = sin(u + t * 0.23 + v);
    } else {
      const j = (offset + (side > 0 ? 4 : 0)) / 7 - 0.5;
      x = cos(u * 2) * (0.58 + s) + 0.02 * cos(v) + j * 0.4;
      y = sin(u * 2) * 0.086 + j * 0.85 + s * 0.5 + 0.018 * cos(d1) - x * 0.16;
      z = sin(u * 2) * 0.8;
    }
    out[0] = x + z * 0.06 * tiltX;
    out[1] = y + z * (0.035 + tilt);
    out[2] = z;
  }
  const first = [],
    second = [];
  function draw() {
    if (!w) return;
    const scale = Math.min(w * 0.48, h * 0.685),
      p = progress * progress * (3 - 2 * progress);
    ctx.clearRect(0, 0, w, h);
    tiltX += (targetX - tiltX) * 0.1;
    tiltY += (targetY - tiltY) * 0.1;
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.fillStyle = paint[i >> 1];
      ctx.globalAlpha = i % 2 ? 0.94 : 0.48;
      const batch = clouds[i];
      for (let j = 0; j < (w < 500 ? 512 : batch.length); j++) {
        const d = batch[j];
        project(focus, d, first);
        if (p < 1) {
          project(old, d, second);
          for (let k = 0; k < 3; k++) first[k] = second[k] + (first[k] - second[k]) * p;
        }
        const x = w * 0.5 + first[0] * scale,
          y = h * 0.5 + first[1] * scale,
          r = d.r * (1 + 0.24 * first[2]) * (w < 500 ? 0.82 : 1.05);
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, 2 * PI);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function frame(now) {
    raf = 0;
    const dt = last ? Math.min(56, now - last) : 0;
    last = now;
    t += dt / 1000;
    progress = Math.min(1, progress + dt / 780);
    draw();
    if (!paused && !document.hidden && visible) raf = requestAnimationFrame(frame);
  }
  function wake() {
    cancelAnimationFrame(raf);
    last = 0;
    if (paused || motion.matches) progress = 1;
    frame(performance.now());
  }
  function setPause(value) {
    paused = value;
    $('#freeze').hidden = motion.matches;
    $('#freeze').setAttribute('aria-label', paused ? 'Play illustration' : 'Pause illustration');
    $('#freeze').innerHTML = icon(paused ? 'M7 4l12 8-12 8Z' : 'M8 5v14M16 5v14');
    wake();
  }
  function show(index, animate = false) {
    old = focus;
    focus = (index + features.length) % features.length;
    history.replaceState({ feature: focus }, '');
    const [title, desc, labels] = features[focus],
      [slug, , , minutes] = chapters[focus];
    $('.ex-copy h2').textContent = title;
    $('.ex-copy p').textContent = desc;
    $('#featureLink').href = continueLink(slug);
    $('#featureLink').innerHTML = (shelf()[slug] ? 'Resume' : 'Begin experiment') + arrow;
    $('#time').textContent = '~' + minutes + ' min';
    $('#featureNo').textContent = `0${focus + 1}  /  04`;
    art.dataset.art = slug;
    $('#artLabels').innerHTML = labels.map((word) => `<em>${word}</em>`).join('');
    progress = animate && !paused && !motion.matches ? 0 : 1;
    if (!progress) {
      $('#artLabels').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 220, fill: 'backwards' });
      $('.ex-copy').animate(
        [
          { opacity: 0.4, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 215, easing: 'ease-out' },
      );
    }
    wake();
  }
  function refresh() {
    try {
      const target = sessionStorage.getItem('aw-investigation-v1');
      if (target) {
        const url = new URL(target, location.href);
        if (url.origin === location.origin && url.searchParams.get('trail') === 'home') {
          $('#trailInvite').href = url;
          $('#trailInvite b').textContent = 'Resume the investigation →';
        }
      }
    } catch {}
    const s = shelf(),
      last = chapters.filter((c) => s[c[0]]).sort((a, b) => s[b[0]].at - s[a[0]].at)[0];
    $('#resume').innerHTML = last ? `<a href="${continueLink(last[0])}">Resume <span>${last[1]}</span> ${arrow}</a>` : '';
    $('#clear').hidden = !last;
    $('#groups').innerHTML = groups
      .map(
        ([name, items]) =>
          `<section><h3>${name}</h3>${items.map((slug) => menuRow(chapters.find((c) => c[0] === slug))).join('')}</section>`,
      )
      .join('');
    show(focus);
  }
  $('#theme').onclick = () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('ls-theme', theme);
    } catch {}
    palette();
    wake();
  };
  $('#freeze').onclick = () => setPause(!paused);
  $('#nextFeature').onclick = (e) => show(focus + 1, !!e.detail);
  $('#prevFeature').onclick = (e) => show(focus - 1, !!e.detail);
  $('#clear').onclick = () => $('#confirm').showModal();
  $('#confirm').onclose = (e) => {
    if (e.target.returnValue === 'clear') {
      try {
        sessionStorage.removeItem(shelfKey);
      } catch {}
      refresh();
    }
  };
  art.onpointerdown = (e) => {
    start = e.clientX;
    art.setPointerCapture(e.pointerId);
  };
  art.onpointermove = (e) => {
    const r = art.getBoundingClientRect();
    targetX = (e.clientX - r.left) / w - 0.5;
    targetY = (e.clientY - r.top) / h - 0.5;
  };
  art.onpointerleave = () => {
    targetX = targetY = 0;
  };
  art.onpointercancel = () => {
    start = null;
  };
  art.onpointerup = (e) => {
    if (start == null) return;
    const d = e.clientX - start;
    start = null;
    if (Math.abs(d) > 42) show(focus + (d < 0 ? 1 : -1), true);
    else if (Math.abs(d) < 7) $('#featureLink').click();
  };
  new ResizeObserver(() => {
    w = art.clientWidth;
    h = art.clientHeight;
    const ratio = Math.min(3, Math.max(devicePixelRatio, 2));
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    wake();
  }).observe(art);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  }).observe(art);
  motion.onchange = () => setPause(motion.matches);
  document.addEventListener('visibilitychange', wake);
  addEventListener('pageshow', (e) => {
    if (e.persisted) refresh();
  });
  palette();
  refresh();
  setPause(paused);
})();
