export interface Words {
  words: string[];
  category: number[];
  categories: string[];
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
  shared_neighbours?: number[][];
}

const DATA = `${import.meta.env.BASE_URL}data/`;

async function json<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null; // a static host that answers 200 with index.html is "missing" too
  }
}

// Real data when models.json exists in data/, the stand-in in data/fake/ otherwise.
export async function loadIndex(): Promise<{ words: Words; models: Models }> {
  for (const dir of [DATA, `${DATA}fake/`]) {
    const [models, words] = await Promise.all([json<Models>(`${dir}models.json`), json<Words>(`${dir}words.json`)]);
    if (models && words) return { words, models };
  }
  throw new Error('no data found in data/ or data/fake/');
}

/** Neighbours listed per word in an nn file. */
export const NN = 10;

// One fetch per file, kept for the session; a failed fetch is forgotten so it can be retried.
const inflight = new Map<string, Promise<ArrayBuffer>>();
function fetchOnce(file: string): Promise<ArrayBuffer> {
  let p = inflight.get(file);
  if (!p) {
    p = fetch(DATA + file).then((r) => {
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      return r.arrayBuffer();
    });
    p.catch(() => inflight.delete(file));
    inflight.set(file, p);
  }
  return p;
}

// Contract: little-endian Int16 xyz per word, coordinate = int16 / 32767.
export async function loadPositions(model: Model): Promise<Float32Array> {
  const raw = new Int16Array(await fetchOnce(model.file));
  const out = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw[i] / 32767;
  return out;
}

/** A word's NN nearest words in this model, nearest first. Loaded when the first word is focused. */
export async function loadNeighbours(model: Model, word: number): Promise<number[]> {
  return Array.from(new Uint16Array(await fetchOnce(model.nn)).subarray(word * NN, (word + 1) * NN));
}
