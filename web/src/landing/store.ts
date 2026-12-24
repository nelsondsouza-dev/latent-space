// The site's real data, and the one choice shared by the opening and the maps: the word everyone is talking about.
import { loadIndex, loadNeighbourRows, type Model } from '../data';
import { blockSize, unpack } from '../findings';
import { checkPositions } from '../validate';
import { all } from './core';

export interface HomeModel {
  id: string;
  /** The display name. */
  name: string;
  /** Parameters, in billions. */
  size: number;
  source: Model;
}

/** Models that put the same word first. */
export interface Group {
  word: number;
  models: number[];
}

export const data = {
  words: [] as string[],
  index: new Map<string, number>(),
  categories: [] as number[],
  models: [] as HomeModel[],
  /** True for the published data set. Sentences that state published numbers appear only then. */
  published: false,
};

export const selection = {
  word: 'sicily',
  /** The two models on the maps page. */
  mapA: 0,
  mapB: 0,
  /** The word chosen on the wall of first answers. */
  pick: null as number | null,
  /** near[m]: the ten words model m keeps closest to the selected word. */
  near: [] as number[][],
  groups: [] as Group[],
};

// Names that read better than the id with its dashes turned into spaces.
const NAMES: Record<string, string> = {
  'mixtral-8x7b-v0.1': 'Mixtral 8x7B',
  'codellama-34b-hf': 'Code Llama 34B',
  'gemma-4-31b': 'Gemma 4 31B',
  'gemma-3-27b-pt': 'Gemma 3 27B',
  'mistral-small-24b-base-2501': 'Mistral Small 24B',
  'gpt-oss-20b': 'gpt-oss 20B',
  'phi-4-reasoning': 'Phi-4 Reasoning',
  'mistral-nemo-base-2407': 'Mistral Nemo',
  'gemma-3-12b-pt': 'Gemma 3 12B',
  'qwen3-8b-base': 'Qwen3 8B',
  'mistral-7b-v0.1': 'Mistral 7B',
  'phi-4-mini-reasoning': 'Phi-4 Mini Reasoning',
  'phi-2': 'Phi-2',
  'gemma-2-2b': 'Gemma 2 2B',
  gpt2: 'GPT-2',
  'gpt2-xl': 'GPT-2 XL',
  'gemma-3-1b-pt': 'Gemma 3 1B',
};

export function displayName(model: Pick<Model, 'id' | 'name'>): string {
  return NAMES[model.id] ?? model.name.replaceAll('-', ' ');
}

export async function loadData(): Promise<void> {
  const { words, models } = await loadIndex();
  data.words = words.words;
  data.index = new Map(words.words.map((word, i) => [word, i]));
  data.categories = words.category;
  data.models = models.models.map((model) => ({
    id: model.id,
    name: displayName(model),
    size: Math.round(model.params / 1e8) / 10,
    source: model,
  }));
  data.published = data.models.length === 28 && data.words.length === 30000;
  selection.mapA = findModel('deepseek-r1-distill-llama-70b', 0);
  selection.mapB = findModel('gemma-3-27b-pt', 1);
}

/** The index of a model, or of the fallback model when this data set does not have it. */
export function findModel(id: string, fallback = 0): number {
  const found = data.models.findIndex((model) => model.id === id);
  return found >= 0 ? found : Math.min(fallback, data.models.length - 1);
}

/** The word the site opens on: sicily, or the first word of a data set without it. */
export function startWord(): string {
  return data.index.has('sicily') ? 'sicily' : data.words[0];
}

export function count(n: number): string {
  return n.toLocaleString('en-US');
}

export function howMany(models: number): string {
  if (models === 1) return '1 model';
  return models === data.models.length ? `all ${models} models` : `${models} models`;
}

// One fetch per file, kept for the session; a failed one is forgotten so it can be retried.
function cached<T>(cache: Map<number, Promise<T>>, key: number, load: () => Promise<T>): Promise<T> {
  let promise = cache.get(key);
  if (!promise) {
    promise = load();
    promise.catch(() => cache.delete(key));
    cache.set(key, promise);
  }
  return promise;
}

async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.arrayBuffer();
}

const maps = new Map<number, Promise<Int16Array>>();

/** One model's word map: Int16 xyz for every word. */
export function loadMap(model: number): Promise<Int16Array> {
  const { file } = data.models[model].source;
  return cached(maps, model, async () => checkPositions(await fetchBytes(`/data/${file}`), data.words.length, file));
}

/** One model's neighbour table: ten word numbers for every word. */
export function loadNeighbourTable(model: number): Promise<Uint16Array> {
  return loadNeighbourRows(data.models[model].source, data.words.length);
}

const blocks = new Map<number, Promise<Uint16Array>>();

/** The ten nearest words of one word, in every model. */
export async function nearOf(word: number): Promise<number[][]> {
  const version = document.querySelector<HTMLMetaElement>('meta[name=research-version]')?.content ?? '';
  if (!/^[a-f0-9]{16}$/.test(version)) throw new Error('No research version');
  const block = Math.floor(word / blockSize);
  const words = data.words.length;
  const models = data.models.length;
  const table = await cached(blocks, block, async () => {
    const bytes = await fetchBytes(`/research/${version}-${block}.bin`);
    if (bytes.byteLength !== Math.min(blockSize, words - block * blockSize) * models * 20) throw new Error('Incomplete word block');
    return new Uint16Array(bytes);
  });
  const rows = unpack(table, word % blockSize, models);
  if (rows.some((row) => row.includes(word) || new Set(row).size !== 10 || row.some((i) => i >= words))) throw new Error('Invalid neighbours');
  return rows;
}

type Listener = () => void;
const listeners: Listener[] = [];
let turn = 0;

/** Calls `listener` whenever the lists for a newly selected word have arrived. */
export function onSelection(listener: Listener): void {
  listeners.push(listener);
}

/** Selects a word everywhere. `quiet` sets it without telling the listeners. */
export async function setWord(word: string, quiet = false): Promise<void> {
  const id = data.index.get(word);
  if (id === undefined) return;
  selection.word = word;
  selection.pick = null;
  const mine = ++turn;
  for (const label of all('.w-now')) label.textContent = word;
  for (const chip of all('[data-chips] button')) chip.setAttribute('aria-pressed', String(chip.textContent === word));
  try {
    const near = await nearOf(id);
    if (mine !== turn) return;
    selection.near = near;
    const first = new Map<number, number[]>();
    near.forEach((row, model) => {
      const models = first.get(row[0]);
      if (models) models.push(model);
      else first.set(row[0], [model]);
    });
    selection.groups = [...first]
      .map(([key, models]) => ({ word: key, models: models.sort((x, y) => data.models[y].size - data.models[x].size) }))
      .sort((x, y) => y.models.length - x.models.length);
    if (!quiet) for (const listener of listeners) listener();
  } catch {
    if (mine !== turn) return;
    for (const line of all('[data-say]')) line.textContent = 'That word didn’t load. Check your connection and try again.';
  }
}
