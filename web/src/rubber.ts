// The rubber-band curve (the one iOS scroll views use): past an edge the content follows the finger by a
// shrinking share of the overshoot, and never by more than `dimension`.
const C = 0.55; // Apple's constant: a small pull moves the content by about half of it, a long pull approaches `dimension`

/** The distance the content moves for an overshoot of `x` px (either sign) in a view `dimension` px wide. */
export function rubberband(x: number, dimension: number): number {
  const a = Math.abs(x);
  return (Math.sign(x) * (a * dimension * C)) / (dimension + C * a);
}

/** The overshoot that `rubberband` turns into a displacement of `y`; so a gesture can resume mid-bounce. */
export function unrubberband(y: number, dimension: number): number {
  const a = Math.min(Math.abs(y), dimension * 0.999);
  return (Math.sign(y) * (a * dimension)) / (C * (dimension - a));
}
