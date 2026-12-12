// Run with "bun scripts/check-journeys.ts" on the real build, before publishing.
import { readFileSync } from 'node:fs';
import type { Models, Words } from '../src/data';
import { challenges, choices, distances, hint } from '../src/journey';
import { hideWords } from '../src/journey-mix';
import { checkNeighbours, NN } from '../src/validate';

const dir = new URL('../public/data/', import.meta.url);
const { words }: Words = JSON.parse(readFileSync(new URL('words.json', dir), 'utf8'));
const { models }: Models = JSON.parse(readFileSync(new URL('models.json', dir), 'utf8'));
const hidden = new Set<number>(
  (JSON.parse(readFileSync(new URL('../src/ladder.json', import.meta.url), 'utf8')).hidden as string[]).map((w) => words.indexOf(w)).filter((i) => i >= 0),
);
const lengths = new Map<number, number>();
let count = 0;
for (const model of models) {
  const games = challenges.filter((c) => c.m === model.id);
  const rows = hideWords(checkNeighbours(await Bun.file(new URL(model.nn, dir)).arrayBuffer(), words.length, model.nn), hidden);
  // The filter must not strand a word that had ten real options.
  for (let i = 0; i < words.length; i++)
    if (!hidden.has(i) && choices(rows, i).every((w) => w === i)) throw new Error(`${model.id}: ${words[i]} has no options left`);
  rows.forEach((w, k) => {
    if (hidden.has(w) && w !== Math.floor(k / NN)) throw new Error(`${model.id}: ${words[Math.floor(k / NN)]} still offers ${words[w]}`);
  });
  for (const game of games) {
    const start = words.indexOf(game.from),
      goal = words.indexOf(game.to);
    if (start < 0 || goal < 0 || hidden.has(start) || hidden.has(goal)) throw new Error(JSON.stringify(game));
    const d = distances(rows, goal);
    if (d[start] < 3 || d[start] > 5) throw new Error(JSON.stringify(game));
    let at = start;
    for (let step = 0; step < d[start]; step++) {
      const next = hint(rows, d, at);
      if (next === undefined || !choices(rows, at).includes(next)) throw new Error(JSON.stringify(game));
      if (hidden.has(next)) throw new Error(JSON.stringify(game));
      at = next;
    }
    if (at !== goal) throw new Error(JSON.stringify(game));
    lengths.set(d[start], (lengths.get(d[start]) ?? 0) + 1);
    count++;
  }
}
if (count !== challenges.length) throw new Error('Missing challenge models');
console.log(`Verified ${count} journeys. Shortest paths by hop count`, Object.fromEntries(lengths));
