// A cover for each research note, drawn from what the experiment found.
import { clamp, el, pixelRatio } from './core';

/** The background colour of each cover. */
export const FIELD = ['#a3260f', '#2b1740', '#0b4a4d', '#17255f', '#0b1018'];

/** Paints one cover. `R` gives the same random numbers every time. */
type Cover = (x: CanvasRenderingContext2D, w: number, h: number, R: () => number) => void;

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// In the painters below: x is the context, w and h the size, R the random numbers.
const COVERS: Cover[] = [
  // two models, two circles of answers: the 530 mistakes they share sit where the circles meet
  (x, w, h, R) => {
    const r = Math.min(h * 0.37, w * 0.27),
      d = r * 0.56,
      cx = w / 2,
      cy = h / 2,
      s = r * 0.0125,
      dot = (a: number, b: number, q: number, c: string) => {
        x.fillStyle = c;
        x.beginPath();
        x.arc(a, b, q, 0, 7);
        x.fill();
      };
    for (const m of [-1, 1])
      for (let i = 0; i < 1500; i++) {
        const a = R() * 6.283,
          q = Math.sqrt(R()) * r,
          X = cx + m * d + Math.cos(a) * q,
          Y = cy + Math.sin(a) * q;
        if (Math.hypot(X - cx + m * d, Y - cy) > r) dot(X, Y, s * 0.85, m < 0 ? '#f3a48c' : '#f0c9a0');
      }
    let n = 0;
    while (n < 530) {
      const X = cx + (R() - 0.5) * r * 2,
        Y = cy + (R() - 0.5) * r * 2;
      if (Math.hypot(X - cx + d, Y - cy) < r * 0.985 && Math.hypot(X - cx - d, Y - cy) < r * 0.985) {
        dot(X, Y, s * 1.75, '#fff');
        n++;
      }
    }
  },
  // the title on the sleeve is blank, and the record plays the same song anyway
  (x, w, h) => {
    const s = Math.min(h * 0.7, w * 0.5),
      r = s * 0.47,
      gx = (w - (s + r * 1.12)) / 2,
      sx = gx,
      sy = (h - s) / 2,
      cx = sx + s + r * 0.12,
      cy = h / 2;
    x.save();
    x.shadowColor = '#0008';
    x.shadowBlur = s * 0.09;
    x.shadowOffsetY = s * 0.03;
    x.fillStyle = '#0a0612';
    x.beginPath();
    x.arc(cx, cy, r, 0, 7);
    x.fill();
    x.restore();
    for (let i = 0; i < 64; i++) {
      const q = r * (0.4 + (0.575 * i) / 64);
      x.strokeStyle = `rgba(236,220,255,${i % 16 === 0 ? 0.02 : 0.08 + 0.05 * Math.sin(i * 1.7)})`;
      x.lineWidth = Math.max(0.6, r * 0.0036);
      x.beginPath();
      x.arc(cx, cy, q, 0, 7);
      x.stroke();
    }
    const c = x.createConicGradient(-0.62, cx, cy);
    for (const [p, a] of [
      [0, 0],
      [0.045, 0.34],
      [0.09, 0],
      [0.5, 0],
      [0.545, 0.22],
      [0.59, 0],
      [1, 0],
    ])
      c.addColorStop(p, `rgba(214,180,255,${a})`);
    x.fillStyle = c;
    x.beginPath();
    x.arc(cx, cy, r * 0.98, 0, 7);
    x.fill();
    x.fillStyle = '#f0b64a';
    x.beginPath();
    x.arc(cx, cy, r * 0.36, 0, 7);
    x.fill();
    x.fillStyle = '#2b1740';
    x.beginPath();
    x.arc(cx, cy, r * 0.035, 0, 7);
    x.fill();
    x.save();
    x.shadowColor = '#0009';
    x.shadowBlur = s * 0.1;
    x.shadowOffsetX = s * 0.02;
    x.shadowOffsetY = s * 0.035;
    x.fillStyle = '#e9dfc8';
    x.fillRect(sx, sy, s, s);
    x.restore();
    x.fillStyle = '#c9472b';
    x.fillRect(sx + s * 0.09, sy + s * 0.09, s * 0.82, s * 0.52);
    x.fillStyle = '#f0b64a';
    x.beginPath();
    x.arc(sx + s * 0.5, sy + s * 0.35, s * 0.155, 0, 7);
    x.fill();
    x.strokeStyle = '#2b174088';
    x.lineWidth = s * 0.008;
    x.setLineDash([s * 0.026, s * 0.02]);
    x.strokeRect(sx + s * 0.09, sy + s * 0.7, s * 0.82, s * 0.13);
    x.setLineDash([]);
  },
  // one page, one line that answers the question, one line that gets in the way
  (x, w, h, R) => {
    const s = Math.min((h * 0.84) / 560, (w * 0.66) / 420);
    x.save();
    x.translate(w * 0.5, h * 0.5);
    x.rotate(-0.07);
    x.scale(s, s);
    x.save();
    x.shadowColor = '#0007';
    x.shadowBlur = 46 * s;
    x.shadowOffsetY = 16 * s;
    x.fillStyle = '#f4f1e6';
    x.fillRect(-210, -280, 420, 560);
    x.restore();
    for (let l = 0; l < 16; l++) {
      let X = -166;
      const Y = -228 + l * 29,
        hot = l === 5;
      if (l === 10) {
        x.fillStyle = '#0a1518';
        x.fillRect(-176, Y - 8, 352, 27);
        continue;
      }
      if (hot) {
        x.fillStyle = '#ffc861';
        x.fillRect(-176, Y - 8, 352, 27);
      }
      const end = [4, 8, 15].includes(l) ? 20 : 166;
      while (X < end - 14) {
        const n = Math.min(24 + R() * 56, end - X);
        x.fillStyle = hot ? '#14161c' : '#a5b4af';
        x.fillRect(X, Y, n, 11);
        X += n + 8;
      }
    }
    x.restore();
  },
  // 256 facts, all travelling one way
  (x, w, h, R) => {
    const L = w * 0.13,
      Q = w * 0.87,
      b = h * 0.84;
    for (let i = 0; i < 256; i++) {
      const u = i / 255,
        a = L + (R() - 0.5) * w * 0.07,
        e = Q + (R() - 0.5) * w * 0.07,
        t = h * (0.05 + u * 0.72);
      x.strokeStyle = i % 16 === 0 ? '#ffc861' : `rgba(176,196,255,${0.13 + R() * 0.2})`;
      x.lineWidth = i % 16 === 0 ? Math.max(1.2, h * 0.0034) : Math.max(0.6, h * 0.0015);
      x.beginPath();
      x.moveTo(a, b);
      x.bezierCurveTo(a + w * 0.14, b - t * 1.32, e - w * 0.14, b - t * 1.32, e, b);
      x.stroke();
      x.fillStyle = i % 16 === 0 ? '#ffc861' : '#dfe6ff';
      x.beginPath();
      x.arc(e, b, h * 0.0062, 0, 7);
      x.fill();
      x.fillStyle = '#8ea3e6';
      x.beginPath();
      x.arc(a, b, h * 0.0042, 0, 7);
      x.fill();
    }
  },
  // twin worlds: the way out is drawn, the way back never arrives
  (x, w, h, R) => {
    const r = Math.min(h * 0.245, w * 0.18),
      y = h * 0.5,
      P: [number, string][] = [
        [w * 0.27, '255,200,97'],
        [w * 0.73, '150,184,255'],
      ];
    for (const [cx, c] of P)
      for (let i = 0; i < 6400; i++) {
        const a = R() * 6.283,
          q = Math.sqrt(R()),
          X = Math.cos(a) * q,
          Y = Math.sin(a) * q,
          Z = Math.sqrt(1 - q * q),
          l = clamp(X * -0.5 + Y * -0.45 + Z * 0.68, 0, 1);
        if (R() > l * 1.02 + 0.07) continue;
        x.fillStyle = `rgba(${c},${0.35 + l * 0.65})`;
        x.beginPath();
        x.arc(cx + X * r, y + Y * r, r * 0.0082, 0, 7);
        x.fill();
      }
    const A = P[0][0],
      B = P[1][0],
      n = 64,
      hump = h * 0.15,
      top = y - r - h * 0.045,
      low = y + r + h * 0.045,
      d = (X: number, Y: number, c: string, k = 1) => {
        x.fillStyle = c;
        x.beginPath();
        x.arc(X, Y, Math.max(1.6, r * 0.02) * k, 0, 7);
        x.fill();
      };
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      d(A + (B - A) * t, top - Math.sin(t * Math.PI) * hump, '#ffc861');
    }
    const q = Math.atan2(Math.PI * hump, B - A);
    for (const k of [-1, 1])
      for (let i = 1; i < 6; i++) d(B - Math.cos(q + k * 0.62) * i * r * 0.062, top - Math.sin(q + k * 0.62) * i * r * 0.062, '#ffc861', 0.94);
    for (let i = 0; i < 33; i++) {
      const t = 1 - i / n;
      x.globalAlpha = 1 - i / 36;
      d(A + (B - A) * t, low + Math.sin(t * Math.PI) * hump, '#96b8ff');
    }
    x.globalAlpha = 1;
    for (let i = 0; i <= 8; i++)
      for (const k of [-1, 1]) {
        const m = (A + B) / 2 - r * 0.02;
        d(m - r * 0.02 + (i - 4) * r * 0.03, low + hump + (i - 4) * k * r * 0.03, '#ff7a5c', 0.8);
      }
  },
];
export function artwork(i: number): HTMLCanvasElement {
  const canvas = el('canvas', { className: 'cover', ariaHidden: 'true' });
  const draw = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const ratio = pixelRatio();
    if (!w) return;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const x = canvas.getContext('2d');
    if (!x) return;
    x.scale(ratio, ratio);
    x.fillStyle = FIELD[i];
    x.fillRect(0, 0, w, h);
    COVERS[i](x, w, h, seeded(i * 97 + 11));
  };
  canvas.style.background = FIELD[i];
  new ResizeObserver(draw).observe(canvas);
  return canvas;
}
