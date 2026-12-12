// Where project() put the last point it projected, so the hot loops allocate nothing.
const screen = { x: 0, y: 0 };

/** Project a point with a column-major projection * view matrix: returns its depth (clip w) and sets `screen` in CSS px. */
function project(m: ArrayLike<number>, x: number, y: number, z: number, hw: number, hh: number): number {
  const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  screen.x = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw) * hw + hw;
  screen.y = hh - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / cw) * hh;
  return cw;
}

// Nearest point to a screen position, by projecting every point on the CPU.
// 30,000 points is one tight loop over a typed array; it runs only when the
// pointer or camera moved, never per point per frame.
export function pickNearest(
  pos: Float32Array,
  m: ArrayLike<number>, // column-major projection * view
  camDist: number,
  px: number,
  py: number,
  w: number,
  h: number,
  radius: number,
): number {
  const n = pos.length / 3;
  let best = -1;
  const r2 = radius * radius;
  let bestScore = Infinity;
  const hw = w / 2;
  const hh = h / 2;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    const cw = project(m, x, y, z, hw, hh);
    if (cw < 0.05) continue;
    const dx = screen.x - px;
    const dy = screen.y - py;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r2) continue;
    // among near-equal candidates, prefer the one closer to the camera
    const score = d2 * (0.55 + 0.45 * (cw / camDist));
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

export interface Central {
  n: number; // how many of `idx` hold a point
  idx: Int32Array; // the points nearest the centre, nearest first
  x: Float32Array; // their screen positions, CSS px
  y: Float32Array;
  d2: Float32Array;
}
export const makeCentral = (k: number): Central => ({ n: 0, idx: new Int32Array(k), x: new Float32Array(k), y: new Float32Array(k), d2: new Float32Array(k) });

/**
 * Count the points that project inside a disc on screen and no deeper than `maxDepth` (view-space
 * distance from the camera), and keep the k nearest its centre.
 * Same projection loop as pickNearest: one pass over the typed array.
 */
export function centralPoints(
  pos: Float32Array,
  m: ArrayLike<number>,
  cx: number,
  cy: number,
  w: number,
  h: number,
  radius: number,
  maxDepth: number,
  out: Central,
): number {
  const k = out.idx.length;
  const r2 = radius * radius;
  const hw = w / 2;
  const hh = h / 2;
  let count = 0;
  let kept = 0;
  for (let i = 0, n = pos.length / 3; i < n; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    const cw = project(m, x, y, z, hw, hh);
    if (cw < 0.05 || cw > maxDepth) continue;
    const dx = screen.x - cx;
    const dy = screen.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r2) continue;
    count++;
    if (kept === k && d2 >= out.d2[k - 1]) continue;
    let j = kept < k ? kept++ : k - 1;
    for (; j > 0 && out.d2[j - 1] > d2; j--) {
      out.idx[j] = out.idx[j - 1];
      out.x[j] = out.x[j - 1];
      out.y[j] = out.y[j - 1];
      out.d2[j] = out.d2[j - 1];
    }
    out.idx[j] = i;
    out.x[j] = dx + cx;
    out.y[j] = dy + cy;
    out.d2[j] = d2;
  }
  out.n = kept;
  return count;
}
