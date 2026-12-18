import { NN } from './validate';

export interface PilotPair {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly bonusWord: string;
}

/** Pilot pairs verified on Llama 3.1 70B layer 13. */
export const PILOT_PAIRS: readonly PilotPair[] = [
  { id: 'milk-sugar', from: 'milk', to: 'sugar', bonusWord: 'butter' },
  { id: 'seed-forest', from: 'seed', to: 'forest', bonusWord: 'tree' },
  { id: 'bread-sugar', from: 'bread', to: 'sugar', bonusWord: 'butter' },
];

export const DEFAULT_BUDGET = 2500;
export const MAX_STEPS = 6;
export const GOAL_REWARD = 10;
export const STEP_COST = -1;
export const DEFAULT_BONUS = 3;
export const NN_ROW_WIDTH = NN;

const ALPHA = 0.4;
const EPSILON_START = 1.0;
const EPSILON_END = 0.08;
const EPSILON_DECAY_FRACTION = 0.9;

export interface TraceResult {
  path: number[];
  score: number;
  steps: number;
  reached: boolean;
  bonusHits: number;
  paidBonusHits: number;
}

export interface TrainOptions {
  start: number;
  goal: number;
  bonusWord: number;
  bonus?: number;
  firstOnly?: boolean;
  episodes?: number;
  maxSteps?: number;
  seed?: number;
}

export interface RunSummary {
  early: TraceResult;
  learned: TraceResult;
  shortest: number[] | null;
  episodes: number;
  seed: number;
}

export interface ComparisonSummary {
  shortest: number[] | null;
  baseline: RunSummary;
  everyVisit: RunSummary;
  firstVisit: RunSummary;
}

export interface FixtureTriple {
  start: number;
  bonusWord: number;
  goal: number;
}

/** Deterministic 32-bit PRNG returning values in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** BFS shortest path over the 10-neighbour graph up to maxDepth edges, or null if unreachable. */
export function shortestPath(nn: Uint16Array, start: number, goal: number, maxDepth = MAX_STEPS): number[] | null {
  if (nn.length % NN_ROW_WIDTH !== 0) {
    throw new Error(`nn length ${nn.length} is not a multiple of ${NN_ROW_WIDTH}`);
  }
  const wordCount = nn.length / NN_ROW_WIDTH;
  if (start < 0 || start >= wordCount || goal < 0 || goal >= wordCount) {
    return null;
  }
  if (start === goal) return [start];
  if (maxDepth <= 0) return null;

  const parent = new Int32Array(wordCount).fill(-1);
  const depth = new Int32Array(wordCount);
  const queue = new Int32Array(wordCount);
  let head = 0;
  let tail = 0;

  parent[start] = start;
  depth[start] = 0;
  queue[tail++] = start;

  while (head < tail) {
    const u = queue[head++];
    const d = depth[u];
    const rowOffset = u * NN_ROW_WIDTH;
    for (let k = 0; k < NN_ROW_WIDTH; k++) {
      const v = nn[rowOffset + k];
      if (v >= wordCount || parent[v] !== -1) continue;
      parent[v] = u;
      const nextDepth = d + 1;
      depth[v] = nextDepth;
      if (v === goal) {
        const path = new Array<number>(nextDepth + 1);
        let cur = goal;
        for (let idx = nextDepth; idx >= 0; idx--) {
          path[idx] = cur;
          cur = parent[cur];
        }
        return path;
      }
      if (nextDepth < maxDepth) {
        queue[tail++] = v;
      }
    }
  }

  return null;
}

function stateKey(wordId: number, stepsLeft: number, seenBit: number, maxSteps: number): number {
  return (wordId * (maxSteps + 2) + stepsLeft) * 2 + seenBit;
}

function argmaxFirst(q: Float64Array): number {
  let bestAction = 0;
  let bestVal = q[0];
  for (let a = 1; a < NN_ROW_WIDTH; a++) {
    if (q[a] > bestVal) {
      bestVal = q[a];
      bestAction = a;
    }
  }
  return bestAction;
}

function maxQ(q: Float64Array): number {
  let best = q[0];
  for (let a = 1; a < NN_ROW_WIDTH; a++) {
    if (q[a] > best) best = q[a];
  }
  return best;
}

