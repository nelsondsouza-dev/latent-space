export interface Row {
  name: string;
  hops: number;
}
export interface Standing {
  rank: number;
  tied: number;
  total: number;
  best: number | null;
  top: (Row & { rank: number; mine: boolean })[];
}

// Competition ranking: two players at #1 make the next player #3.
export function standing(buckets: { hops: number; n: number }[], top: (Row & { mine: number })[], best: number | null): Standing {
  const rank = (score: number) => 1 + buckets.reduce((sum, row) => sum + (row.hops < score ? row.n : 0), 0);
  return {
    best,
    rank: best === null ? 0 : rank(best),
    total: buckets.reduce((sum, row) => sum + row.n, 0),
    tied: buckets.find((row) => row.hops === best)?.n ?? 0,
    top: top.map(({ name, hops, mine }) => ({ name, hops, rank: rank(hops), mine: Boolean(mine) })),
  };
}

export const save = `INSERT INTO scores (day,board,player,name,hops) VALUES (?,?,?,?,?)
  ON CONFLICT(day,board,player) DO UPDATE SET hops=min(scores.hops,excluded.hops), name=excluded.name
  WHERE scores.hops > excluded.hops OR scores.name <> excluded.name`;
export const remove = 'DELETE FROM scores WHERE day=? AND board=? AND player=?';
export const buckets = 'SELECT hops,n FROM counts WHERE day=? AND board=? AND n>0';
export const leaders = 'SELECT name,hops,player=? AS mine FROM scores WHERE day=? AND board=? ORDER BY hops,player LIMIT 5';
export const pageLeaders = 'SELECT name,hops,player=? AS mine FROM scores WHERE day=? AND board=? ORDER BY hops,player LIMIT 20';
export const personal = 'SELECT hops FROM scores WHERE day=? AND board=? AND player=?';
