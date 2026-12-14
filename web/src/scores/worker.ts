import { choices } from '../journey';
import ladder from '../ladder.json';
import { NN } from '../validate';
import { buckets, leaders, pageLeaders, personal, type Row, remove, save, standing } from './ranking';

export interface Game {
  start: number;
  goal: number;
  models: string[];
}
export type Catalog = Record<string, Game>;
interface Statement {
  bind(...args: (string | number)[]): Statement;
}
interface Env {
  DB: {
    prepare(query: string): Statement;
    batch(statements: Statement[]): Promise<{ results: unknown[] }[]>;
  };
  LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
  ASSETS: { fetch(url: string): Promise<Response> };
  ORIGIN: string;
  SCORES_ENABLED: string;
}

const limit = 2048;
const catalog = new WeakMap<Env['ASSETS'], Catalog>();
async function asset(env: Env, path: string) {
  const res = await env.ASSETS.fetch(`https://assets.invalid/${path}`);
  if (!res.ok) throw Error('Missing score data');
  return res;
}

// Graphs have hidden words removed at build time. A mixed hop can use any of the four legal models.
export function validRoute(game: Game, route: number[], graphs: Uint16Array[]) {
  return (
    route[0] === game.start &&
    route.at(-1) === game.goal &&
    route.every((word, i) => {
      if (!i) return true;
      const prev = route[i - 1];
      return prev !== word && prev !== game.goal && graphs.some((graph) => choices(graph, prev).includes(word));
    })
  );
}

export function validName(name: unknown): name is string {
  if (name === '') return true;
  if (typeof name !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{1,15}$/.test(name)) return false;
  const compact = name.toLowerCase().replace(/[0-9_]/g, '');
  return !['admin', 'anonymous', 'moderator', 'adaptiveweights', 'you', ...ladder.hidden].includes(compact);
}

async function read(req: Request) {
  if (!req.body || Number(req.headers.get('content-length')) > limit) return;
  const reader = req.body.getReader();
  const bytes = new Uint8Array(limit);
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > limit) {
      await reader.cancel();
      return;
    }
    bytes.set(value, offset);
    offset += value.length;
  }
  return JSON.parse(new TextDecoder().decode(bytes.subarray(0, offset)));
}

async function handle(req: Request, env: Env, day: string) {
  const reply = (status: number, value: unknown = {}) =>
    Response.json(value, {
      status,
      headers: {
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': env.ORIGIN,
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  if (env.SCORES_ENABLED !== 'yes') return reply(503);
  if (!env.ORIGIN || req.headers.get('Origin') !== env.ORIGIN || new URL(req.url).pathname !== '/api/score') return reply(403);
  if (req.method === 'OPTIONS') return reply(200);
  if (req.method !== 'POST' || req.headers.get('Content-Type') !== 'application/json') return reply(400);
  if (!(await env.LIMITER.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'unknown' })).success) return reply(429);
  const body = await read(req).catch(() => null);
  if (!body || typeof body.board !== 'string') return reply(400);
  const viewing = body.action === 'view';
  const anonymous = viewing && body.key === undefined;
  if (!anonymous && (typeof body.key !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(body.key)))
    return reply(400);
  if (body.day !== day) return reply(409);
  const { board, route, name } = body;
  if (!viewing && body.action !== 'remove') {
    if (
      body.action !== 'join' ||
      !Array.isArray(route) ||
      route.length < 2 ||
      route.length > 65 ||
      !route.every((i) => Number.isInteger(i) && i >= 0 && i < 65536)
    )
      return reply(400);
    if (!validName(name)) return reply(422);
  }
  let games = catalog.get(env.ASSETS);
  if (!games) {
    games = (await (await asset(env, 'games.json')).json()) as Catalog;
    catalog.set(env.ASSETS, games);
  }
  if (!Object.hasOwn(games, board)) return reply(404);
  const game = games[board];
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([day, board, body.key])));
  const player = btoa(String.fromCharCode(...new Uint8Array(digest)));
  const sql = (query: string, ...args: (string | number)[]) => env.DB.prepare(query).bind(...args);
  if (viewing) {
    const [counts, top, own] = await env.DB.batch([
      sql(buckets, day, board),
      sql(pageLeaders, anonymous ? '' : player, day, board),
      ...(anonymous ? [] : [sql(personal, day, board, player)]),
    ]);
    const best = (own?.results[0] as Row | undefined)?.hops ?? null;
    return reply(200, standing(counts.results as { hops: number; n: number }[], top.results as (Row & { mine: number })[], best));
  }
  if (body.action === 'remove') {
    await env.DB.batch([sql(remove, day, board, player)]);
    return reply(200, { removed: true });
  }
  const graphs = await Promise.all(
    game.models.map(async (file) => {
      const graph = new Uint16Array(await (await asset(env, file)).arrayBuffer());
      if (!graph.length || graph.length % NN) throw Error('Invalid graph');
      return graph;
    }),
  );
  if (!validRoute(game, route, graphs)) return reply(400);
  const [, own, counts, top] = await env.DB.batch([
    sql(save, day, board, player, name, route.length - 1),
    sql(personal, day, board, player),
    sql(buckets, day, board),
    sql(leaders, player, day, board),
  ]);
  return reply(200, standing(counts.results as { hops: number; n: number }[], top.results as (Row & { mine: number })[], (own.results[0] as Row).hops));
}

const today = () => new Date().toISOString().slice(0, 10);
export default {
  async fetch(req: Request, env: Env) {
    try {
      return await handle(req, env, today());
    } catch {
      return new Response(null, { status: 503 });
    }
  },
  async scheduled(_: unknown, env: Env) {
    // Bounded hourly cleanup. Never charge an incoming request for yesterday's deletions.
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM scores WHERE (day,board,player) IN
      (SELECT day,board,player FROM scores WHERE day < ? ORDER BY day LIMIT 1500)`).bind(today()),
      env.DB.prepare('DELETE FROM counts WHERE day < ? AND n=0').bind(today()),
    ]);
  },
};
