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
  /** Mean share of a word's 10 nearest words two models agree on, [0, 1]. Absent in older data. */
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

const inflight = new Map<string, Promise<Float32Array>>();

// Contract: little-endian Int16 xyz per word, coordinate = int16 / 32767.
export function loadPositions(model: Model): Promise<Float32Array> {
  let p = inflight.get(model.id);
  if (!p) {
    p = fetch(DATA + model.file)
      .then((r) => {
        if (!r.ok) throw new Error(`${model.file}: ${r.status}`);
        return r.arrayBuffer();
      })
      .then((buf) => {
        const raw = new Int16Array(buf);
        const out = new Float32Array(raw.length);
        for (let i = 0; i < raw.length; i++) out[i] = raw[i] / 32767;
        return out;
      });
    p.catch(() => inflight.delete(model.id));
    inflight.set(model.id, p);
  }
  return p;
}
