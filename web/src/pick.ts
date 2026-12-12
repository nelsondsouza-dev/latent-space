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
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw < 0.05) continue;
    const sx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / cw * hw + hw;
    const sy = hh - (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw * hh;
    const dx = sx - px;
    const dy = sy - py;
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

/** Indices of the k points nearest to point `of` in 3D, closest first, excluding itself. */
export function nearestNeighbours(pos: Float32Array, of: number, k: number): number[] {
  const n = pos.length / 3;
  const ids: number[] = [];
  const ds: number[] = [];
  const ox = pos[of * 3];
  const oy = pos[of * 3 + 1];
  const oz = pos[of * 3 + 2];
  for (let i = 0; i < n; i++) {
    if (i === of) continue;
    const dx = pos[i * 3] - ox;
    const dy = pos[i * 3 + 1] - oy;
    const dz = pos[i * 3 + 2] - oz;
    const d = dx * dx + dy * dy + dz * dz;
    if (ids.length === k && d >= ds[k - 1]) continue;
    let j = ids.length < k ? ids.length : k - 1;
    while (j > 0 && ds[j - 1] > d) {
      ds[j] = ds[j - 1];
      ids[j] = ids[j - 1];
      j--;
    }
    ds[j] = d;
    ids[j] = i;
  }
  return ids;
}
