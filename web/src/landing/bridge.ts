// The one-way bridge: each dot is a fact, leaping from bank A to bank B across a lake at dusk.
import { $, all, calm, clamp, pixelRatio, random } from './core';

const INK = '#0b1026';
// the dots take their colours from the sunset behind them
const DUSK = ['#fff4dc', '#ffdc9a', '#ffbe66', '#f79a72', '#dd86a6', '#fbe6cf'];
type Run = 'f' | 'b' | 'e';
const RUNS: Record<Run, [string, string]> = {
  f: ['of 256 made it', 'Every fact arrives. Ask “where does A lead?” and the model is perfect.'],
  b: ['of 256 made it back', 'Ask “what leads to B?” and not one comes back. Knowing a fact one way isn’t knowing it the other way.'],
  e: [
    'of 768 pairs made it back',
    'Maybe the names just needed equal practice as questions and as answers? It took 72 training runs to find out. All six versions still scored zero.',
  ],
};

interface Fact {
  delay: number;
  /** Where it starts on its bank, where it lands, and where it falls, as fractions. */
  start: number;
  end: number;
  miss: number;
  /** Its height in the pile it leaves and the pile it joins. */
  from: number;
  to: number;
  colour: string;
}

function facts(n: number, launched: boolean): Fact[] {
  return Array.from({ length: n }, (_, i) => ({
    delay: launched ? (i / n) * 2600 + Math.random() * 160 : 1e12,
    start: random(0.05, 0.95),
    end: random(0.05, 0.95),
    miss: random(0.1, 0.82),
    from: Math.random() ** 1.5,
    to: Math.random() ** 1.5,
    colour: DUSK[i % 6],
  }));
}

