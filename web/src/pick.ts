const GRID_DIM = 8;
const GRID_CELLS = GRID_DIM * GRID_DIM * GRID_DIM;
const GRID_THRESHOLD = 512;

interface SpatialGrid {
  indices: Int32Array;
  cellStart: Int32Array;
  cellEnd: Int32Array;
  spheres: Float32Array; // cx, cy, cz, radius per active cell
  activeCount: number;
}

const gridCache = new WeakMap<Float32Array, SpatialGrid>();

function getGrid(pos: Float32Array): SpatialGrid {
  const cached = gridCache.get(pos);
  if (cached) return cached;

  const n = pos.length / 3;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const sx = maxX > minX ? GRID_DIM / (maxX - minX) : 0;
  const sy = maxY > minY ? GRID_DIM / (maxY - minY) : 0;
  const sz = maxZ > minZ ? GRID_DIM / (maxZ - minZ) : 0;

  const counts = new Int32Array(GRID_CELLS);
  const pointCell = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const ix = Math.min(7, Math.max(0, Math.floor((pos[i * 3] - minX) * sx)));
    const iy = Math.min(7, Math.max(0, Math.floor((pos[i * 3 + 1] - minY) * sy)));
    const iz = Math.min(7, Math.max(0, Math.floor((pos[i * 3 + 2] - minZ) * sz)));
    const c = (ix << 6) | (iy << 3) | iz;
    pointCell[i] = c;
    counts[c]++;
  }

  const starts = new Int32Array(GRID_CELLS);
  let activeCount = 0;
  let offset = 0;
  for (let c = 0; c < GRID_CELLS; c++) {
    starts[c] = offset;
    offset += counts[c];
    if (counts[c] > 0) activeCount++;
  }

  const cursor = new Int32Array(starts);
  const indices = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const c = pointCell[i];
    indices[cursor[c]++] = i;
  }

  const cellStart = new Int32Array(activeCount);
  const cellEnd = new Int32Array(activeCount);
  const spheres = new Float32Array(activeCount * 4);
  let a = 0;
  for (let c = 0; c < GRID_CELLS; c++) {
    const count = counts[c];
    if (count === 0) continue;
    const s = starts[c];
    const e = s + count;
    cellStart[a] = s;
    cellEnd[a] = e;

    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let p = s; p < e; p++) {
      const idx = indices[p] * 3;
      cx += pos[idx];
      cy += pos[idx + 1];
      cz += pos[idx + 2];
    }
    cx /= count;
    cy /= count;
    cz /= count;

    let maxR2 = 0;
    for (let p = s; p < e; p++) {
      const idx = indices[p] * 3;
      const dx = pos[idx] - cx;
      const dy = pos[idx + 1] - cy;
      const dz = pos[idx + 2] - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > maxR2) maxR2 = d2;
    }

    const base = a * 4;
    spheres[base] = cx;
    spheres[base + 1] = cy;
    spheres[base + 2] = cz;
    spheres[base + 3] = Math.sqrt(maxR2) * (1 + 1e-6) + 1e-6;
    a++;
  }

  const grid: SpatialGrid = { indices, cellStart, cellEnd, spheres, activeCount };
  gridCache.set(pos, grid);
  return grid;
}

