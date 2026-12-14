import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { leaders, save } from '../src/scores/ranking';
import worker, { validName } from '../src/scores/worker';

const origin = 'http://127.0.0.1:4481';
const headers = { Origin: origin, 'Content-Type': 'application/json' };
const today = new Date().toISOString().slice(0, 10);
const key = crypto.randomUUID();
const base = { action: 'join', day: today, key, name: '', board: 'single', route: [0, 1, 3] };
const schema = readFileSync(new URL('../scripts/scores.sql', import.meta.url), 'utf8');

function fixture() {
  const db = new Database(':memory:');
  db.exec(schema);
  const rows = new Uint16Array(40);
  rows[0] = 1;
  rows[1] = 2;
  rows[10] = 3;
  rows[20] = 1;
  const extra = new Uint16Array(40);
  extra[20] = 3;
  const state = { queries: 0, limited: false, offline: false };
  const env = {
    ORIGIN: origin,
    SCORES_ENABLED: 'yes',
    LIMITER: { limit: async () => ({ success: !state.limited }) },
    DB: {
      prepare: (sql: string) => ({ bind: (...values: (number | string)[]) => ({ sql, values }) }),
      batch: async (statements: { sql: string; values: (string | number)[] }[]) => {
        if (state.offline) throw Error('quota reached');
        state.queries += statements.length;
        return db.transaction(() => statements.map((s) => ({ results: db.query(s.sql).all(...s.values) })))();
      },
    },
    ASSETS: {
      fetch: async (url: string) => {
        if (url.endsWith('/games.json'))
          return Response.json({
            single: { start: 0, goal: 3, models: ['a'] },
            mixed: { start: 0, goal: 3, models: ['a', 'b'] },
          });
        return new Response(url.endsWith('/a') ? rows : extra);
      },
    },
  };
  const post = (fields: object = {}, opts: RequestInit = {}) =>
    worker.fetch(new Request(`${origin}/api/score`, { method: 'POST', headers, body: JSON.stringify({ ...base, ...fields }), ...opts }), env);
  const score = async (fields: object = {}) => {
    const res = await post(fields);
    expect(res.status).toBe(200);
    return await res.json();
  };
  return { score, post, state, db, env };
}

test('first, tied, improved, renamed, anonymous and withdrawn scores use the same player row', async () => {
  const { score, db } = fixture();
  const longer = { route: [0, 2, 1, 3] };
  expect(await score(longer)).toMatchObject({ rank: 1, total: 1, best: 3 });
  for (const name of ['Sky', 'Atlas']) await score({ name, key: crypto.randomUUID() });
  expect(await score(longer)).toMatchObject({ rank: 3, tied: 1, best: 3, total: 3 });
  expect(await score({ name: 'Wren' })).toMatchObject({ rank: 1, tied: 3, total: 3, best: 2 });
  const retry = await score(longer);
  expect(retry.top.find((r: { mine: boolean }) => r.mine)).toEqual({ name: '', mine: true, rank: 1, hops: 2 });
  expect(JSON.stringify(retry)).not.toContain(key);
  expect(JSON.stringify(db.query('SELECT * FROM scores').all())).not.toContain(key);
  await score({ action: 'remove', key: crypto.randomUUID() });
  expect((await score()).total).toBe(3);
  await score({ action: 'remove' });
  await score({ action: 'remove' });
  expect(await score(longer)).toMatchObject({ rank: 3, total: 3 });
});

test('rank includes people outside the five shown and uses the ordered index', async () => {
  const { score, db } = fixture();
  for (let i = 0; i < 8; i++) await score({ key: crypto.randomUUID() });
  const result = await score({ route: [0, 2, 1, 3] });
  expect(result.rank).toBe(9);
  expect(result.top.length).toBe(5);
  const plan = JSON.stringify(db.query(`EXPLAIN QUERY PLAN ${leaders}`).all('id', today, 'single'));
  expect(plan).toContain('USING INDEX leaders');
  expect(plan).not.toContain('TEMP B-TREE');
});

