function quickselect(arr: Float32Array, k: number): number {
  let lo = 0;
  let hi = arr.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    let a = arr[lo];
    let b = arr[mid];
    const c = arr[hi];
    if (a > b) {
      const t = a;
      a = b;
      b = t;
    }
    if (b > c) b = Math.max(a, c);
    const pivot = b;
    let lt = lo;
    let i = lo;
    let gt = hi;
    while (i <= gt) {
      const v = arr[i];
      if (v < pivot) {
        arr[i] = arr[lt];
        arr[lt] = v;
        lt++;
        i++;
      } else if (v > pivot) {
        arr[i] = arr[gt];
        arr[gt] = v;
        gt--;
      } else {
        i++;
      }
    }
    if (k < lt) hi = lt - 1;
    else if (k > gt) lo = gt + 1;
    else return pivot;
  }
  return arr[k];
}

/**
 * The visual centre of a cloud of xyz points: the median on each axis. Unlike the mean or the middle of the
 * bounding box, a few far outliers do not drag it, so it sits where most of the points are.
 */
export function visualCentre(pos: Float32Array): [number, number, number] {
  const n = pos.length / 3;
  if (n === 0) return [0, 0, 0];
  const axis = new Float32Array(n);
  const mid = n >> 1;
  const out: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < n; i++) axis[i] = pos[i * 3 + k];
    out[k] = quickselect(axis, mid);
  }
  return out;
}
