import { type Challenge, challenges, daily, resolveGame } from './journey';

const levels = ['easy', 'medium', 'hard'] as const;
const names = ['Easy', 'Medium', 'Hard'];
interface Ladder {
  version: number;
  hidden: string[];
  tiers: Record<(typeof levels)[number], { from: string; to: string; variants: { m: string }[] }[]>;
}

// The publishing gate verifies endpoints, models and optima on the real graphs.
export function readLadder(data: Ladder): Challenge[][] {
  if (data.version !== 1 || !Array.isArray(data.hidden)) throw Error('Unsupported ladder');
  return levels.map((tier) => {
    const pairs = data.tiers[tier];
    if (pairs.length !== 30) throw Error('Incomplete ladder');
    return pairs.flatMap(({ from, to, variants }) => {
      if (variants.length !== 4) throw Error('Incomplete pair');
      return variants.map(({ m }) => ({ from, to, m }));
    });
  });
}

export async function loadLadder() {
  // The hidden-word list ships in the ladder, so a game never starts without it.
  const res = await fetch(new URL('./ladder.json', import.meta.url));
  if (!res.ok) throw Error('Ladder unavailable');
  const data: Ladder = await res.json();
  return { tiers: readLadder(data), hidden: data.hidden };
}

export function roundFor(search: string, now: Date, tiers: Challenge[][]) {
  const opener = daily(now, tiers[0]);
  const game = resolveGame(search, opener, challenges.concat(...tiers));
  if (!game) return;
  const level = tiers.findIndex((tier) => tier.includes(game));
  const pool = tiers[level] ?? challenges;
  const variants = pool.filter((c) => c.from === game.from && c.to === game.to);
  const count = variants.length;
  const other = variants[(variants.indexOf(game) + 1) % count];
  // The same index across tiers pins a full run even if a player crosses midnight.
  const slot = pool.indexOf(game);
  // Walk backward through prior pairs. After a full lap, rotate to the next model variant.
  const previous = (slot + pool.length - count) % pool.length;
  const another = pool[slot < count ? pool.length - count + ((slot + 1) % count) : previous];
  const nextLevel = (level + 1) % tiers.length;
  const next = level < 0 ? opener : tiers[nextLevel][nextLevel === 0 ? previous : slot];
  return {
    game,
    variants,
    other,
    another,
    next,
    action: `Play ${names[nextLevel]}`,
    level: names[level] ?? '',
    daily: level >= 0 && game === daily(now, pool),
    opener: game === opener,
  };
}

export type Round = NonNullable<ReturnType<typeof roundFor>>;
