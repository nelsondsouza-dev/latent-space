export interface Mover {
  word: number;
  dist: number;
}

/**
 * The k words whose 3D position differs most between two models, largest first.
 * One pass over 30,000 words with a k-slot insertion list, no sort of the full set.
 */
export function topMovers(a: Float32Array, b: Float32Array, k: number): Mover[] {
  const n = a.length / 3;
  const out: Mover[] = [];
  let floor = 0; // squared distance of the k-th entry once the list is full
  for (let i = 0; i < n; i++) {
    const dx = a[i * 3] - b[i * 3];
    const dy = a[i * 3 + 1] - b[i * 3 + 1];
    const dz = a[i * 3 + 2] - b[i * 3 + 2];
    const d = dx * dx + dy * dy + dz * dz;
    if (d === 0 || (out.length === k && d <= floor)) continue; // a word that did not move is no mover
    let j = out.length < k ? out.length : k - 1;
    while (j > 0 && out[j - 1].dist < d) {
      out[j] = out[j - 1];
      j--;
    }
    out[j] = { word: i, dist: d };
    if (out.length === k) floor = out[k - 1].dist;
  }
  return out.map((m) => ({ word: m.word, dist: Math.sqrt(m.dist) }));
}