export function setupBridge(): void {
  const canvas = $<HTMLCanvasElement>('#rc');
  const x = canvas.getContext('2d');
  if (!x) return;
  let dots: Fact[] = facts(256, false);
  let mode: Run | null = null;
  let began = 0;
  let raf = 0;
  let visible = false;
  let seen = false;

  // two headlands, lit from the middle, with their reflections in the water
  function headlands(context: CanvasRenderingContext2D, w: number, h: number, gy: number, iw: number): void {
    const deep = h - gy;
    const shape = (colour: string, ...points: number[]) => {
      context.fillStyle = colour;
      context.beginPath();
      for (let i = 0; i < points.length; i += 2) context.lineTo(points[i], points[i + 1]);
      context.fill();
    };
    for (const side of [1, -1]) {
      context.save();
      if (side < 0) {
        context.translate(w, 0);
        context.scale(-1, 1);
      }
      shape(INK, 0, gy, iw * 0.985, gy, iw, gy + deep * 0.07, iw * 0.955, gy + deep * 0.3, iw * 0.985, gy + deep * 0.52, iw * 0.94, h, 0, h);
      shape('#8d5470', iw * 0.86, gy, iw * 0.985, gy, iw, gy + deep * 0.07, iw * 0.955, gy + deep * 0.3, iw * 0.905, gy + deep * 0.2);
      // biome-ignore format: pairs of coordinates
      shape('#3a2a50', iw * 0.905, gy + deep * 0.2, iw * 0.955, gy + deep * 0.3, iw * 0.985, gy + deep * 0.52, iw * 0.94, h, iw * 0.87, h, iw * 0.9, gy + deep * 0.55);
      shape('#4b3560', 0, gy, iw * 0.86, gy, iw * 0.905, gy + deep * 0.2, iw * 0.5, gy + deep * 0.075, 0, gy + deep * 0.11);
      context.restore();
    }
  }

  function paint(now: number): void {
    raf = 0;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const ratio = pixelRatio();
    if (!w || !x) return;
    if (canvas.width !== ((w * ratio) | 0) || canvas.height !== ((h * ratio) | 0)) {
      canvas.width = w * ratio;
      canvas.height = h * ratio;
    }
    x.setTransform(ratio, 0, 0, ratio, 0, 0);
    x.clearRect(0, 0, w, h);
    const small = w < 560;
    const gy = h - (small ? 74 : 112);
    const iw = w * (small ? 0.27 : 0.24);
    const pile = small ? 34 : 62;
    const radius = small ? 3.7 : 5.2;
    const arc = h * (small ? 0.34 : 0.5);
    const sea = h - (small ? 30 : 46);
    headlands(x, w, h, gy, iw);
    x.fillStyle = '#fff';
    x.font = `500 ${small ? 36 : 58}px "Noto Serif Display"`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('A', iw / 2, (gy + h) / 2 + 2);
    x.fillText('B', w - iw / 2, (gy + h) / 2 + 2);
    let moving = false;
    let arrived = 0;
    const back = mode !== 'f';
    for (const p of dots) {
      const u = calm.matches && mode ? 1 : (now - began - p.delay) / 1500;
      if (u < 1) moving = true;
      x.fillStyle = p.colour;
      const s = back && mode ? w - iw + p.start * iw : p.start * iw;
      const rest = gy - radius - p.from * pile;
      if (u < 0) {
        x.beginPath();
        x.arc(s, rest, radius, 0, 7);
        x.fill();
        continue;
      }
      const e = back ? iw + (w - 2 * iw) * p.miss : w - iw + p.end * iw;
      // the path: forwards a fact lands on the other bank, backwards it falls into the lake
      const height = (v: number) =>
        back
          ? rest * (1 - v) + (gy + 20) * v - Math.sin(Math.min(v * 1.35, 1) * Math.PI) * arc * 0.62 * (1 - v * 0.3) + v * v * v * (h - gy)
          : rest * (1 - v) + (gy - radius - p.to * pile) * v - Math.sin(v * Math.PI) * (arc * 0.75 + p.from * arc * 0.3);
      const v = Math.min(u, 1);
      const px = s + (e - s) * v;
      const py = height(v);
      if (!back && u >= 1) arrived++;
      if (back && py > sea + 4) {
        if (u < 1.2 && !calm.matches) {
          x.strokeStyle = '#ffd9a0';
          x.lineWidth = 1.6;
          x.globalAlpha = clamp((1.2 - u) * 4, 0, 1);
          x.beginPath();
          x.ellipse(px, sea + 4, Math.max(0, u - 0.8) * 70, Math.max(0, u - 0.8) * 14, 0, 0, 7);
          x.stroke();
          x.globalAlpha = 1;
        }
        continue;
      }
      if (u < 1 && !calm.matches) {
        x.globalAlpha = 0.16;
        for (let k = 1; k < 4; k++) {
          const q = Math.max(0, v - k * 0.018);
          x.beginPath();
          x.arc(s + (e - s) * q, height(q), radius * (1 - k * 0.16), 0, 7);
          x.fill();
        }
        x.globalAlpha = 1;
      }
      x.beginPath();
      x.arc(px, py, radius, 0, 7);
      x.fill();
    }
    if (mode) {
      $('#rn').textContent = String(back ? 0 : arrived);
      if (!moving && !back) $('#rn').textContent = '256';
    }
    if (visible && !calm.matches) kick();
  }

  function kick(): void {
    if (!raf) raf = requestAnimationFrame(paint);
  }

  const go = (run: Run) => {
    mode = run;
    seen = true;
    dots = facts(run === 'e' ? 768 : 256, true);
    began = performance.now();
    $('#rl').textContent = RUNS[run][0];
    $('#ro').textContent = RUNS[run][1];
    for (const button of all('.trio button')) button.setAttribute('aria-pressed', String(button.dataset.run === run));
    if (calm.matches) paint(0);
    else kick();
  };
  for (const button of all('.trio button')) button.onclick = () => go(button.dataset.run as Run);
  new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      visible = entry.isIntersecting;
      if (visible) kick();
      if (entry.intersectionRatio > 0.75 && !seen && !calm.matches) go('f');
    },
    { threshold: [0, 0.8] },
  ).observe(canvas);
  new ResizeObserver(() => paint(performance.now())).observe(canvas);
  void document.fonts?.load('500 58px "Noto Serif Display"').then(() => paint(performance.now()));
}
