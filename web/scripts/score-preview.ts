// Build a disposable, local-only Worker. Never put the database or its bindings in the site artifact.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Models, Words } from '../src/data';
import { challenges, query } from '../src/journey';
import { hideWords } from '../src/journey-mix';
import ladder from '../src/ladder.json';
import { readLadder } from '../src/round';
import type { Catalog } from '../src/scores/worker';
import { checkNeighbours } from '../src/validate';

const dir = mkdtempSync(join(tmpdir(), 'journey-local-'));
const root = new URL('../public/data/', import.meta.url);
const { words }: Words = JSON.parse(readFileSync(new URL('words.json', root), 'utf8'));
const { models }: Models = JSON.parse(readFileSync(new URL('models.json', root), 'utf8'));
const hidden = new Set(ladder.hidden.map((w) => words.indexOf(w)));
const games: Catalog = {};
const pool = [...challenges, ...readLadder(ladder).flat()];
mkdirSync(join(dir, 'graphs'));
for (const model of models) {
  if (!/^[a-zA-Z0-9._-]+\.nn\.bin$/.test(model.nn)) throw Error('Invalid graph filename');
  const buffer = await Bun.file(new URL(model.nn, root)).arrayBuffer();
  const rows = hideWords(checkNeighbours(buffer, words.length, model.nn), hidden);
  writeFileSync(join(dir, 'graphs', model.nn), new Uint8Array(rows.buffer));
}
for (const game of pool) {
  const start = words.indexOf(game.from),
    goal = words.indexOf(game.to);
  const variants = pool.filter((g) => g.from === game.from && g.to === game.to);
  const file = (m: string) => {
    const model = models.find((item) => item.id === m);
    if (!model) throw Error('Unknown model');
    return model.nn;
  };
  if (start < 0 || goal < 0 || variants.length !== 4) throw Error('Missing puzzle');
  games[query(game)] = { start, goal, models: [file(game.m)] };
  games[`?${new URLSearchParams({ from: game.from, to: game.to, mix: '1' })}`] = { start, goal, models: variants.map((g) => file(g.m)) };
}
writeFileSync(join(dir, 'graphs/games.json'), JSON.stringify(games));
const build = await Bun.build({ entrypoints: [new URL('../src/scores/worker.ts', import.meta.url).pathname], outdir: dir, target: 'browser' });
if (!build.success) throw new AggregateError(build.logs);
writeFileSync(
  join(dir, 'wrangler.json'),
  JSON.stringify({
    name: 'journey-local',
    main: 'worker.js',
    compatibility_date: '2026-10-01',
    workers_dev: false,
    preview_urls: false,
    assets: { directory: 'graphs', binding: 'ASSETS', run_worker_first: true },
    vars: { ORIGIN: 'http://127.0.0.1:4481', SCORES_ENABLED: 'yes' },
    d1_databases: [{ binding: 'DB', database_name: 'journey-local', database_id: 'local' }],
    ratelimits: [{ name: 'LIMITER', namespace_id: '1001', simple: { limit: 20, period: 60 } }],
    triggers: { crons: ['10 * * * *'] },
  }),
);
console.log(dir);
