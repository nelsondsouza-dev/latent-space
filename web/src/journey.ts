import { mixedDistances } from './journey-mix';
import { NN } from './validate';

// Four verified takes on each pair. Keep the rotation fixed so a UTC day has one puzzle.
const pairs: [string, string, string[]][] = [
  ['moon', 'ocean', ['mixtral-8x7b-v0.1', 'llama-3.1-8b', 'gpt2', 'mistral-nemo-base-2407']],
  ['cat', 'lion', ['deepseek-r1-distill-llama-70b', 'codellama-34b-hf', 'phi-4-reasoning', 'smollm2-1.7b']],
  ['tree', 'paper', ['deepseek-r1-distill-qwen-1.5b', 'gemma-3-27b-pt', 'mistral-small-24b-base-2501', 'gemma-2-2b']],
  ['coffee', 'sleep', ['gemma-4-31b', 'deepseek-r1-distill-qwen-32b', 'gemma-3-12b-pt', 'qwen2.5-72b']],
  ['fire', 'ice', ['phi-2', 'gpt2-xl', 'llama-3.2-1b', 'gemma-3-1b-pt']],
  ['pen', 'book', ['qwq-32b', 'llama-3.1-70b', 'mistral-7b-v0.1', 'phi-4-mini-reasoning']],
  ['desert', 'rain', ['qwen3-8b-base', 'llama-3.2-3b', 'gpt-oss-20b', 'codellama-34b-hf']],
  ['robot', 'human', ['deepseek-r1-distill-qwen-32b', 'mixtral-8x7b-v0.1', 'qwen2.5-72b', 'llama-3.1-70b']],
  ['tea', 'sugar', ['gemma-4-31b', 'qwq-32b', 'gemma-3-12b-pt', 'llama-3.1-8b']],
  ['bird', 'plane', ['llama-3.2-1b', 'gpt-oss-20b', 'mistral-small-24b-base-2501', 'phi-4-mini-reasoning']],
  ['blue', 'ocean', ['mistral-nemo-base-2407', 'mistral-7b-v0.1', 'gemma-3-1b-pt', 'deepseek-r1-distill-llama-70b']],
  ['dragon', 'castle', ['deepseek-r1-distill-qwen-1.5b', 'gpt2-xl', 'gpt2', 'gemma-3-27b-pt']],
  ['rain', 'sun', ['qwen2.5-coder-7b', 'smollm2-1.7b', 'qwen3-8b-base', 'gemma-2-2b']],
  ['apple', 'tree', ['phi-4-reasoning', 'llama-3.2-3b', 'phi-2', 'qwen2.5-coder-7b']],
  ['stone', 'diamond', ['gemma-3-27b-pt', 'mistral-nemo-base-2407', 'gpt-oss-20b', 'mixtral-8x7b-v0.1']],
  ['night', 'dream', ['gemma-2-2b', 'llama-3.1-70b', 'codellama-34b-hf', 'phi-4-reasoning']],
  ['guitar', 'voice', ['gpt2-xl', 'deepseek-r1-distill-qwen-32b', 'qwq-32b', 'mistral-small-24b-base-2501']],
  ['forest', 'city', ['qwen2.5-coder-7b', 'gemma-3-1b-pt', 'deepseek-r1-distill-qwen-1.5b', 'phi-4-mini-reasoning']],
  ['fish', 'sea', ['qwen3-8b-base', 'llama-3.1-8b', 'llama-3.2-3b', 'gemma-3-12b-pt']],
  ['cloud', 'lightning', ['deepseek-r1-distill-llama-70b', 'smollm2-1.7b', 'gpt2', 'llama-3.2-1b']],
  ['king', 'castle', ['phi-2', 'mistral-7b-v0.1', 'qwen2.5-72b', 'gemma-4-31b']],
  ['flower', 'butterfly', ['gemma-3-1b-pt', 'phi-4-reasoning', 'qwen2.5-coder-7b', 'mistral-small-24b-base-2501']],
  ['computer', 'brain', ['deepseek-r1-distill-qwen-1.5b', 'smollm2-1.7b', 'gpt2', 'gemma-4-31b']],
  ['pizza', 'cheese', ['gemma-2-2b', 'deepseek-r1-distill-llama-70b', 'llama-3.1-70b', 'mixtral-8x7b-v0.1']],
  ['boat', 'ocean', ['qwen2.5-72b', 'codellama-34b-hf', 'mistral-nemo-base-2407', 'qwen3-8b-base']],
  ['snow', 'desert', ['deepseek-r1-distill-qwen-32b', 'gpt2-xl', 'gpt-oss-20b', 'gemma-3-12b-pt']],
  ['cat', 'mouse', ['gemma-3-27b-pt', 'mistral-7b-v0.1', 'gemma-4-31b', 'deepseek-r1-distill-llama-70b']],
  ['candle', 'light', ['phi-4-mini-reasoning', 'llama-3.2-1b', 'llama-3.2-3b', 'phi-2']],
  ['morning', 'coffee', ['qwq-32b', 'llama-3.1-8b', 'deepseek-r1-distill-qwen-1.5b', 'llama-3.1-70b']],
  ['sand', 'glass', ['mistral-small-24b-base-2501', 'smollm2-1.7b', 'gpt2', 'gemma-3-27b-pt']],
  ['rain', 'rainbow', ['llama-3.2-1b', 'phi-2', 'gemma-3-1b-pt', 'mixtral-8x7b-v0.1']],
  ['moon', 'light', ['qwen2.5-coder-7b', 'mistral-7b-v0.1', 'llama-3.2-3b', 'gpt2-xl']],
  ['whale', 'ocean', ['gpt-oss-20b', 'phi-4-reasoning', 'phi-4-mini-reasoning', 'qwen2.5-72b']],
  ['green', 'forest', ['mistral-nemo-base-2407', 'llama-3.1-8b', 'codellama-34b-hf', 'gemma-3-1b-pt']],
  ['sun', 'flower', ['deepseek-r1-distill-qwen-32b', 'gemma-3-12b-pt', 'qwen3-8b-base', 'gemma-2-2b']],
  ['water', 'fire', ['gemma-2-2b', 'smollm2-1.7b', 'gemma-3-27b-pt', 'gemma-3-12b-pt']],
  ['mountain', 'snow', ['qwq-32b', 'mixtral-8x7b-v0.1', 'qwen2.5-coder-7b', 'qwen3-8b-base']],
  ['chocolate', 'milk', ['qwq-32b', 'deepseek-r1-distill-qwen-32b', 'qwen2.5-72b', 'mistral-7b-v0.1']],
  ['night', 'moon', ['gpt-oss-20b', 'phi-4-reasoning', 'phi-4-mini-reasoning', 'phi-2']],
  ['earth', 'sky', ['deepseek-r1-distill-llama-70b', 'llama-3.2-3b', 'mixtral-8x7b-v0.1', 'deepseek-r1-distill-qwen-32b']],
];