test('mixed journeys accept a union of edges and rank separately', async () => {
  const { score, post } = fixture();
  const route = [0, 2, 3];
  expect((await post({ route })).status).toBe(400);
  await score();
  expect(await score({ board: 'mixed', route, key: crypto.randomUUID() })).toMatchObject({ total: 1, best: 2 });
});

test('reject invalid days, keys, paths, endpoints, origin, body, type and method before querying D1', async () => {
  const { post, state } = fixture();
  for (const fields of [
    { day: 'yesterday' },
    { key: 'bad' },
    { board: '__proto__' },
    { board: 'unknown' },
    { name: 'invalid.name' },
    { action: 'other' },
    ...[[], [0, 3], [0, 0, 1, 3], [0, 1, 3, 0, 1, 3], [0, 1], [1, 3], [0, -1, 3], [0, 1.1, 3], [0, 65536, 3], Array(66).fill(0)].map((route) => ({ route })),
  ]) {
    expect((await post(fields)).status).toBeGreaterThanOrEqual(400);
  }
  for (const opts of [
    { headers: { ...headers, Origin: 'https://other.invalid' } },
    { headers: { Origin: origin } },
    { body: '{' },
    { body: ' '.repeat(2049) },
    { method: 'GET', body: null },
  ])
    expect((await post({}, opts)).ok).toBe(false);
  expect(state.queries).toBe(0);
});

test('names are optional, bounded and plain text', () => {
  for (const name of ['', 'a_9', 'WordPilot', 'A'.repeat(16)]) expect(validName(name)).toBe(true);
  for (const name of ['admin', 'You', '_bob', 'Anonymous', '123', 'name@domain', '<img>', 'a b', 'a'.repeat(17), null]) expect(validName(name)).toBe(false);
});

test('disabled service and limiter stop before D1, unavailable database fails closed', async () => {
  const { env, post, state } = fixture();
  env.SCORES_ENABLED = 'no';
  expect((await post()).status).toBe(503);
  env.SCORES_ENABLED = 'yes';
  state.limited = true;
  expect((await post()).status).toBe(429);
  expect(state.queries).toBe(0);
  state.limited = false;
  state.offline = true;
  expect((await post()).status).toBe(503);
});

test('UTC rollover excludes expired players and the scheduled purge leaves today intact', async () => {
  const { score, db, env } = fixture();
  db.query(save).run('2000-01-01', 'single', 'old', 'Old', 2);
  expect((await score()).total).toBe(1);
  await worker.scheduled(null, env);
  for (const table of ['scores', 'counts']) expect(db.query(`SELECT day FROM ${table}`).all()).toEqual([{ day: today }]);
});

test('browse without registering, then locate a saved rank beyond the first twenty', async () => {
  const { post, score, db } = fixture();
  const browse = async (id?: string) => (await post({ action: 'view', key: id, name: undefined, route: undefined })).json();
  expect(await browse()).toEqual({ best: null, rank: 0, total: 0, tied: 0, top: [] });
  expect(db.query('SELECT * FROM scores').all()).toHaveLength(0);
  await score({ route: [0, 2, 1, 3], name: 'Sky' });
  expect((await browse(key)).top[0]).toEqual({ name: 'Sky', mine: true, rank: 1, hops: 3 });
  for (let i = 0; i < 20; i++) await score({ key: crypto.randomUUID() });
  const publicPage = await browse();
  expect(publicPage.best).toBeNull();
  expect(publicPage.top).toHaveLength(20);
  expect(publicPage.top.every((item: { mine: boolean }) => !item.mine)).toBe(true);
  expect(await browse(key)).toMatchObject({ best: 3, rank: 21, total: 21 });
  expect((await post({ action: 'view', board: 'unknown', key: undefined })).status).toBe(404);
  expect((await post({ key: undefined })).status).toBe(400);
  expect((await post({ action: 'remove', key: undefined })).status).toBe(400);
});
