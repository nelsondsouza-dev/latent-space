import { NN } from './validate';

// Shortest hops to the goal when each move may follow any one of the given directed neighbour graphs.
// That is a breadth-first search on the reversed union of their edges. Unreachable words stay at -1.
export function mixedDistances(graphs: Uint16Array[], goal: number): Int32Array {
  const n = graphs[0].length / NN;
  const offsets = new Uint32Array(n + 1);
  for (const rows of graphs) for (const target of rows) offsets[target]++;
  for (let i = 1; i <= n; i++) offsets[i] += offsets[i - 1];
  const incoming = new Uint16Array(graphs.length * n * NN);
  for (const rows of graphs) for (let i = 0; i < rows.length; i++) incoming[--offsets[rows[i]]] = Math.floor(i / NN);
  const dist = new Int32Array(n).fill(-1);
  dist[goal] = 0;
  const queue = new Uint16Array(n);
  queue[0] = goal;
  let tail = 1;
  for (let head = 0; head < tail; head++) {
    const next = queue[head];
    for (let j = offsets[next]; j < offsets[next + 1]; j++) {
      const prev = incoming[j];
      if (dist[prev] !== -1) continue;
      dist[prev] = dist[next] + 1;
      queue[tail++] = prev;
    }
  }
  return dist;
}

// Hidden words are never offered: each one in a word's list becomes a link to the word itself. A self-link never
// shortens a route, is never a hint, and the options skip it.
export function hideWords(rows: Uint16Array, hidden: Set<number>): Uint16Array {
  const shown = rows.slice();
  for (let k = 0; k < shown.length; k++) if (hidden.has(shown[k])) shown[k] = Math.floor(k / NN);
  return shown;
}
