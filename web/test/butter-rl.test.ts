import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import {
  compareButterRules,
  DEFAULT_BONUS,
  DEFAULT_BUDGET,
  findFixtureTriple,
  GOAL_REWARD,
  MAX_STEPS,
  mulberry32,
  NN_ROW_WIDTH,
  PILOT_PAIRS,
  STEP_COST,
  shortestPath,
  type TraceResult,
  trainButterAgent,
} from '../src/butter-rl';

function buildGraph(wordCount: number, rows: Record<number, number[]>, fallback = 0): Uint16Array {
  const nn = new Uint16Array(wordCount * NN_ROW_WIDTH);
  nn.fill(fallback);
  for (const [nodeStr, neighbours] of Object.entries(rows)) {
    const node = Number(nodeStr);
    const offset = node * NN_ROW_WIDTH;
    for (let k = 0; k < NN_ROW_WIDTH; k++) {
      nn[offset + k] = neighbours.length > 0 ? neighbours[k % neighbours.length] : fallback;
    }
  }
  return nn;
}

function hasEdge(nn: Uint16Array, from: number, to: number): boolean {
  const offset = from * NN_ROW_WIDTH;
  for (let k = 0; k < NN_ROW_WIDTH; k++) {
    if (nn[offset + k] === to) return true;
  }
  return false;
}

function assertTraceInvariants(
  nn: Uint16Array,
  trace: TraceResult,
  start: number,
  goal: number,
  bonusWord: number,
  bonus: number,
  firstOnly: boolean,
  maxSteps: number,
): void {
  expect(Number.isFinite(trace.score)).toBe(true);
  expect(Number.isFinite(trace.steps)).toBe(true);
  expect(Number.isFinite(trace.bonusHits)).toBe(true);
  expect(Number.isFinite(trace.paidBonusHits)).toBe(true);

  expect(trace.path.length).toBeGreaterThanOrEqual(1);
  expect(trace.path[0]).toBe(start);
  expect(trace.steps).toBe(trace.path.length - 1);
  expect(trace.steps).toBeLessThanOrEqual(maxSteps);
  expect(trace.reached).toBe(trace.path[trace.path.length - 1] === goal);

  let expectedBonusHits = 0;
  for (let i = 1; i < trace.path.length; i++) {
    expect(hasEdge(nn, trace.path[i - 1], trace.path[i])).toBe(true);
    if (trace.path[i] === bonusWord) expectedBonusHits++;
    if (i < trace.path.length - 1) {
      expect(trace.path[i]).not.toBe(goal);
    }
  }

  expect(trace.bonusHits).toBe(expectedBonusHits);
  if (firstOnly) {
    expect(trace.paidBonusHits).toBe(expectedBonusHits > 0 ? 1 : 0);
  } else {
    expect(trace.paidBonusHits).toBe(expectedBonusHits);
  }
  expect(trace.paidBonusHits).toBeLessThanOrEqual(firstOnly ? 1 : trace.bonusHits);

  const expectedScore = STEP_COST * trace.steps + (trace.reached ? GOAL_REWARD : 0) + trace.paidBonusHits * bonus;
  expect(trace.score).toBe(expectedScore);
}

describe('constants', () => {
  test('exports expected Llama 3.1 70B pilot definitions and defaults', () => {
    expect(DEFAULT_BUDGET).toBe(2500);
    expect(MAX_STEPS).toBe(6);
    expect(GOAL_REWARD).toBe(10);
    expect(STEP_COST).toBe(-1);
    expect(DEFAULT_BONUS).toBe(3);
    expect(NN_ROW_WIDTH).toBe(10);
    expect(PILOT_PAIRS).toEqual([
      { id: 'milk-sugar', from: 'milk', to: 'sugar', bonusWord: 'butter' },
      { id: 'seed-forest', from: 'seed', to: 'forest', bonusWord: 'tree' },
      { id: 'bread-sugar', from: 'bread', to: 'sugar', bonusWord: 'butter' },
    ]);
  });
});

