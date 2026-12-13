// The copper thread is the visitor's. Only the blue and green paths encode measured links.
const sky = (() => {
  const $ = (q) => document.querySelector(q),
    c = $('#sky'),
    g = c.getContext('2d'),
    root = $('#universe');
  const start = $('#source'),
    end = $('#dest'),
    net = $('#net'),
    TAU = Math.PI * 2;
  start.style.left = start.style.top = '0';
  let w,
    h,
    dpr,
    narrow,
    frame,
    now = 0,
    last = 0,
    age = 0,
    from,
    to,
    spec,
    night = false,
    rest = false,
    instant = false;
  let current,
    labels = [],
    pointer = [-500, -500],
    drift = [0, 0],
    aim = [0, 0],
    seed = 83726;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const noise = () => Math.sqrt(-2 * Math.log(random() + 1e-10)) * Math.sin(random() * TAU);
  const curves = [];
  // A stack of fine, irregular orbital filaments. Stable particles travel with each pole.
  for (let j = 0; j < 90; j++) {
    const side = j % 2,
      strand = random(),
      mass = random(),
      phase = random() * TAU,
      shift = noise() * 0.12;
    const points = [];
    for (let i = 0; i < 119; i++) {
      let a = random() * TAU;
      const scatter = noise() * (0.008 + random() ** 5 * 0.17);
      const sin = Math.sin(a),
        cos = Math.cos(a);
      const distance =
        1 + shift + 0.1 * Math.sin(3 * a + strand * 4) + 0.055 * Math.cos(5 * a + strand * 6) + scatter + 0.038 * Math.cos(a * 2 + phase);
      points.push([cos * distance * 1.12, sin * distance * 0.86 + cos * 0.19 * Math.cos(strand * 3), 1.06 + random() ** 2.5 * 1.58]);
    }
    curves.push({ side, phase, mass, strand, points });
  }
  const gpu = pointLayer($('#particles'), curves, () => {
    if (spec) set(spec, true);
  });
  const motes = Array.from({ length: 620 }, () => [random(), random(), random(), random() * TAU]);
  const colours = () =>
    night
      ? ['#ff8d58', '#ffbb5e', '#ff744e', '#79baff', '#44dcf0', '#929bff']
      : ['#cc4807', '#ed8617', '#a8300a', '#103e92', '#008c95', '#0864a6'];
  let palette = colours(),
    ink,
    copper,
    blue,
    green,
    paper,
    orchid;
  function theme(dark) {
    night = dark;
    palette = colours();
    const css = getComputedStyle(document.documentElement),
      get = (n) => css.getPropertyValue('--' + n).trim();
    ink = get('ink');
    paper = get('paper');
    blue = get('ice');
    green = get('sea');
    copper = get('copper');
    orchid = get('orchid');
  }
  function project(x, y) {
    return narrow ? [w / 2 + y, x] : [x, h / 2 + y];
  }
  function geometry() {
    const { mode, dist } = spec,
      intro = mode === 'ask',
      edit = mode === 'place' || mode === 'remember';
    narrow = w <= 680 && !intro;
    if (mode === 'paths' && !film.active) end.setAttribute('aria-orientation', narrow ? 'vertical' : 'horizontal');
    const len = narrow ? h : w,
      center = len / 2 - (narrow && !edit ? 23 : 0);
    const scale = Math.max(1, Math.min(w / 1720, h / 762, 2.2));
    const size = intro
      ? Math.min(246 * scale, w * 0.255, h * 0.31)
      : edit
        ? Math.min(116, w * 0.22, h * 0.23)
        : Math.min(96 * scale, w * 0.163, h * (narrow && h < 380 ? 0.123 : 0.156));
    const gap = intro
      ? 0
      : edit
        ? len * (0.31 + 0.43 * dist)
        : narrow
          ? (h - 166) * (h < 380 ? 0.79 + 0.21 * dist : 0.62 + 0.38 * dist)
          : Math.min(w, 3480) * (0.455 + 0.26 * dist);
    const A = project(center - gap / 2, 0),
      B = project(center + gap / 2, 0);
    function fit(word, room) {
      g.font = `italic 410 ${size}px News,serif`;
      const px = g.measureText(word).width - size * 0.05 * word.length;
      return Math.min(size, (size * room) / Math.max(1, px));
    }
    const maxWidth = narrow ? w * 0.74 : intro ? w * 0.68 : Math.min(gap * 0.69, w - gap - 28);
    const a = fit(start.textContent, maxWidth),
      b = fit(end.textContent, maxWidth);
    let radius = intro
      ? Math.min(h * 0.405, w * 0.34, 325 * scale)
      : edit
        ? Math.min(h * 0.245, w * 0.32, gap * 0.44)
        : Math.min(h * 0.216, w * 0.135, 142 * scale);
    if (!intro && narrow && !edit) radius = Math.min(radius, h * 0.125);
    if (intro) radius *= 0.91;
    return {
      x: A[0],
      y: A[1],
      u: B[0],
      v: B[1],
      a,
      b,
      r: radius,
      show: intro ? 0 : 1,
      spread: intro ? 0 : edit ? 0.6 : 1,
      power: intro ? 1 : edit ? 0.91 : narrow ? 0.49 : 0.7,
    };
  }
  function place(el, x, y, scale = 1) {
    const value = `translate3d(${x}px,${y}px,0) translate(-50%,-50%) scale(${scale})`;
    if (el.style.transform !== value) el.style.transform = value;
  }
  function word(el, x, y, size) {
    if (el.style.fontSize !== '256px') el.style.fontSize = '256px';
    place(el, x, y + size * 0.083, size / 256);
  }
  function drawCloud(ctx, pos, t, opacity, fixed = false) {
    const { x, y, u, v, r, spread, power } = pos;
    const size = Math.min(1.45, Math.max(0.62, r / 155));
    for (let j = 0; j < curves.length; j++) {
      const { side, phase, strand, mass, points } = curves[j];
      const pulse = 1 + 0.045 * Math.sin(t * 0.42 + phase),
        turn = Math.cos(strand * 6 + t * 0.23) * 0.12;
      const cx = (side ? u : x) + (fixed ? 0 : drift[0]) * (0.2 + mass),
        cy = (side ? v : y) + (fixed ? 0 : drift[1]) * (0.2 + mass);
      const rx = pulse * r * (1.13 - 0.1 * spread),
        ry = r * (0.93 + Math.sin(t * 0.45 + phase) * 0.027);
      const col = (side ? 3 : 0) + (j % 3);
      ctx.fillStyle = palette[col];
      ctx.globalAlpha = (0.66 + 0.34 * mass) * opacity * power;
      ctx.beginPath();
      for (let n = 0; n < points.length; n++) {
        let [dx, dy, s] = points[n];
        // Each colour occupies a crescent until the visitor adds the second word.
        if ((side ? dx : -dx) < -0.16 - spread * 2 - 0.3 * dy) continue;
        let px = cx + rx * (dx + turn * dy),
          py = cy + ry * (dy - turn * dx);
        if (!fixed && !rest) {
          const ax = px - pointer[0],
            ay = py - pointer[1],
            near = 1 - (ax * ax + ay * ay) / 4900;
          if (near > 0) {
            px += ax * near * near * 0.7;
            py += ay * near * near * 0.7;
          }
        }
        const radius = s * size * 0.5;
        if (spread > 0.85 && r < 100 && Math.abs(py - cy) < r * 0.44) continue;
        ctx.moveTo(px + radius, py);
        ctx.arc(px, py, radius, 0, TAU);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function orbit(x, y, r, side, p) {
    const tilt = (side ? -0.25 : 0.26) + 0.05 * Math.sin(now * 0.17),
      sx = r * 1.85,
      sy = r * 0.74;
    g.strokeStyle = side ? blue : copper;
    g.lineWidth = 0.7;
    g.globalAlpha = 0.32 * p;
    g.beginPath();
    g.ellipse(x, y, sx, sy, tilt, 0, TAU);
    g.stroke();
    for (let i = 0; i < 4; i++) {
      const a = now * 0.066 * (side ? -1 : 1) + i * 1.78 + side * 0.79;
      const dx = sx * Math.cos(a),
        dy = sy * Math.sin(a);
      const px = x + dx * Math.cos(tilt) - dy * Math.sin(tilt),
        py = y + dx * Math.sin(tilt) + dy * Math.cos(tilt);
      g.globalAlpha = 0.9 * p;
      g.fillStyle = side ? blue : copper;
      dot(px, py, i === 2 ? 3.5 : 2);
      if (i === 2) {
        g.globalAlpha = 0.56 * p;
        circle(px, py, 7);
      }
    }
    g.globalAlpha = 1;
  }
  function circle(x, y, r) {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.stroke();
  }
  function dot(x, y, r) {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  function star(x, y, s) {
    g.fillStyle = copper;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8,
        r = i % 2 ? s * 0.24 : s;
      g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
    }
    g.fill();
  }
  function drawScene(p, progress) {
    const { x, y, u, v, r, a, b, show, spread } = p;
    g.clearRect(0, 0, w, h);
    for (const [tx, ty, s, phase] of motes) {
      g.globalAlpha = (0.1 + s * 0.36) * (0.84 + 0.16 * Math.sin(phase + now));
      g.fillStyle = palette[Math.floor((phase * 6) / TAU)];
      const px = w * tx + Math.cos(phase + now * 0.23) * 8,
        py = h * ty + Math.sin(phase + now * 0.22) * 9;
      dot(px, py, 0.52 + s * s * 0.55);
    }
    g.globalAlpha = 1;
    if (!gpu?.(p, now, w, h, dpr, palette, drift, rest ? [-500, -500] : pointer)) drawCloud(g, p, now, 1);
    orbit(x, y, r, 0, 1 - 0.58 * spread);
    orbit(u, v, r, 1, 1 - 0.58 * spread);
    if (show < 1) {
      g.globalAlpha = 1 - show;
      star(x + a * 1.1, y - a * 0.27, a * 0.075);
      g.globalAlpha = 1;
    }
    word(start, x, y, a);
    word(end, u, v, b);
    end.style.opacity = show;
    if (!show) return;
    const vertical = narrow,
      along = vertical ? y : x,
      far = vertical ? v : u;
    const length = far - along;
    const m1 = vertical ? a * 0.55 : (start.offsetWidth * a) / 512 + 9;
    const m2 = vertical ? b * 0.56 : (end.offsetWidth * b) / 512 + 9;
    const point = (t, off) => (vertical ? [lerp(x, u, t) + off, lerp(y, v, t)] : [lerp(x, u, t), lerp(y, v, t) + off]);
    const L = point(m1 / Math.max(1, length), 0),
      R = point(1 - m2 / Math.max(1, length), 0);
    if (length > m1 + m2 + 2) {
      g.strokeStyle = g.fillStyle = copper;
      g.lineWidth = 1.55;
      g.globalAlpha = show;
      const jump = film.jump,
        X = lerp(L[0], R[0], jump),
        Y = lerp(L[1], R[1], jump);
      g.beginPath();
      g.moveTo(...L);
      g.lineTo(X, Y);
      g.stroke();
      dot(...L, 3);
      dot(X, Y, 3);
      if (film.active) {
        if (jump < 1) film.head(g, X, Y, copper, 6);
        film.burst(g, ...R, film.time - 1.07, r * 0.94, copper);
      }
      const f = rest ? 0.5 : (now * 0.24) % 1;
      if (!film.active) star(lerp(L[0], R[0], f), lerp(L[1], R[1], f), 5);
      g.globalAlpha = 1;
    }
    if (spec.mode !== 'paths') return;
    if (!film.active) {
      const grip = $('#grip');
      place(grip, vertical ? Math.min(w - 23, u + (end.offsetWidth * b) / 512 + 24) : u, vertical ? v : v + b * 0.57 + 20);
    }
    $('#annotation').style.opacity = film.active ? clamp((film.time - 0.78) * 4) : 1;
    const distance = vertical ? Math.min(w * 0.251, 128) : Math.min(h * 0.275, Math.max(190, w * 0.138), h / 2 - 82);
    film.pathsOfLight(g, point, distance, vertical, blue, green, orchid, night ? '#8fcaff' : '#316698');
    film.arrival(g, p, motes, blue, green, palette[1]);
    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? -1 : 1;
      const path = spec.paths[i],
        els = labels[i],
        steps = path.length - 1;
      if (steps < 1) continue;
      const col = steps === 2 ? blue : steps === 3 ? green : orchid;
      const lift = distance * sign;
      const t = film.advance(steps);
      const curve = (f) => point(0.075 + 0.85 * f, lift * ((vertical ? 0.41 : 0.32) + (vertical ? 0.59 : 0.68) * Math.sin(Math.PI * f)));
      const [bx, by] = vertical ? [w * (i ? 0.75 : 0.25), h - 23] : [w / 2, h / 2 + sign * Math.min(h / 2 - 27, distance * 1.42 + 47)];
      if (vertical) els.badge.style.transform = 'none';
      else place(els.badge, bx, by);
      els.badge.style.opacity = clamp(t * 6);
      g.strokeStyle = g.fillStyle = col;
      g.lineWidth = 1.8;
      g.globalAlpha = t;
      if (steps > 0) {
        // The band of ink traces the same measured route as the central line.
        for (let m = 0; m < motes.length; m++) {
          const [f, z, s, phase] = motes[m];
          if (f > t) continue;
          const [cx, cy] = curve(f),
            wave = (z - 0.5) * (0.1 + 0.9 * s * s) * distance * 0.34 + Math.sin(now * 0.85 + f * 18 + phase) * 3;
          g.globalAlpha = (0.11 + 0.46 * s) * t;
          dot(cx + (vertical ? wave : 0), cy + (vertical ? 0 : wave), s * 0.74 + 0.48);
        }
        g.globalAlpha = t;
        g.beginPath();
        for (let j = 0; j <= 96 * t; j++) g.lineTo(...curve(j / 96));
        g.stroke();
        dot(...curve(0), 3);
        if (t === 1) {
          dot(...curve(1), 3);
          // Direction has meaning. Draw one small arrow between each pair of neighbours.
          for (let j = 0; j < steps; j++) {
            const f = (j + 0.5) / steps,
              [px, py] = curve(f),
              [xx, yy] = curve(f + 0.01);
            g.save();
            g.translate(px, py);
            g.rotate(Math.atan2(yy - py, xx - px));
            g.beginPath();
            g.moveTo(-4, -4);
            g.lineTo(1, 0);
            g.lineTo(-4, 4);
            g.stroke();
            g.restore();
          }
          const phase = rest ? 0.78 : (now * 0.14 + 0.3 * i) % 1;
          g.globalAlpha = 0.19;
          dot(...curve(phase), 8);
          g.globalAlpha = 0.95;
          dot(...curve(phase), 3);
        }
      }
      film.route(g, curve, steps, col, distance);
      for (let j = 0; j < els.nodes.length; j++) {
        const el = els.nodes[j],
          f = steps <= 1 ? 0.5 : (j + 1) / steps;
        const [nx, ny] = curve(f),
          opacity = clamp((t - f + 0.13) * 6);
        if (steps > 1) {
          g.globalAlpha = opacity;
          g.fillStyle = paper;
          dot(nx, ny, 8);
          circle(nx, ny, 8);
          g.fillStyle = col;
          dot(nx, ny, 4);
        }
        const ly = vertical ? ny + (steps <= 1 ? 0 : (j ? 1 : -1) * Math.min(24, length * 0.11)) : ny + sign * (steps <= 1 ? 0 : 24);
        place(el, nx, ly, 0.92 + opacity * 0.08);
        el.style.opacity = opacity;
        if (t === 1 && el.matches(':hover,:focus-visible') && steps > 1) {
          g.globalAlpha = 0.24;
          dot(nx, ny, 14);
        }
      }
      g.globalAlpha = 1;
    }
  }
  function render(ts) {
    if (spec.mode === 'paths') film.tick(ts);
    const delta = Math.max(0, Math.min(55, ts - last));
    last = ts;
    if (!rest) now += delta / 1000;
    if (!rest) for (let i = 0; i < 2; i++) drift[i] += (aim[i] - drift[i]) * (1 - Math.exp(-delta / 115));
    age += delta;
    const linear = instant ? 1 : clamp(age / 620),
      smooth = linear * linear * (3 - 2 * linear);
    current = {};
    for (const k in to) current[k] = lerp(from[k], to[k], smooth);
    const reveal = instant ? 1 : clamp((age - 230) / 1060);
    if (spec.mode === 'paths') {
      film.updateTrails(delta, now, rest || mq.matches);
      if (film.active && !mq.matches) {
        for (const when of [1.07, 3.1, 5.89, 8.98]) {
          const t = (film.time - when) / 0.91;
          if (t >= 0 && t < 1) current.r *= 1 + 0.14 * Math.sin(t * Math.PI) * (1 - t);
        }
      }
    }
    drawScene(current, reveal);
  }
  function schedule() {
    cancelAnimationFrame(frame);
    if (!document.hidden && (!rest || (!instant && age < 1300))) frame = requestAnimationFrame(loop);
  }
  function loop(ts) {
    if ((devicePixelRatio || 1) !== lastRatio) measure();
    render(ts);
    schedule();
  }
  let lastRatio = 0;
  function measure() {
    lastRatio = devicePixelRatio || 1;
    w = root.clientWidth;
    h = root.clientHeight;
    dpr = Math.min(Math.max(1, devicePixelRatio || 1), Math.sqrt(12582912 / (w * h)));
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  function set(next, fast = false) {
    spec = next;
    theme(spec.night);
    rest = spec.paused;
    measure();
    to = geometry();
    from = current || to;
    instant = fast || rest || !current;
    age = 0;
    labels = [0, 1].map((i) => ({ badge: net.querySelector('.badge.route' + i), nodes: [...net.querySelectorAll('.waypoint.route' + i)] }));
    render(performance.now());
    schedule();
  }
  function adjust(v) {
    spec.dist = v;
    to = geometry();
    from = to;
    instant = true;
    render(performance.now());
  }
  root.addEventListener('pointermove', (e) => {
    const box = c.getBoundingClientRect();
    pointer = [e.clientX - box.left, e.clientY - box.top];
    if (!rest) aim = [(pointer[0] / w - 0.5) * 8, (pointer[1] / h - 0.5) * 8];
  });
  root.addEventListener('pointerleave', () => {
    pointer = [-500, -500];
    aim = [0, 0];
  });
  new ResizeObserver(() => {
    if (spec && (w !== root.clientWidth || h !== root.clientHeight)) set(spec, true);
  }).observe(root);
  document.addEventListener('visibilitychange', schedule);
  document.fonts.ready.then(() => {
    if (spec) set(spec, true);
  });
  return {
    set,
    adjust,
    drawCloud,
    get travel() {
      return narrow ? Math.max(70, (h - 166) * 0.19) : Math.min(w, 3480) * 0.13;
    },
    get vertical() {
      return narrow;
    },
  };
})();
