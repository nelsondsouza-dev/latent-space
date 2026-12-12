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
  try {
    const res = await fetch(new URL('./ladder.json', import.meta.url));
    if (res.ok) {
      const data: Ladder = await res.json();
      return { tiers: readLadder(data), hidden: data.hidden };
    }
  } catch {
    // Older links can still play from the built-in list.
  }
  return { tiers: [], hidden: [] };
}

export function roundFor(search: string, now: Date, tiers: Challenge[][]) {
  const opener = tiers.length ? daily(now, tiers[0]) : challenges[0];
  const game = resolveGame(search, opener, challenges.concat(...tiers));
  if (!game) return;
  const level = tiers.findIndex((tier) => tier.includes(game));
  const pool = tiers[level] ?? challenges;
  const variants = pool.filter((c) => c.from === game.from && c.to === game.to);
  const other = variants[(variants.indexOf(game) + 1) % variants.length];
  const alternatives = pool.filter((c) => c.from !== game.from);
  const another = alternatives[Math.floor(Math.random() * alternatives.length)];
  // The same index across tiers pins a full run even if a player crosses midnight.
  const slot = pool.indexOf(game);
  const next = level < 0 ? (tiers.length ? opener : another) : (tiers[level + 1]?.[slot] ?? tiers[0][(slot + pool.length - 4) % pool.length]);
  return {
    game,
    variants,
    other,
    another,
    next,
    action: !tiers.length ? 'Next pair' : level === 2 ? 'Another Easy' : `Play ${names[level + 1]}`,
    level: names[level] ?? '',
    daily: level >= 0 && game === daily(now, pool),
    opener: game === opener && tiers.length > 0,
  };
}

export type Round = NonNullable<ReturnType<typeof roundFor>>;