export interface Challenge {
  from: string;
  to: string;
  m: string;
}
export const challenges = pairs.flatMap(([from, to, models]) => models.map((m) => ({ from, to, m })));

export function daily(now: Date, pool: Challenge[] = challenges): Challenge {
  const day = Math.floor((now.getTime() - Date.UTC(2026, 11, 12)) / 86400000);
  const index = ((day % pool.length) + pool.length) % pool.length;
  const count = pool.length / 4;
  return pool[(index % count) * 4 + Math.floor(index / count)];
}

export function query(game: Challenge): string {
  return `?${new URLSearchParams({ ...game }).toString()}`;
}

// Links pin both endpoints and the model, even when opened on a later date.
export function resolveGame(search: string, today: Challenge, pool: Challenge[] = challenges): Challenge | undefined {
  const q = new URLSearchParams(search);
  if (!['from', 'to', 'm'].some((k) => q.has(k))) return today;
  return pool.find((g) => g.from === q.get('from') && g.to === q.get('to') && g.m === q.get('m'));
}

export function choices(rows: Uint16Array, word: number): Uint16Array {
  return rows.subarray(word * NN, (word + 1) * NN);
}

// One breadth-first search on reversed edges gives exact distances for every possible move.
// A near neighbour is not necessarily mutual. Unreachable nodes stay at -1.
export function distances(rows: Uint16Array, goal: number): Int32Array {
  return mixedDistances([rows], goal);
}

