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

const DATA = `${import.meta.env.BASE_URL ?? '/'}data/`;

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
const fullBuffers = new Map<string, Promise<ArrayBuffer>>();
const depthCache = new Map<string, Promise<unknown>>();
const nnWordCache = new Map<string, Promise<number[]>>();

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

async function fetchRange(file: string, start: number, end: number): Promise<ArrayBuffer> {
  const cached = fullBuffers.get(file);
  if (cached) {
    const buf = await cached;
    if (buf.byteLength < end + 1) throw new Error(`${file}: ${buf.byteLength} bytes, expected at least ${end + 1}`);
    return buf.slice(start, end + 1);
  }
  const res = await fetch(DATA + file, { headers: { Range: `bytes=${start}-${end}` } });
  if (res.status === 206) {
    const buf = await res.arrayBuffer();
    const expected = end - start + 1;
    if (buf.byteLength !== expected) throw new Error(`${file}: ${buf.byteLength} bytes, expected ${expected}`);
    return buf;
  }
  if (res.status === 200) {
    const buf = await res.arrayBuffer();
    if (buf.byteLength < end + 1) throw new Error(`${file}: ${buf.byteLength} bytes, expected at least ${end + 1}`);
    fullBuffers.set(file, Promise.resolve(buf));
    return buf.slice(start, end + 1);
  }
  throw new Error(`${file}: ${res.status}`);
}

// A depth pair costs about 7 MB. Keep only the current model's pair in memory.
export function releaseDepth({ depth }: Model): void {
  if (!depth) return;
  loaded.delete(depth.file);
  loaded.delete(depth.nn);
  fullBuffers.delete(depth.file);
  fullBuffers.delete(depth.nn);
  const posPrefix = `${depth.file}:`;
  const nnPrefix = `${depth.nn}:`;
  for (const key of depthCache.keys()) {
    if (key.startsWith(posPrefix) || key.startsWith(nnPrefix)) depthCache.delete(key);
  }
}

function unpack(raw: Int16Array, words: number, step: number): Float32Array {
  const start = step * words * 3;
  const out = new Float32Array(words * 3);
  for (let i = 0; i < out.length; i++) out[i] = raw[start + i] / 32767;
  return out;
}

// Keep the published frame decoded. For depth, fetch and unpack just the requested sample.
export function loadPositions(model: Model, words: number, step = -1): Promise<Float32Array> {
  const { depth, file } = model;
  if (step < 0 || !depth) return once(file, (buf) => unpack(checkPositions(buf, words, file), words, 0));
  if (depth.layers[step] === model.layer) return loadPositions(model, words, -1);
  const key = `${depth.file}:${step}`;
  let p = depthCache.get(key) as Promise<Float32Array> | undefined;
  if (!p) {
    const stride = words * 3 * 2;
    const start = step * stride;
    p = fetchRange(depth.file, start, start + stride - 1).then((buf) => unpack(checkPositions(buf, words, depth.file), words, 0));
    p.catch(() => {
      if (depthCache.get(key) === p) depthCache.delete(key);
    });
    depthCache.set(key, p);
  }
  return p;
}

export function loadNeighbourRows(model: Model, words: number): Promise<Uint16Array> {
  return once(model.nn, (buf) => checkNeighbours(buf, words, model.nn));
}

function checkNeighbourRow(buf: ArrayBuffer, words: number, file: string): number[] {
  const expected = NN * 2;
  if (buf.byteLength !== expected) throw new Error(`${file}: ${buf.byteLength} bytes, expected ${expected}`);
  const row = new Uint16Array(buf);
  for (let i = 0; i < row.length; i++) if (row[i] >= words) throw new Error(`${file}: entry ${i} is word ${row[i]}, but there are ${words} words`);
  return Array.from(row);
}

async function loadNeighbourRow(
  file: string,
  layerIdx: number,
  words: number,
  word: number,
  cache: Map<string, Promise<unknown>>,
  key: string,
): Promise<number[]> {
  const full = loaded.get(file) as Promise<Uint16Array> | undefined;
  if (full) {
    const rows = await full;
    const offset = (layerIdx * words + word) * NN;
    return Array.from(rows.subarray(offset, offset + NN));
  }
  let p = cache.get(key) as Promise<number[]> | undefined;
  if (!p) {
    const offsetBytes = (layerIdx * words + word) * NN * 2;
    p = fetchRange(file, offsetBytes, offsetBytes + NN * 2 - 1).then((buf) => checkNeighbourRow(buf, words, file));
    p.catch(() => {
      if (cache.get(key) === p) cache.delete(key);
    });
    cache.set(key, p);
  }
  return p;
}

/** A word's NN nearest words in this model, nearest first. Loaded when the first word is focused. */
export async function loadNeighbours(model: Model, words: number, word: number, step = -1): Promise<{ ids: number[]; baseline?: number[] }> {
  const depth = step < 0 ? undefined : model.depth;
  const loadBaseline = () => loadNeighbourRow(model.nn, 0, words, word, nnWordCache, `${model.nn}:${word}`);
  if (!depth) return { ids: await loadBaseline() };
  if (depth.layers[step] === model.layer) {
    const ids = await loadBaseline();
    return { ids, baseline: [...ids] };
  }
  const [ids, baseline] = await Promise.all([loadNeighbourRow(depth.nn, step, words, word, depthCache, `${depth.nn}:${step}:${word}`), loadBaseline()]);
  return { ids, baseline };
}
