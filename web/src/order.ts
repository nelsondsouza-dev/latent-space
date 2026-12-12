import type { Model } from './data';

type Placed = Pick<Model, 'family' | 'params' | 'pos'>;

/**
 * The rail's order, which the arrow keys walk too: families left to right by the mean map x of
 * their models, smallest model first inside a family. Returns model indices.
 */
export function railOrder(models: Placed[]): number[] {
  const xs = new Map<string, number[]>();
  for (const m of models) xs.set(m.family, [...(xs.get(m.family) ?? []), m.pos[0]]);
  const meanX = new Map([...xs].map(([family, v]) => [family, v.reduce((a, b) => a + b, 0) / v.length]));
  const mean = (m: Placed) => meanX.get(m.family) ?? 0;
  return models
    .map((_, i) => i)
    .sort((a, b) => {
      const [x, y] = [models[a], models[b]];
      return mean(x) - mean(y) || x.family.localeCompare(y.family) || x.params - y.params;
    });
}

/** The model one step along the rail from model `i`, wrapping at the ends. */
export function stepFrom(order: number[], i: number, dir: 1 | -1): number {
  return order[(order.indexOf(i) + dir + order.length) % order.length];
}