// Nearest point to a screen position, accelerated by a 3D spatial grid for large clouds.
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
  if (n === 0) return -1;

  const m0 = m[0];
  const m1 = m[1];
  const m3 = m[3];
  const m4 = m[4];
  const m5 = m[5];
  const m7 = m[7];
  const m8 = m[8];
  const m9 = m[9];
  const m11 = m[11];
  const m12 = m[12];
  const m13 = m[13];
  const m15 = m[15];

  const hw = w / 2;
  const hh = h / 2;
  const r2 = radius * radius;
  let best = -1;
  let bestScore = Infinity;

  if (n < GRID_THRESHOLD) {
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      const x = pos[j];
      const y = pos[j + 1];
      const z = pos[j + 2];
      const cw = m3 * x + m7 * y + m11 * z + m15;
      if (cw < 0.05) continue;
      const sx = ((m0 * x + m4 * y + m8 * z + m12) / cw) * hw + hw;
      const sy = hh - ((m1 * x + m5 * y + m9 * z + m13) / cw) * hh;
      const dx = sx - px;
      const dy = sy - py;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const score = d2 * (0.55 + 0.45 * (cw / camDist));
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  const grid = getGrid(pos);
  const { indices, cellStart, cellEnd, spheres, activeCount } = grid;
  const xNorm = Math.hypot(m0, m4, m8);
  const yNorm = Math.hypot(m1, m5, m9);
  const wNorm = Math.hypot(m3, m7, m11);
  const pad = radius + 1e-4;

  for (let c = 0; c < activeCount; c++) {
    const base = c * 4;
    const cx = spheres[base];
    const cy = spheres[base + 1];
    const cz = spheres[base + 2];
    const r = spheres[base + 3];

    const cw = m3 * cx + m7 * cy + m11 * cz + m15;
    const cwMin = cw - r * wNorm;
    const cwMax = cw + r * wNorm;
    if (cwMax < 0.05) continue;
    if (cwMin > 0.05) {
      const xClip = m0 * cx + m4 * cy + m8 * cz + m12;
      const yClip = m1 * cx + m5 * cy + m9 * cz + m13;
      const sxc = (xClip / cw) * hw + hw;
      const syc = hh - (yClip / cw) * hh;
      const invDen = 1 / (cwMin * cw);
      const rx = (xNorm * r * cw + Math.abs(xClip) * wNorm * r) * invDen * hw;
      const ry = (yNorm * r * cw + Math.abs(yClip) * wNorm * r) * invDen * hh;
      if (Math.abs(sxc - px) > rx + pad || Math.abs(syc - py) > ry + pad) continue;
    }

    const start = cellStart[c];
    const end = cellEnd[c];
    for (let p = start; p < end; p++) {
      const i = indices[p];
      const j = i * 3;
      const x = pos[j];
      const y = pos[j + 1];
      const z = pos[j + 2];
      const pw = m3 * x + m7 * y + m11 * z + m15;
      if (pw < 0.05) continue;
      const sx = ((m0 * x + m4 * y + m8 * z + m12) / pw) * hw + hw;
      const sy = hh - ((m1 * x + m5 * y + m9 * z + m13) / pw) * hh;
      const dx = sx - px;
      const dy = sy - py;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const score = d2 * (0.55 + 0.45 * (pw / camDist));
      if (score < bestScore || (score === bestScore && i < best)) {
        bestScore = score;
        best = i;
      }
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
  const n = pos.length / 3;
  if (n === 0) {
    out.n = 0;
    return 0;
  }

  const m0 = m[0];
  const m1 = m[1];
  const m3 = m[3];
  const m4 = m[4];
  const m5 = m[5];
  const m7 = m[7];
  const m8 = m[8];
  const m9 = m[9];
  const m11 = m[11];
  const m12 = m[12];
  const m13 = m[13];
  const m15 = m[15];

  const k = out.idx.length;
  const r2 = radius * radius;
  const hw = w / 2;
  const hh = h / 2;
  let count = 0;
  let kept = 0;

  if (n < GRID_THRESHOLD) {
    for (let i = 0; i < n; i++) {
      const idx = i * 3;
      const x = pos[idx];
      const y = pos[idx + 1];
      const z = pos[idx + 2];
      const cw = m3 * x + m7 * y + m11 * z + m15;
      if (cw < 0.05 || cw > maxDepth) continue;
      const sx = ((m0 * x + m4 * y + m8 * z + m12) / cw) * hw + hw;
      const sy = hh - ((m1 * x + m5 * y + m9 * z + m13) / cw) * hh;
      const dx = sx - cx;
      const dy = sy - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      count++;
      if (kept === k && (d2 > out.d2[k - 1] || (d2 === out.d2[k - 1] && i > out.idx[k - 1]))) continue;
      let j = kept < k ? kept++ : k - 1;
      for (; j > 0 && (out.d2[j - 1] > d2 || (out.d2[j - 1] === d2 && out.idx[j - 1] > i)); j--) {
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

  const grid = getGrid(pos);
  const { indices, cellStart, cellEnd, spheres, activeCount } = grid;
  const xNorm = Math.hypot(m0, m4, m8);
  const yNorm = Math.hypot(m1, m5, m9);
  const wNorm = Math.hypot(m3, m7, m11);
  const pad = radius + 1e-4;

  for (let c = 0; c < activeCount; c++) {
    const base = c * 4;
    const scx = spheres[base];
    const scy = spheres[base + 1];
    const scz = spheres[base + 2];
    const r = spheres[base + 3];

    const cw = m3 * scx + m7 * scy + m11 * scz + m15;
    const cwMin = cw - r * wNorm;
    const cwMax = cw + r * wNorm;
    if (cwMax < 0.05 || cwMin > maxDepth) continue;
    if (cwMin > 0.05) {
      const xClip = m0 * scx + m4 * scy + m8 * scz + m12;
      const yClip = m1 * scx + m5 * scy + m9 * scz + m13;
      const sxc = (xClip / cw) * hw + hw;
      const syc = hh - (yClip / cw) * hh;
      const invDen = 1 / (cwMin * cw);
      const rx = (xNorm * r * cw + Math.abs(xClip) * wNorm * r) * invDen * hw;
      const ry = (yNorm * r * cw + Math.abs(yClip) * wNorm * r) * invDen * hh;
      if (Math.abs(sxc - cx) > rx + pad || Math.abs(syc - cy) > ry + pad) continue;
    }

    const start = cellStart[c];
    const end = cellEnd[c];
    for (let p = start; p < end; p++) {
      const i = indices[p];
      const idx = i * 3;
      const x = pos[idx];
      const y = pos[idx + 1];
      const z = pos[idx + 2];
      const pw = m3 * x + m7 * y + m11 * z + m15;
      if (pw < 0.05 || pw > maxDepth) continue;
      const sx = ((m0 * x + m4 * y + m8 * z + m12) / pw) * hw + hw;
      const sy = hh - ((m1 * x + m5 * y + m9 * z + m13) / pw) * hh;
      const dx = sx - cx;
      const dy = sy - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      count++;
      if (kept === k && (d2 > out.d2[k - 1] || (d2 === out.d2[k - 1] && i > out.idx[k - 1]))) continue;
      let j = kept < k ? kept++ : k - 1;
      for (; j > 0 && (out.d2[j - 1] > d2 || (out.d2[j - 1] === d2 && out.idx[j - 1] > i)); j--) {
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
  }
  out.n = kept;
  return count;
}
