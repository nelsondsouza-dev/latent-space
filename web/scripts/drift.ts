import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import type { Models, Words } from '../src/data';
import { NN } from '../src/validate';

// Words that mean something else in the second model, with the two models that show it best.
const PAIRS = [
  ['sicily', 'llama-3.1-70b', 'gpt2', 'An island, or just a sound'],
  ['sage', 'llama-3.2-3b', 'gpt2', 'A herb, or a wise person'],
  ['turkey', 'deepseek-r1-distill-qwen-1.5b', 'gpt2', 'A country, or a bird'],
  ['polish', 'qwen2.5-72b', 'gpt2', 'A people, or a shine'],
  ['genesis', 'llama-3.2-3b', 'deepseek-r1-distill-qwen-1.5b', 'A book, or a beginning'],
  ['beatles', 'gpt-oss-20b', 'gpt2', 'A band, or a rhyme'],
] as const;

// For each pair: the words whose ten closest words are completely different in the two models. The chosen word must be one of
// them, so a new data edition that breaks the claim breaks the build. `ids` holds the gaps between word numbers to stay small.
export function driftPairs(dataDir: string) {
  const { words }: Words = JSON.parse(readFileSync(`${dataDir}/words.json`, 'utf8'));
  const { models }: Models = JSON.parse(readFileSync(`${dataDir}/models.json`, 'utf8'));
  const table = (model: number) => {
    const bytes = readFileSync(`${dataDir}/${models[model].nn}`);
    return new Uint16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  };
  const row = (rows: Uint16Array, word: number) => [...rows.subarray(word * NN, (word + 1) * NN)];
  return PAIRS.flatMap(([word, first, second, say]) => {
    const w = words.indexOf(word);
    const a = models.findIndex((m) => m.id === first);
    const b = models.findIndex((m) => m.id === second);
    if (w < 0 || a < 0 || b < 0) return [];
    const [from, to] = [table(a), table(b)];
    const moved = words.flatMap((_, id) => {
      const before = new Set(row(from, id));
      return row(to, id).some((k) => before.has(k)) ? [] : [id];
    });
    if (!moved.includes(w)) throw new Error(`“${word}” keeps a neighbour between ${first} and ${second}: choose another pair`);
    const ids = moved.map((id, i) => id - (moved[i - 1] ?? 0));
    return [{ w, a, b, say, na: row(from, w).slice(0, 5), nb: row(to, w).slice(0, 5), n: moved.length, ids }];
  });
}

export function drift(dataDir: string): Plugin {
  return {
    name: 'drift',
    resolveId: (id) => (id === 'virtual:drift' ? '\0drift' : undefined),
    load: (id) => (id === '\0drift' ? `export default JSON.parse(${JSON.stringify(JSON.stringify(driftPairs(dataDir)))});` : undefined),
  };
}
