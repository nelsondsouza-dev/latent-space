// The five maps the clouds are drawn from, and the star the words gather into at the end.
import { Cloud } from './cloud';
import { $, onView } from './core';
import { data, loadMap } from './store';

const CLOUD_IDS = ['qwen2.5-72b', 'deepseek-r1-distill-llama-70b', 'gemma-3-27b-pt', 'gpt-oss-20b', 'gpt2'];

/** The models the cloud flies between. A model this data set lacks is replaced by the first one not already used. */
export function cloudModels(): number[] {
  const found = CLOUD_IDS.map((id) => data.models.findIndex((model) => model.id === id));
  const spare = data.models.map((_, i) => i).filter((i) => !found.includes(i));
  return found.map((i) => (i >= 0 ? i : (spare.shift() ?? -1))).filter((i) => i >= 0);
}

// Linear interpolation between the two nearest ranks, as numpy does it.
function quantile(sorted: ArrayLike<number>, q: number): number {
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  const high = Math.min(low + 1, sorted.length - 1);
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low);
}

/** Centres a map on its median and scales it so that 96% of the words sit within the cloud's unit. */
export function normaliseMap(raw: Int16Array): Int16Array<ArrayBuffer> {
  const n = raw.length / 3;
  const centre = [0, 1, 2].map((axis) => {
    const values = new Int16Array(n);
    for (let i = 0; i < n; i++) values[i] = raw[i * 3 + axis];
    return quantile(values.sort(), 0.5);
  });
  const distance = new Float64Array(n);
  for (let i = 0; i < n; i++) distance[i] = Math.hypot(raw[i * 3] - centre[0], raw[i * 3 + 1] - centre[1], raw[i * 3 + 2] - centre[2]);
  const radius = quantile(distance.sort(), 0.96) || 1;
  const out = new Int16Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = Math.max(-32767, Math.min(32767, Math.round(((raw[i] - centre[i % 3]) / radius) * 8191)));
  return out;
}

const normalised = new Map<number, Promise<Int16Array<ArrayBuffer>>>();

export function loadCloudMap(model: number): Promise<Int16Array<ArrayBuffer>> {
  let map = normalised.get(model);
  if (!map) {
    map = loadMap(model).then(normaliseMap);
    map.catch(() => normalised.delete(model));
    normalised.set(model, map);
  }
  return map;
}

// ten points of a star, filled so that the edges are sharper than the middle
function starMap(n: number): Int16Array<ArrayBuffer> {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.42 : 1;
    return [Math.cos(angle) * r, Math.sin(angle) * r];
  });
  const out = new Int16Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = points[i % 10];
    const b = points[((i % 10) + 1) % 10];
    let u = Math.random();
    let v = Math.random();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const edge = Math.random() < 0.45 ? (1 / Math.max(u + v, 0.02)) * (0.93 + Math.random() * 0.07) : 1;
    out.set([(a[0] * u + b[0] * v) * edge * 8191, (a[1] * u + b[1] * v) * edge * 8191, (Math.random() - 0.5) * 0.2 * 8191], i * 3);
  }
  return out;
}

/** The ending: the same words gather into a star. */
export async function starCloud(): Promise<void> {
  const ending = $('#ending');
  const first = await loadCloudMap(cloudModels()[0]);
  const cloud = new Cloud(ending, first, 2, { sway: 0.32, tall: 860, broad: 1000, speed: 3.4 });
  cloud.setMap(1, starMap(data.words.length));
  cloud.pitch = 0.06;
  onView(ending, () => setTimeout(() => cloud.fly(1), 500), 0.45);
}