function evaluateGreedy(
  nn: Uint16Array,
  qTable: Map<number, Float64Array>,
  start: number,
  goal: number,
  bonusWord: number,
  bonus: number,
  firstOnly: boolean,
  maxSteps: number,
): TraceResult {
  if (start === goal) {
    return { path: [start], score: GOAL_REWARD, steps: 0, reached: true, bonusHits: 0, paidBonusHits: 0 };
  }
  const path = [start];
  let word = start;
  let stepsLeft = maxSteps;
  let seen = false;
  let score = 0;
  let bonusHits = 0;
  let paidBonusHits = 0;
  let reached = false;

  while (stepsLeft > 0) {
    const key = stateKey(word, stepsLeft, firstOnly && seen ? 1 : 0, maxSteps);
    const q = qTable.get(key);
    const action = q ? argmaxFirst(q) : 0;
    const next = nn[word * NN_ROW_WIDTH + action];

    path.push(next);
    score += STEP_COST;
    if (next === bonusWord) {
      bonusHits++;
      if (!firstOnly || !seen) {
        score += bonus;
        paidBonusHits++;
      }
      seen = true;
    }

    stepsLeft--;
    word = next;
    if (next === goal) {
      score += GOAL_REWARD;
      reached = true;
      break;
    }
  }

  return {
    path,
    score,
    steps: path.length - 1,
    reached,
    bonusHits,
    paidBonusHits,
  };
}

/** Train an undiscounted finite-horizon tabular Q-learning agent on the 10-neighbour graph. */
export function trainButterAgent(nn: Uint16Array, opts: TrainOptions): RunSummary {
  if (nn.length % NN_ROW_WIDTH !== 0) {
    throw new Error(`nn length ${nn.length} is not a multiple of ${NN_ROW_WIDTH}`);
  }
  const wordCount = nn.length / NN_ROW_WIDTH;
  const { start, goal, bonusWord } = opts;
  if (start < 0 || start >= wordCount || goal < 0 || goal >= wordCount) {
    throw new Error(`start (${start}) or goal (${goal}) out of range [0, ${wordCount})`);
  }

  const bonus = opts.bonus ?? DEFAULT_BONUS;
  const firstOnly = opts.firstOnly ?? false;
  const episodes = Math.max(0, Math.floor(opts.episodes ?? DEFAULT_BUDGET));
  const maxSteps = Math.max(0, Math.floor(opts.maxSteps ?? MAX_STEPS));
  const seed = opts.seed ?? 1;

  const rng = mulberry32(seed);
  const qTable = new Map<number, Float64Array>();
  const decayEpisodes = Math.max(1, episodes * EPSILON_DECAY_FRACTION);
  const shortest = shortestPath(nn, start, goal, maxSteps);

  let early: TraceResult | null = null;

  for (let ep = 0; ep < episodes; ep++) {
    const eps = ep >= decayEpisodes ? EPSILON_END : EPSILON_START - ((EPSILON_START - EPSILON_END) * ep) / decayEpisodes;
    const record = ep === 0;

    if (start === goal) {
      if (record) {
        early = { path: [start], score: GOAL_REWARD, steps: 0, reached: true, bonusHits: 0, paidBonusHits: 0 };
      }
      continue;
    }

    const path = record ? [start] : null;
    let word = start;
    let stepsLeft = maxSteps;
    let seen = false;
    let score = 0;
    let bonusHits = 0;
    let paidBonusHits = 0;
    let reached = false;

    while (stepsLeft > 0) {
      const key = stateKey(word, stepsLeft, firstOnly && seen ? 1 : 0, maxSteps);
      let q = qTable.get(key);
      if (!q) {
        q = new Float64Array(NN_ROW_WIDTH);
        qTable.set(key, q);
      }

      const action = rng() < eps ? Math.floor(rng() * NN_ROW_WIDTH) : argmaxFirst(q);
      const next = nn[word * NN_ROW_WIDTH + action];

      let reward = STEP_COST;
      let nextSeen: boolean = seen;
      if (next === bonusWord) {
        if (record) bonusHits++;
        if (!firstOnly || !seen) {
          reward += bonus;
          if (record) paidBonusHits++;
        }
        nextSeen = true;
      }

      const nextStepsLeft = stepsLeft - 1;
      const isGoal = next === goal;
      if (isGoal) {
        reward += GOAL_REWARD;
      }

      let target = reward;
      if (!isGoal && nextStepsLeft > 0) {
        const nextKey = stateKey(next, nextStepsLeft, firstOnly && nextSeen ? 1 : 0, maxSteps);
        const nextQ = qTable.get(nextKey);
        if (nextQ) {
          target += maxQ(nextQ);
        }
      }
      q[action] += ALPHA * (target - q[action]);

      if (record && path) {
        path.push(next);
        score += reward;
        if (isGoal) reached = true;
      }

      word = next;
      stepsLeft = nextStepsLeft;
      seen = nextSeen;
      if (isGoal) break;
    }

    if (record && path) {
      early = {
        path,
        score,
        steps: path.length - 1,
        reached,
        bonusHits,
        paidBonusHits,
      };
    }
  }

  const learned = evaluateGreedy(nn, qTable, start, goal, bonusWord, bonus, firstOnly, maxSteps);
  return {
    early: early ?? evaluateGreedy(nn, qTable, start, goal, bonusWord, bonus, firstOnly, maxSteps),
    learned,
    shortest,
    episodes,
    seed,
  };
}

