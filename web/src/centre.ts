/**
 * The visual centre of a cloud of xyz points: the median on each axis. Unlike the mean or the middle of the
 * bounding box, a few far outliers do not drag it, so it sits where most of the points are.
 */
export function visualCentre(pos: Float32Array): [number, number, number] {
  const n = pos.length / 3;
  if (n === 0) return [0, 0, 0];
  const axis = new Float32Array(n);
  return [0, 1, 2].map((k) => {
    for (let i = 0; i < n; i++) axis[i] = pos[i * 3 + k];
    axis.sort();
    return axis[n >> 1];
  }) as [number, number, number];
}
