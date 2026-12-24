// How the camera of the open source page is turned and fitted to a crossing.
export type Vector = number[];

/** The position of word i on a map. */
export const position = (map: Int16Array, i: number): Vector => [map[i * 3] / 32767, map[i * 3 + 1] / 32767, map[i * 3 + 2] / 32767];

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vector): Vector => {
  const length = Math.hypot(...a);
  return a.map((v) => v / length);
};

/** Turns the map so the crossing always runs left to right, and its thinnest side faces away. */
export function face(map: Int16Array, x: Vector): Vector[] {
  const u = unit(cross(x, Math.abs(x[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const w = cross(x, u);
  let uu = 0;
  let ww = 0;
  let uw = 0;
  for (let i = 0; i < map.length / 3; i += 11) {
    const p = position(map, i);
    const a = dot(p, u);
    const b = dot(p, w);
    uu += a * a;
    ww += b * b;
    uw += a * b;
  }
  const angle = 0.5 * Math.atan2(2 * uw, uu - ww);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  let y = u.map((v, i) => v * c + w[i] * s);
  if (y[1] < 0) y = y.map((v) => -v);
  return [x, y, cross(x, y)];
}

/** Fits the camera to the shape itself, always with both ends of the crossing (p and q) inside. */
export function fit(map: Int16Array, base: Vector[], p: Vector, q: Vector): { centre: Vector; span: Vector } {
  const cr = Math.cos(0.1);
  const sr = Math.sin(0.1);
  const [x, y, z] = base;
  const axes = [x.map((v, i) => cr * v - sr * y[i]), x.map((v, i) => sr * v + cr * y[i]), z];
  const bounds = axes.map((axis) => {
    const values: number[] = [];
    for (let i = 0; i < map.length / 3; i += 11) values.push(dot(position(map, i), axis));
    values.sort((m, n) => m - n);
    return [
      Math.min(values[(values.length * 0.004) | 0], dot(p, axis), dot(q, axis)),
      Math.max(values[(values.length * 0.996) | 0], dot(p, axis), dot(q, axis)),
    ];
  });
  const middle = bounds.map((b) => (b[0] + b[1]) / 2);
  return {
    centre: [0, 1, 2].map((i) => axes[0][i] * middle[0] + axes[1][i] * middle[1] + axes[2][i] * middle[2]),
    span: [bounds[0][1] - bounds[0][0], bounds[1][1] - bounds[1][0]],
  };
}