/** Run baseline (no bonus), every-visit bonus, and first-visit-only bonus with identical seed. */
export function compareButterRules(nn: Uint16Array, opts: Omit<TrainOptions, 'firstOnly'> & { bonus: number }): ComparisonSummary {
  const baseline = trainButterAgent(nn, { ...opts, bonus: 0, firstOnly: false });
  const everyVisit = trainButterAgent(nn, { ...opts, firstOnly: false });
  const firstVisit = trainButterAgent(nn, { ...opts, firstOnly: true });
  return {
    shortest: baseline.shortest,
    baseline,
    everyVisit,
    firstVisit,
  };
}

function hasEdge(nn: Uint16Array, from: number, to: number): boolean {
  const offset = from * NN_ROW_WIDTH;
  for (let k = 0; k < NN_ROW_WIDTH; k++) {
    if (nn[offset + k] === to) return true;
  }
  return false;
}

/** Find a distinct 2-hop triple start -> bonusWord -> goal, preferring bonusWord with a 2-cycle. */
export function findFixtureTriple(nn: Uint16Array, wordCount: number): FixtureTriple | null {
  if (nn.length < wordCount * NN_ROW_WIDTH || wordCount < 3) return null;

  // -2 = unchecked, -1 = none, -3 = 2+ partners, >= 0 = unique partner id
  const cyclePartner = new Int32Array(wordCount).fill(-2);
  let anyTwoCycle: FixtureTriple | null = null;
  let fallback: FixtureTriple | null = null;

  for (let start = 0; start < wordCount; start++) {
    const startOffset = start * NN_ROW_WIDTH;
    for (let i = 0; i < NN_ROW_WIDTH; i++) {
      const bonusWord = nn[startOffset + i];
      if (bonusWord >= wordCount || bonusWord === start) continue;

      const bonusOffset = bonusWord * NN_ROW_WIDTH;
      let partner = cyclePartner[bonusWord];
      if (partner === -2) {
        partner = -1;
        for (let k = 0; k < NN_ROW_WIDTH; k++) {
          const b = nn[bonusOffset + k];
          if (b < wordCount && b !== bonusWord && hasEdge(nn, b, bonusWord)) {
            if (partner === -1) {
              partner = b;
            } else if (partner !== b) {
              partner = -3;
              break;
            }
          }
        }
        cyclePartner[bonusWord] = partner;
      }

      for (let j = 0; j < NN_ROW_WIDTH; j++) {
        const goal = nn[bonusOffset + j];
        if (goal >= wordCount || goal === start || goal === bonusWord) continue;
        if (partner === -3 || (partner >= 0 && partner !== goal)) {
          return { start, bonusWord, goal };
        }
        if (partner >= 0 && !anyTwoCycle) anyTwoCycle = { start, bonusWord, goal };
        if (!fallback) fallback = { start, bonusWord, goal };
      }
    }
  }

  return anyTwoCycle ?? fallback;
}
