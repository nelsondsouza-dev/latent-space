'use strict';
// Each entry follows one model in atlas order. The two named routes are examples.
const film = (() => {
  let active = false,
    time = 10,
    last = null,
    beat = -1,
    stages = [],
    soundtrack = [],
    index = 0;
  const begins = [0, 1.78, 4.05, 6.86];
  const span = [0, 1.32, 1.84, 2.12];
  const clamp = (t) => Math.max(0, Math.min(1, t));
  const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));
  const advance = (n) => (!active ? 1 : n < 1 ? 0 : smooth((time - begins[n]) / span[n]));
  function lines() {
    const [, a, b, c] = counts;
    const more = (v, j) => `${v}${j ? ' more' : ''} ${v === 1 ? 'model gets' : 'models get'} there`;
    const example = (n) => {
      const path = paths.find((p) => p.length === n + 1);
      if (!path) return `Each move follows one of the ten closest words.`;
      return path.join('  →  ');
    };
    return [
      [
        reverse ? 'Let’s try the other direction.' : distanceLab ? `From ${src()} to ${dst()}.` : `You linked ${src()} to ${dst()}.`,
        reverse
          ? `Can AI get from ${src()} to ${dst()}?`
          : distanceLab
            ? 'Can any model connect them directly?'
            : `One jump for you. Can 28 AI models do it too?`,
      ],
      [
        a ? `${a} of 28 ${a === 1 ? 'links' : 'link'} the words directly.` : `0 of 28 link the words directly.`,
        a
          ? `“${dst()}” appears in ${a === 1 ? 'one model’s' : a + ' models’'} top ten for “${src()}”.`
          : `No model lists “${dst()}” in its top ten for “${src()}”.`,
      ],
      [
        b ? `${more(b, a)} in two steps.` : a === 28 ? 'All 28 already made it.' : 'No new paths in two steps.',
        b ? example(2) : a === 28 ? `Each list already includes ${dst()}.` : `What if we allow one more word along the way?`,
      ],
      [
        c ? `${more(c, a + b)} in three steps.` : a + b === 28 ? 'Every model found a path.' : 'No new paths in three steps.',
        c ? example(3) : `This search stops at three steps.`,
      ],
    ];
  }
  function start() {
    active = true;
    time = 0;
    last = null;
    beat = -1;
    index = 0;
    stages = lines();
    soundtrack = [
      [0.02, 0],
      [0.68, 7],
      [1.06, 14],
      [1.82, 2],
      [3.12, counts[1] ? 12 : -5],
    ];
    if (counts[2]) soundtrack.push([4.08, 4], [4.97, 11], [5.91, 16]);
    if (counts[3]) soundtrack.push([6.88, 7], [7.69, 14], [8.14, 19], [8.98, 23]);
    soundtrack.push([9.14, 0], [9.21, 7], [9.3, 16]);
  }
  function stop() {
    active = false;
    time = 10;
    last = null;
    hush();
  }
  function freeze() {
    last = null;
    if (active) hush();
  }
  function tick(ts) {
    if (!active) return;
    const waiting = paused || document.hidden || sheet.open;
    if (last !== null && !waiting) time += Math.max(0, ts - last) / 1000;
    last = waiting ? null : ts;
    if (time >= 10) {
      active = false;
      time = 10;
      finish();
      return;
    }
    while (index < soundtrack.length && time >= soundtrack[index][0]) {
      const [when, tone] = soundtrack[index++];
      if (time - when < 0.32 && !waiting) chime(tone);
    }
    const next = time < begins[1] ? 0 : time < begins[2] ? 1 : time < begins[3] ? 2 : 3;
    if (next !== beat) {
      beat = next;
      const [title, hint] = stages[beat];
      $('h1').textContent = title;
      $('.hint').textContent = hint;
      $('#spoken').textContent = title + ' ' + hint;
      if (!waiting && !mq.matches)
        for (const el of [$('h1'), $('.hint')])
          el.animate(
            [
              { opacity: 0.15, transform: 'translateY(5px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 270, easing: 'cubic-bezier(.22,1,.36,1)' },
          );
      paintDots(beat);
    }
    $('#elapsed').style.transform = `scaleX(${time / 10})`;
  }
  // A burst of individual sparks. Use screen-space circles so points stay crisp at any density.
  function burst(g, x, y, age, size, col) {
    if (age < 0 || age > 1) return;
    g.save();
    g.fillStyle = g.strokeStyle = col;
    const reach = size * (1 - (1 - age) ** 3);
    g.globalAlpha = (1 - age) ** 2 * 0.62;
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(x, y, reach * 0.73, 0, Math.PI * 2);
    g.stroke();
    for (let j = 0; j < 72; j++) {
      const a = j * 2.39996,
        r = reach * (0.23 + (0.85 * ((j * 47) % 73)) / 73);
      g.globalAlpha = (1 - age) ** 1.5 * (0.4 + (0.6 * (j % 4)) / 3);
      g.beginPath();
      g.arc(x + r * Math.cos(a), y + r * Math.sin(a), 0.66 + (j % 5) * 0.35, 0, Math.PI * 2);
      g.fill();
    }
    g.translate(x, y);
    g.rotate(age * 0.5);
    g.globalAlpha = 1 - age;
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const l = (1 - age) * (i % 2 ? 2 : i % 4 ? 7 : 22);
      g.lineTo(l * Math.cos((i * Math.PI) / 8), l * Math.sin((i * Math.PI) / 8));
    }
    g.fill();
    g.restore();
  }
  function head(g, x, y, col, size = 4) {
    g.save();
    g.fillStyle = col;
    for (const [r, a] of [
      [3, 0.09],
      [1.8, 0.23],
      [1, 1],
      [0.48, 1],
    ]) {
      if (r < 1) g.fillStyle = '#fffbe8';
      g.globalAlpha = a;
      g.beginPath();
      g.arc(x, y, r * size, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }
  function pathsOfLight(g, point, distance, vertical, blue, green, direct, neutral) {
    // Start with an expanding fan. A failed search recedes, leaving a gap.
    // Continuously interpolate each model's trail when its allowed rank changes.
    const ramp = active ? smooth((time - 1.68) / 0.35) : 1;
    if (!ramp) return;
    g.save();
    for (let i = 0; i < 28; i++) {
      const n = depths[i],
        sign = i % 2 ? 1 : -1;
      const a = (i >> 1) / 13,
        shift = ((i * 11) % 28) / 28;
      const search = active ? time - 1.74 - shift * 0.44 : 12;
      const run = active ? time - begins[n] - shift * 0.28 : 12;
      const probing = search < 1.95 && n !== 1;
      const allowed = n && run > 0;
      if (!probing && !allowed && (active || trail[i] <= 0)) continue;
      const t = probing ? smooth(search / 1.1) * (0.39 + 0.38 * (((i * 19) % 29) / 29)) : allowed ? smooth(run / span[n]) : trail[i];
      const fade = probing ? 1 - smooth((search - 1.05) / 0.85) : allowed ? 1 : trail[i];
      if (t <= 0 || fade <= 0) continue;
      const ink = probing ? neutral : (n || previous[i]) === 1 ? direct : (n || previous[i]) === 2 ? blue : green;
      const amplitude = distance * sign * (0.38 + a * (vertical ? 1.35 : 1.19));
      const path = (f) =>
        point(0.048 + 0.904 * f, amplitude * (0.19 + 0.81 * Math.sin(f * Math.PI)) + 0.035 * distance * Math.sin(f * 12 + i));
      const moving = t < 1;
      const start = probing ? t * smooth((search - 1) / 0.93) : 0;
      if (start >= t) continue;
      g.strokeStyle = g.fillStyle = ink;
      g.lineWidth = moving ? 1 : 0.85;
      g.globalAlpha = ramp * fade * (moving ? 0.48 : 0.19);
      g.beginPath();
      for (let j = 0; j <= 52; j++) g.lineTo(...path(start + ((t - start) * j) / 52));
      g.stroke();
      if (moving) {
        for (let j = 1; j < 46; j++) {
          const f = t - 0.004 * j;
          if (f < start) break;
          const [x, y] = path(f),
            angle = i + 2.4 * j,
            r = j * 0.19;
          g.globalAlpha = fade * ramp * (1 - j / 46);
          g.beginPath();
          g.arc(x + r * Math.cos(angle), y + r * Math.sin(angle), 0.7 + (j % 4) * 0.27, 0, Math.PI * 2);
          g.fill();
        }
        if (fade > 0.28 && active) head(g, ...path(t), ink, 2.85);
      } else if (allowed) {
        const f = (shift + skyTime * 0.11) % 1;
        g.globalAlpha = 0.83;
        g.beginPath();
        g.arc(...path(f), 1.95, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
  }
  const trail = Array(28).fill(0),
    previous = Array(28).fill(0);
  let skyTime = 0;
  function updateTrails(dt, t, instant) {
    skyTime = t;
    for (let i = 0; i < 28; i++) {
      if (depths[i]) {
        previous[i] = depths[i];
        trail[i] = 1;
      } else trail[i] = active || instant ? 0 : Math.max(0, trail[i] - dt / 370);
    }
  }
  function route(g, curve, n, col, distance) {
    if (!active || n < 1) return;
    const t = advance(n);
    if (t > 0 && t < 1) {
      // Draw particles in a turning wake behind the measured path.
      g.save();
      g.fillStyle = col;
      for (let j = 0; j < 520; j++) {
        const u = ((j * 173) % 521) / 521,
          f = t - u * 0.34;
        if (f <= 0) continue;
        const [x, y] = curve(f),
          a = u * 11 + (j % 3) * 2.094 + time * 3;
        const R = Math.min(46, distance * 0.39) * u * (0.25 + ((j * 71) % 107) / 107);
        g.globalAlpha = (1 - u) * 0.92;
        g.beginPath();
        g.arc(x + Math.cos(a) * R, y + Math.sin(a) * R, 0.6 + (j % 9) * 0.14, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
    if (t > 0 && t < 1) head(g, ...curve(t), col, 5);
    for (let j = 1; j <= n; j++) {
      const at = 0.5 - Math.sin(Math.asin(1 - (2 * j) / n) / 3);
      const age = (time - begins[n] - span[n] * at) / 0.95;
      burst(g, ...curve(j / n), age, Math.min(98, distance * 0.74), col);
    }
  }
  function arrival(g, p, motes, blue, green, gold) {
    if (!active) return;
    // Each successful wave expands around the second word, then rejoins its orbit.
    for (const n of [1, 2, 3]) {
      const phase = (time - begins[n] - span[n] + 0.07) / 1.15;
      if (!counts[n] || phase < 0 || phase >= 1) continue;
      const fade = Math.sin(Math.PI * phase) ** 0.8;
      g.save();
      const ink = n === 1 ? gold : n === 2 ? blue : green;
      g.strokeStyle = ink;
      for (const [f, z, s, a] of motes) {
        const angle = f * 6.283185 + phase * 0.35;
        const r = p.r * (0.56 + smooth(phase * 1.85) * (0.68 + z * 0.63) + Math.sin(5 * angle + phase * 7) * 0.09);
        const x = p.u + r * Math.cos(angle),
          y = p.v + r * Math.sin(angle) * 0.91;
        g.fillStyle = s > 0.9 ? gold : ink;
        g.globalAlpha = fade * (0.43 + s * 0.57);
        const tail = p.r * 0.16 * (1 - phase) * s * s;
        if (tail > 3) {
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x - tail * Math.cos(angle), y - tail * Math.sin(angle));
          g.stroke();
        }
        g.beginPath();
        g.arc(x, y, 0.62 + 1.64 * s * s, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
  }
  return {
    start,
    stop,
    tick,
    freeze,
    advance,
    arrival,
    burst,
    head,
    pathsOfLight,
    route,
    updateTrails,
    get active() {
      return active;
    },
    get time() {
      return time;
    },
    get jump() {
      return active ? smooth((time - 0.32) / 0.76) : 1;
    },
  };
})();
