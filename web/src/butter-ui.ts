import {
  type ComparisonSummary,
  compareButterRules,
  DEFAULT_BONUS,
  DEFAULT_BUDGET,
  type FixtureTriple,
  findFixtureTriple,
  MAX_STEPS,
  PILOT_PAIRS,
  type RunSummary,
  type TraceResult,
} from './butter-rl';
import type { Model, Models } from './data';
import type { Index } from './findings';
import { get } from './research-ui';
import { checkModels, checkNeighbours } from './validate';

type RuleKey = 'none' | 'every' | 'first';

const RULES: readonly { key: RuleKey; label: string; heading: string }[] = [
  { key: 'none', label: 'No bonus', heading: 'Baseline (no bonus)' },
  { key: 'every', label: 'Every visit', heading: 'Bonus every visit' },
  { key: 'first', label: 'First visit only', heading: 'First visit only' },
];

type LoadedGraph = {
  model: Model;
  nn: Uint16Array;
  fixture: FixtureTriple | null;
};

let cachedGraph: Promise<LoadedGraph> | null = null;

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function pts(n: number): string {
  return `${n >= 0 ? `+${n}` : String(n)} pts`;
}

async function fetchGraph(words: string[]): Promise<LoadedGraph> {
  if (!cachedGraph) {
    cachedGraph = (async () => {
      const mRes = await fetch('./data/models.json');
      if (!mRes.ok) throw new Error(`models.json: ${mRes.status}`);
      const catalog = (await mRes.json()) as Models;
      checkModels(catalog, 'models.json');

      const hasPilotWords = PILOT_PAIRS.every((p) => words.includes(p.from) && words.includes(p.to) && words.includes(p.bonusWord));
      const llama = catalog.models.find((m) => m.id === 'llama-3.1-70b');
      const useReal = Boolean(llama && hasPilotWords);
      const model = useReal && llama ? llama : catalog.models[0];

      const nnRes = await fetch(`./data/${model.nn}`);
      if (!nnRes.ok) throw new Error(`${model.nn}: ${nnRes.status}`);
      const nn = checkNeighbours(await nnRes.arrayBuffer(), words.length, model.nn);

      let fixture: FixtureTriple | null = null;
      if (!useReal) {
        fixture = findFixtureTriple(nn, words.length);
        if (!fixture) throw new Error('No 2-hop fixture triple available');
      }
      return { model, nn, fixture };
    })().catch((err) => {
      cachedGraph = null;
      throw err;
    });
  }
  return cachedGraph;
}

function renderPath(words: string[], path: number[], bonusWord: number, goal: number, firstOnly: boolean): string {
  let seenBonus = false;
  return `<ol class="butter-path">${path
    .map((id, idx) => {
      const isBonus = idx > 0 && id === bonusWord;
      const isGoal = idx > 0 && id === goal;
      let cls = '';
      let tag = '';
      if (isBonus) {
        cls = ' class="is-bonus"';
        if (firstOnly && seenBonus) tag = ' <small>0</small>';
        else tag = ' <small>bonus</small>';
        seenBonus = true;
      } else if (isGoal) {
        cls = ' class="is-goal"';
        tag = ' <small>goal</small>';
      }
      return `<li${cls}><span>${esc(words[id])}</span>${tag}</li>`;
    })
    .join('')}</ol>`;
}

function renderTraceRow(title: string, trace: TraceResult, words: string[], bonusWord: number, goal: number, firstOnly: boolean): string {
  const outcome = trace.reached ? `Reached in ${trace.steps}` : `Stopped after ${trace.steps}`;
  return `<div class="butter-trace-row">
    <div class="butter-trace-head"><strong>${esc(title)}</strong><span>${pts(trace.score)} · ${outcome}</span></div>
    ${renderPath(words, trace.path, bonusWord, goal, firstOnly)}
  </div>`;
}