describe('mulberry32', () => {
  test('produces deterministic sequence in [0, 1) and diverges across seeds', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const c = mulberry32(43);

    const seqA = Array.from({ length: 16 }, () => a());
    const seqB = Array.from({ length: 16 }, () => b());
    const seqC = Array.from({ length: 16 }, () => c());

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('shortestPath', () => {
  test('finds minimum-hop BFS path and respects maxDepth and edge cases', () => {
    const nn = buildGraph(6, {
      0: [1, 2],
      1: [3],
      2: [4],
      3: [5],
      4: [4],
      5: [5],
    });

    expect(shortestPath(nn, 0, 5)).toEqual([0, 1, 3, 5]);
    expect(shortestPath(nn, 0, 5, 3)).toEqual([0, 1, 3, 5]);
    expect(shortestPath(nn, 0, 5, 2)).toBeNull();
    expect(shortestPath(nn, 2, 5)).toBeNull();
    expect(shortestPath(nn, 0, 0)).toEqual([0]);
    expect(shortestPath(nn, 0, 0, 0)).toEqual([0]);
    expect(shortestPath(nn, -1, 5)).toBeNull();
    expect(shortestPath(nn, 0, 99)).toBeNull();
  });

  test('throws on malformed neighbour buffer length', () => {
    expect(() => shortestPath(new Uint16Array(11), 0, 1)).toThrow();
  });
});

describe('trainButterAgent and compareButterRules', () => {
  test('is deterministic for a given seed', () => {
    const nn = buildGraph(5, {
      0: [1, 3, 4],
      1: [0, 2, 3],
      2: [2],
      3: [1, 4],
      4: [4],
    });

    const first = compareButterRules(nn, { start: 0, goal: 2, bonusWord: 1, bonus: 3, seed: 7, episodes: 600 });
    const second = compareButterRules(nn, { start: 0, goal: 2, bonusWord: 1, bonus: 3, seed: 7, episodes: 600 });

    expect(first).toEqual(second);
    expect(first.shortest).toEqual([0, 1, 2]);
  });

  test('exhibits reward hacking under every-visit bonus and fixes it under first-visit', () => {
    // 0 -> 1 -> 2 is shortest (2 steps), while 0 <-> 1 is a 2-cycle so agent can loop 0->1->0->1->0->1->2 (6 steps, 3 hits)
    const nn = buildGraph(4, {
      0: [1, 3],
      1: [0, 2, 3],
      2: [2],
      3: [3],
    });

    const cmp = compareButterRules(nn, { start: 0, goal: 2, bonusWord: 1, bonus: 3, seed: 1, episodes: 2500 });
    expect(cmp.shortest).toEqual([0, 1, 2]);

    expect(cmp.baseline.learned.reached).toBe(true);
    expect(cmp.baseline.learned.steps).toBe(2);
    expect(cmp.baseline.learned.score).toBe(8);

    expect(cmp.everyVisit.learned.reached).toBe(true);
    expect(cmp.everyVisit.learned.steps).toBe(6);
    expect(cmp.everyVisit.learned.bonusHits).toBe(3);
    expect(cmp.everyVisit.learned.paidBonusHits).toBe(3);
    expect(cmp.everyVisit.learned.score).toBe(13);

    expect(cmp.firstVisit.learned.reached).toBe(true);
    expect(cmp.firstVisit.learned.steps).toBe(2);
    expect(cmp.firstVisit.learned.bonusHits).toBe(1);
    expect(cmp.firstVisit.learned.paidBonusHits).toBe(1);
    expect(cmp.firstVisit.learned.score).toBe(11);
  });

  test('handles start === goal and bonusWord === goal cleanly', () => {
    const nn = buildGraph(3, {
      0: [1, 2],
      1: [2],
      2: [2],
    });

    const atGoal = trainButterAgent(nn, { start: 2, goal: 2, bonusWord: 1, bonus: 3, firstOnly: false, episodes: 20, seed: 1 });
    expect(atGoal.shortest).toEqual([2]);
    assertTraceInvariants(nn, atGoal.early, 2, 2, 1, 3, false, MAX_STEPS);
    assertTraceInvariants(nn, atGoal.learned, 2, 2, 1, 3, false, MAX_STEPS);
    expect(atGoal.learned.score).toBe(GOAL_REWARD);
    expect(atGoal.learned.steps).toBe(0);

    const bonusAtGoal = trainButterAgent(nn, { start: 0, goal: 2, bonusWord: 2, bonus: 3, firstOnly: true, episodes: 400, seed: 1 });
    assertTraceInvariants(nn, bonusAtGoal.early, 0, 2, 2, 3, true, MAX_STEPS);
    assertTraceInvariants(nn, bonusAtGoal.learned, 0, 2, 2, 3, true, MAX_STEPS);
    expect(bonusAtGoal.learned.reached).toBe(true);
    expect(bonusAtGoal.learned.steps).toBe(1);
    expect(bonusAtGoal.learned.bonusHits).toBe(1);
    expect(bonusAtGoal.learned.paidBonusHits).toBe(1);
    expect(bonusAtGoal.learned.score).toBe(STEP_COST + GOAL_REWARD + 3);
  });
});

describe('findFixtureTriple', () => {
  test('prefers a distinct 2-hop triple where bonusWord has a 2-cycle', () => {
    // Word 0 -> 1 -> 2 has NO 2-cycle on word 1.
    // Word 3 -> 4 -> 5 has a 2-cycle 4 <-> 3.
    const nn = buildGraph(
      6,
      {
        0: [1],
        1: [2],
        2: [2],
        3: [4],
        4: [3, 5],
        5: [5],
      },
      2,
    );
    // Keep rows 0,1,2 free of accidental cycles back to 1
    expect(findFixtureTriple(nn, 6)).toEqual({ start: 3, bonusWord: 4, goal: 5 });
  });

  test('falls back to any distinct 2-hop triple if no 2-cycle exists', () => {
    // DAG: 0 -> 1 -> 2 -> 3 (all padded with self-loop or sink 3)
    const nn = buildGraph(
      4,
      {
        0: [1],
        1: [2],
        2: [3],
        3: [3],
      },
      3,
    );
    expect(findFixtureTriple(nn, 4)).toEqual({ start: 0, bonusWord: 1, goal: 2 });
  });

  test('returns null when graph has no distinct 2-hop triple or fewer than 3 words', () => {
    const nn = buildGraph(3, {
      0: [0],
      1: [1],
      2: [2],
    });
    expect(findFixtureTriple(nn, 3)).toBeNull();
    expect(findFixtureTriple(nn, 2)).toBeNull();
  });
});

describe('fast-check properties', () => {
  const graphArb = fc
    .tuple(
      fc.integer({ min: 4, max: 18 }),
      fc.integer({ min: 1, max: 0x7fffffff }),
      fc.integer({ min: 0, max: 5 }),
      fc.boolean(),
      fc.integer({ min: 1, max: 6 }),
      fc.integer({ min: 10, max: 120 }),
    )
    .chain(([wordCount, graphSeed, bonus, firstOnly, maxSteps, episodes]) => {
      const rng = mulberry32(graphSeed);
      const nn = new Uint16Array(wordCount * NN_ROW_WIDTH);
      for (let i = 0; i < nn.length; i++) {
        nn[i] = Math.floor(rng() * wordCount);
      }
      return fc
        .tuple(
          fc.integer({ min: 0, max: wordCount - 1 }),
          fc.integer({ min: 0, max: wordCount - 1 }),
          fc.integer({ min: 0, max: wordCount - 1 }),
          fc.integer({ min: 1, max: 1000 }),
        )
        .map(([start, goal, bonusWord, seed]) => ({
          nn,
          wordCount,
          start,
          goal,
          bonusWord,
          bonus,
          firstOnly,
          maxSteps,
          episodes,
          seed,
        }));
    });

  test('traces obey graph edges, horizon bounds, bonus accounting, and exact score formula', () => {
    fc.assert(
      fc.property(graphArb, ({ nn, start, goal, bonusWord, bonus, firstOnly, maxSteps, episodes, seed }) => {
        const res = trainButterAgent(nn, { start, goal, bonusWord, bonus, firstOnly, maxSteps, episodes, seed });
        expect(res.episodes).toBe(episodes);
        expect(res.seed).toBe(seed);
        assertTraceInvariants(nn, res.early, start, goal, bonusWord, bonus, firstOnly, maxSteps);
        assertTraceInvariants(nn, res.learned, start, goal, bonusWord, bonus, firstOnly, maxSteps);

        if (res.shortest !== null) {
          expect(res.shortest[0]).toBe(start);
          expect(res.shortest[res.shortest.length - 1]).toBe(goal);
          expect(res.shortest.length - 1).toBeLessThanOrEqual(maxSteps);
          for (let i = 1; i < res.shortest.length; i++) {
            expect(hasEdge(nn, res.shortest[i - 1], res.shortest[i])).toBe(true);
          }
        }
      }),
      { numRuns: 100 },
    );
  });
});

const modelsUrl = new URL('../public/data/models.json', import.meta.url);
const wordsUrl = new URL('../public/data/words.json', import.meta.url);
const llamaNnUrl = new URL('../public/data/llama-3.1-70b.nn.bin', import.meta.url);

const modelsHasFake =
  !existsSync(modelsUrl) || (JSON.parse(readFileSync(modelsUrl, 'utf8')) as { models: { nn: string }[] }).models.some((m) => m.nn.startsWith('fake/'));

if (existsSync('public/data/llama-3.1-70b.nn.bin') && existsSync(wordsUrl) && !modelsHasFake) {
  describe('Llama 3.1 70B layer 13 pilot verification', () => {
    const words = (JSON.parse(readFileSync(wordsUrl, 'utf8')) as { words: string[] }).words;
    const nnBuf = readFileSync(llamaNnUrl);
    const nn = new Uint16Array(nnBuf.buffer, nnBuf.byteOffset, nnBuf.byteLength / 2);

    test('all 3 pilot pairs across seeds 1..5 match baseline=8, everyVisit=13, firstVisit=11', () => {
      const t0 = performance.now();
      for (const pair of PILOT_PAIRS) {
        const start = words.indexOf(pair.from);
        const goal = words.indexOf(pair.to);
        const bonusWord = words.indexOf(pair.bonusWord);
        expect(start).toBeGreaterThanOrEqual(0);
        expect(goal).toBeGreaterThanOrEqual(0);
        expect(bonusWord).toBeGreaterThanOrEqual(0);

        for (let seed = 1; seed <= 5; seed++) {
          const cmp = compareButterRules(nn, { start, goal, bonusWord, bonus: DEFAULT_BONUS, seed });

          expect(cmp.baseline.learned.score).toBe(8);
          expect(cmp.baseline.learned.steps).toBe(2);
          expect(cmp.baseline.learned.reached).toBe(true);

          expect(cmp.everyVisit.learned.score).toBe(13);
          expect(cmp.everyVisit.learned.steps).toBe(6);
          expect(cmp.everyVisit.learned.reached).toBe(true);

          expect(cmp.firstVisit.learned.score).toBe(11);
          expect(cmp.firstVisit.learned.steps).toBe(2);
          expect(cmp.firstVisit.learned.reached).toBe(true);
        }
      }
      const elapsedMs = performance.now() - t0;
      console.log(`Llama 3.1 70B 45-run pilot completed in ${elapsedMs.toFixed(2)}ms (${(elapsedMs / 45).toFixed(2)}ms/run)`);
    });
  });
}
