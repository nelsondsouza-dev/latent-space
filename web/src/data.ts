import { checkModels, checkNeighbours, checkPositions, checkWords, NN } from './validate';

export interface Words {
  words: string[];
  category: number[];
  categories: string[];
  /** senses[i]: the category indices of word i's other WordNet senses (may be empty). */
  senses: number[][];
}
export interface Model {
  id: string;
  name: string;
  lab: string;
  family: string;
  kind: 'base' | 'code' | 'reasoning';
  params: number;
  layer: number;
  pos: [number, number];
  file: string;
  /** Neighbour file: Uint16 N * 10, row i = word i's 10 nearest other words in this model, nearest first. */
  nn: string;
  /** Sampled layers, including the published layer. Both files are layer-major. */
  depth?: { layers: number[]; file: string; nn: string };
}
/** 596049920 -> "0.6B", 361821120 -> "360M", 70e9 -> "70B". */
export function formatParams(n: number): string {
  const [value, unit] = n >= 5e8 ? [n / 1e9, 'B'] : [n / 1e6, 'M'];
  const rounded = value >= 100 ? Math.round(value / 10) * 10 : value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded}${unit}`;
}
export interface Models {
  models: Model[];
  similarity: number[][];
  /** Mean share of a word's 10 nearest words two models agree on, [0, 1]. */
  shared_neighbours: number[][];
}

const DATA = `${import.meta.env.BASE_URL}data/`;

export async function json<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null; // a static host that answers 200 with index.html is "missing" too
  }
}

// The data in data/. The dev server may also fall back to the stand-in in data/fake/; a production
// build never does, so a broken deploy shows the failure screen instead of invented words.
export async function loadIndex(): Promise<{ words: Words; models: Models }> {
  for (const dir of import.meta.env.DEV ? [DATA, `${DATA}fake/`] : [DATA]) {
    const [models, words] = await Promise.all([json<Models>(`${dir}models.json`), json<Words>(`${dir}words.json`)]);
    if (!models || !words) continue;
    checkWords(words, `${dir}words.json`);
    checkModels(models, `${dir}models.json`);
    return { words, models };
  }
  throw new Error(`${DATA}models.json and ${DATA}words.json are missing`);
}

// One fetch and one check per file, kept for the session; a failed one is forgotten so it can be retried.
const loaded = new Map<string, Promise<unknown>>();
function once<T>(file: string, decode: (buf: ArrayBuffer) => T): Promise<T> {
  let p = loaded.get(file) as Promise<T> | undefined;
  if (!p) {
    p = fetch(DATA + file)
      .then((r) => {
        if (!r.ok) throw new Error(`${file}: ${r.status}`);
        return r.arrayBuffer();
      })
      .then(decode);
    p.catch(() => {
      if (loaded.get(file) === p) loaded.delete(file);
    });
    loaded.set(file, p);
  }
  return p;
}

// A depth pair costs about 7 MB. Keep only the current model's pair in memory.
export function releaseDepth({ depth }: Model): void {
  if (!depth) return;
  loaded.delete(depth.file);
  loaded.delete(depth.nn);
}

function unpack(raw: Int16Array, words: number, step: number): Float32Array {
  const start = step * words * 3;
  const out = new Float32Array(words * 3);
  for (let i = 0; i < out.length; i++) out[i] = raw[start + i] / 32767;
  return out;
}

// Keep the published frame decoded. For depth, unpack just the requested sample.
export function loadPositions(model: Model, words: number, step = -1): Promise<Float32Array> {
  const { depth, file } = model;
  if (step < 0 || !depth) return once(file, (buf) => unpack(checkPositions(buf, words, file), words, 0));
  return once(depth.file, (buf) => checkPositions(buf, words * depth.layers.length, depth.file)).then((raw) => unpack(raw, words, step));
}

export function loadNeighbourRows(model: Model, words: number): Promise<Uint16Array> {
  return once(model.nn, (buf) => checkNeighbours(buf, words, model.nn));
}

/** A word's NN nearest words in this model, nearest first. Loaded when the first word is focused. */
export async function loadNeighbours(model: Model, words: number, word: number, step = -1) {
  const depth = step < 0 ? undefined : model.depth;
  const rows = depth ? await once(depth.nn, (buf) => checkNeighbours(buf, words, depth.nn, depth.layers.length)) : await loadNeighbourRows(model, words);
  const row = (i: number) => {
    const offset = (i * words + word) * NN;
    return Array.from(rows.subarray(offset, offset + NN));
  };
  return depth ? { ids: row(step), baseline: row(depth.layers.indexOf(model.layer)) } : { ids: row(0) };
}