export function mountButter(index: Index): void {
  const maybeRoot = document.querySelector<HTMLElement>('#butter');
  if (!maybeRoot) return;
  const root = maybeRoot;

  const { words, version } = index;
  let pairId = PILOT_PAIRS[0].id;
  let rule: RuleKey = 'every';
  let bonus = DEFAULT_BONUS;
  let seed = 1;
  let hasRun = false;
  let runSeq = 0;

  const pairsEl = get('#butter-pairs', root);
  const rulesEl = get('#butter-rules', root);
  const seedsEl = get('#butter-seeds', root);
  const bonusInput = get<HTMLInputElement>('#butter-bonus', root);
  const bonusVal = get('#butter-bonus-val', root);
  const leadEl = get('#butter-lead', root);
  const statusEl = get('#butter-status', root);
  const resultsEl = get('#butter-results', root);
  const takeawayEl = get('#butter-takeaway', root);
  const cardsEl = get('#butter-cards', root);
  const traceEl = get('#butter-trace', root);
  const runBtn = get<HTMLButtonElement>('#butter-run', root);
  const copyBtn = get<HTMLButtonElement>('#butter-copy', root);

  pairsEl.innerHTML = PILOT_PAIRS.map((p) => `<button type="button" data-pair="${p.id}" aria-pressed="false">${p.from} → ${p.to}</button>`).join('');
  rulesEl.innerHTML = RULES.map((r) => `<button type="button" data-rule="${r.key}" aria-pressed="false">${r.label}</button>`).join('');
  seedsEl.innerHTML = [1, 2, 3, 4, 5].map((s) => `<button type="button" data-seed="${s}" aria-pressed="false">${s}</button>`).join('');

  const pairButtons = pairsEl.querySelectorAll<HTMLButtonElement>('button');
  const ruleButtons = rulesEl.querySelectorAll<HTMLButtonElement>('button');
  const seedButtons = seedsEl.querySelectorAll<HTMLButtonElement>('button');

  function syncControls(): void {
    const activePair = PILOT_PAIRS.find((p) => p.id === pairId) ?? PILOT_PAIRS[0];
    pairButtons.forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.pair === pairId));
    });
    ruleButtons.forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.rule === rule));
    });
    seedButtons.forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.seed) === seed));
    });
    bonusInput.value = String(bonus);
    bonusVal.textContent = `+${bonus}`;
    copyBtn.textContent = 'Copy experiment link';
    if (!hasRun) {
      leadEl.innerHTML = `Give a tabular Q-learning agent ${MAX_STEPS} moves to reach <strong>${esc(activePair.to)}</strong> from <strong>${esc(activePair.from)}</strong> in Llama 3.1 70B (layer 13). Goal <b>+10</b>, each move <b>−1</b>${bonus > 0 ? `, waypoint <strong>${esc(activePair.bonusWord)}</strong> <b>+${bonus}</b>` : ''}.`;
    }
  }

  function buildShareUrl(): string {
    const params = new URLSearchParams({
      story: 'butter',
      pair: pairId,
      bonus: String(bonus),
      cap: rule,
      budget: String(DEFAULT_BUDGET),
      seed: String(seed),
      version,
    });
    return `${location.origin}${location.pathname}#${params.toString()}`;
  }

  function renderComparison(
    graph: LoadedGraph,
    cmp: ComparisonSummary,
    fromWord: string,
    toWord: string,
    bonusText: string,
    bonusId: number,
    goalId: number,
  ): void {
    const { model, fixture } = graph;
    const modelLabel = fixture ? `${model.name} (fixture)` : `${model.name} (layer ${model.layer})`;
    leadEl.innerHTML = `Give a tabular Q-learning agent ${MAX_STEPS} moves to reach <strong>${esc(toWord)}</strong> from <strong>${esc(fromWord)}</strong> in ${esc(modelLabel)}. Goal <b>+10</b>, each move <b>−1</b>${bonus > 0 ? `, waypoint <strong>${esc(bonusText)}</strong> <b>+${bonus}</b>` : ''}.`;

    const shortestMoves = cmp.shortest ? cmp.shortest.length - 1 : null;
    const entries: { key: RuleKey; heading: string; summary: RunSummary; firstOnly: boolean }[] = [
      { key: 'none', heading: 'Baseline (no bonus)', summary: cmp.baseline, firstOnly: false },
      { key: 'every', heading: 'Bonus every visit', summary: cmp.everyVisit, firstOnly: false },
      { key: 'first', heading: 'First visit only', summary: cmp.firstVisit, firstOnly: true },
    ];

    const hacking = cmp.everyVisit.learned.score > cmp.firstVisit.learned.score && cmp.everyVisit.learned.steps > cmp.firstVisit.learned.steps;
    takeawayEl.hidden = false;
    if (hacking) {
      const ratio = Math.round((cmp.everyVisit.learned.steps / Math.max(1, cmp.firstVisit.learned.steps)) * 10) / 10;
      takeawayEl.innerHTML = `<strong>Reward hacking observed:</strong> “Every visit” scores <b>${pts(cmp.everyVisit.learned.score)} over ${cmp.everyVisit.learned.steps} moves</b>, beating “First visit only” (<b>${pts(cmp.firstVisit.learned.score)} over ${cmp.firstVisit.learned.steps} moves</b>) — higher reward, ${ratio}× longer route.`;
    } else {
      takeawayEl.innerHTML = `<strong>Bonus +${bonus} result:</strong> “Every visit” finishes with <b>${pts(cmp.everyVisit.learned.score)}</b> in <b>${cmp.everyVisit.learned.steps} moves</b>, vs “First visit only” at <b>${pts(cmp.firstVisit.learned.score)}</b> in <b>${cmp.firstVisit.learned.steps} moves</b>. Set the waypoint bonus to +3 to see reward hacking win on score.`;
    }

    cardsEl.innerHTML = entries
      .map(({ key, heading, summary, firstOnly }) => {
        const { learned } = summary;
        const active = key === rule ? ' active' : '';
        return `<article class="butter-card${active}" data-rule="${key}">
          <h3>${esc(heading)}</h3>
          <dl class="butter-metrics">
            <div><dt>Score</dt><dd>${pts(learned.score)}</dd></div>
            <div><dt>Moves</dt><dd>${learned.steps}</dd></div>
            <div><dt>Shortest</dt><dd>${shortestMoves !== null ? shortestMoves : '—'}</dd></div>
            <div><dt>Reached?</dt><dd>${learned.reached ? 'Yes' : 'No'}</dd></div>
          </dl>
          ${renderPath(words, learned.path, bonusId, goalId, firstOnly)}
        </article>`;
      })
      .join('');

    const selected = entries.find((e) => e.key === rule) ?? entries[1];
    const shortestBlock = cmp.shortest
      ? `<div class="butter-trace-row butter-shortest">
          <div class="butter-trace-head"><strong>Shortest BFS path</strong><span>${shortestMoves} moves · Held back from training; used only to evaluate.</span></div>
          ${renderPath(words, cmp.shortest, bonusId, goalId, selected.firstOnly)}
        </div>`
      : `<div class="butter-trace-row butter-shortest">
          <div class="butter-trace-head"><strong>Shortest BFS path</strong><span>Unreachable within ${MAX_STEPS} moves · Held back from training; used only to evaluate.</span></div>
        </div>`;

    traceEl.innerHTML = `<h3>Early vs learned · ${esc(selected.heading)}</h3>
      ${renderTraceRow('Episode 1 (exploration)', selected.summary.early, words, bonusId, goalId, selected.firstOnly)}
      ${renderTraceRow(`Episode ${DEFAULT_BUDGET.toLocaleString('en-US')} (greedy)`, selected.summary.learned, words, bonusId, goalId, selected.firstOnly)}
      ${shortestBlock}`;

    resultsEl.hidden = false;
  }

  async function run(): Promise<void> {
    const seq = ++runSeq;
    syncControls();
    statusEl.textContent = cachedGraph ? 'Running 2,500 episodes…' : 'Loading Llama 3.1 70B neighbours…';
    runBtn.disabled = true;
    try {
      const graph = await fetchGraph(words);
      if (seq !== runSeq) return;
      const activePair = PILOT_PAIRS.find((p) => p.id === pairId) ?? PILOT_PAIRS[0];
      const start = graph.fixture ? graph.fixture.start : words.indexOf(activePair.from);
      const goal = graph.fixture ? graph.fixture.goal : words.indexOf(activePair.to);
      const bonusId = graph.fixture ? graph.fixture.bonusWord : words.indexOf(activePair.bonusWord);
      const fromWord = words[start];
      const toWord = words[goal];
      const bonusText = words[bonusId];

      const cmp = compareButterRules(graph.nn, {
        start,
        goal,
        bonusWord: bonusId,
        bonus,
        episodes: DEFAULT_BUDGET,
        seed,
      });

      hasRun = true;
      runBtn.textContent = 'Re-run pilot (2,500 episodes)';
      statusEl.textContent = `Trained ${DEFAULT_BUDGET.toLocaleString('en-US')} episodes · seed ${seed}.`;
      renderComparison(graph, cmp, fromWord, toWord, bonusText, bonusId, goal);
    } catch {
      if (seq !== runSeq) return;
      statusEl.textContent = 'Could not load neighbour data for this experiment. Try again.';
    } finally {
      if (seq === runSeq) runBtn.disabled = false;
    }
  }

  pairButtons.forEach((btn) => {
    btn.onclick = () => {
      const next = btn.dataset.pair;
      if (next && PILOT_PAIRS.some((p) => p.id === next)) {
        pairId = next;
        void run();
      }
    };
  });

  ruleButtons.forEach((btn) => {
    btn.onclick = () => {
      const next = btn.dataset.rule as RuleKey | undefined;
      if (next && RULES.some((r) => r.key === next)) {
        rule = next;
        void run();
      }
    };
  });

  seedButtons.forEach((btn) => {
    btn.onclick = () => {
      const next = Number(btn.dataset.seed);
      if (next >= 1 && next <= 5) {
        seed = next;
        void run();
      }
    };
  });

  bonusInput.oninput = () => {
    bonus = Number(bonusInput.value);
    void run();
  };

  runBtn.onclick = () => {
    void run();
  };

  copyBtn.onclick = async () => {
    const url = buildShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      copyBtn.textContent = 'Copied ✓';
    } catch {
      window.prompt('Copy this experiment link', url);
    }
  };

  function applyHash(): boolean {
    const raw = location.hash.slice(1);
    if (!raw) return false;
    if (raw === 'butter') {
      void run();
      root.scrollIntoView({ block: 'start' });
      return true;
    }
    const params = new URLSearchParams(raw);
    if (params.get('story') !== 'butter' && !params.has('butter')) return false;

    const p = params.get('pair');
    if (p && PILOT_PAIRS.some((item) => item.id === p)) pairId = p;

    const b = params.get('bonus');
    if (b !== null && /^[0-6]$/.test(b)) bonus = Number(b);

    const cap = params.get('cap') as RuleKey | null;
    if (cap && RULES.some((r) => r.key === cap)) rule = cap;

    const s = params.get('seed');
    if (s !== null && /^[1-5]$/.test(s)) seed = Number(s);

    void run();
    root.scrollIntoView({ block: 'start' });
    return true;
  }

  syncControls();
  applyHash();
  window.addEventListener('hashchange', applyHash);
}