export function hint(rows: Uint16Array, dist: Int32Array, at: number): number | undefined {
  if (dist[at] <= 0) return;
  return choices(rows, at).find((i) => dist[i] === dist[at] - 1);
}

/** Follow one distance-decreasing edge at a time. Several equally short routes may exist. */
export function shortestPath(rows: Uint16Array, dist: Int32Array, start: number): number[] {
  const path = [start];
  let at = start;
  while (dist[at] > 0) {
    const next = hint(rows, dist, at);
    if (next === undefined) return [];
    path.push(next);
    at = next;
  }
  return dist[at] === 0 ? path : [];
}

/** A friend link sets a target, never a verified score or a personal record. */
export function friendTarget(search: string, shortest: number): number | null {
  const params = new URLSearchParams(search);
  const value = params.get('score');
  if (!params.has('from') || !value || !/^[1-9]\d{0,5}$/.test(value)) return null;
  return Number(value) >= shortest ? Number(value) : null;
}

export interface Progress {
  path: number[];
  hints: number[];
  best: number | null;
  /** In a mix the original model is first, followed by the other variants in challenge order. */
  mix?: { active: number; previous: number; via: number[] };
}

export function restore(raw: string | null, rows: Uint16Array | Uint16Array[], dist: Int32Array, start: number): Progress {
  const fresh: Progress = { path: [start], hints: [], best: null };
  if (Array.isArray(rows)) fresh.mix = { active: 0, previous: -1, via: [] };
  if (!raw) return fresh;
  try {
    const { path, hints, best, mix } = JSON.parse(raw);
    if (!Array.isArray(path) || path[0] !== start || !Array.isArray(hints)) return fresh;
    if (Array.isArray(rows)) {
      const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < rows.length;
      if (!valid(mix?.active) || (mix.previous !== -1 && !valid(mix.previous))) return fresh;
      if (!Array.isArray(mix.via) || mix.via.length !== path.length - 1 || !mix.via.every(valid)) return fresh;
    } else if (mix) return fresh;
    if (
      !path.every((word, i) => {
        if (i === 0) return true;
        const graph = Array.isArray(rows) ? rows[mix.via[i - 1]] : rows;
        return dist[path[i - 1]] > 0 && choices(graph, path[i - 1]).includes(word);
      })
    )
      return fresh;
    if (!hints.every((i) => Number.isInteger(i) && dist[i] > 0)) return fresh;
    if (best !== null && (!Number.isSafeInteger(best) || best < dist[start])) return fresh;
    return { path, hints, best, ...(mix ? { mix } : {}) };
  } catch {
    return fresh;
  }
}

export function invitation(game: Challenge, progress: Progress, won: boolean, url: string, shortest?: number): string {
  const { path, hints } = progress;
  const score = won
    ? `${path.length - 1} hops · ${hints.length} hint${hints.length === 1 ? '' : 's'}\nCan you ${path.length - 1 === shortest ? 'match' : 'beat'} me?`
    : 'Can you connect these words?';
  return `${game.from} → ${game.to}${progress.mix ? ' · Mixed models' : ''}\n${score}\n${url}${won ? `&score=${path.length - 1}` : ''}`;
}
