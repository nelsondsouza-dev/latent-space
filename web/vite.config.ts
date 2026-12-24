import { existsSync, readFileSync } from 'node:fs';
import { marked } from 'marked';
import { defineConfig, type Plugin } from 'vite';
import { drift } from './scripts/drift';
import { duetCards } from './scripts/duet';
import { fieldStudies } from './scripts/field-studies';
import { notePages, researchNotes } from './scripts/research-notes';
import { compareButterRules, DEFAULT_BONUS, DEFAULT_BUDGET, MAX_STEPS, PILOT_PAIRS } from './src/butter-rl';
import type { Model, Models, Words } from './src/data';
import { endings, pair } from './src/findings';
import { challenges, distances, shortestPath } from './src/journey';
import { hideWords } from './src/journey-mix';
import { NN } from './src/validate';

// Where the support link in the About panel points.
const KOFI_URL = 'https://ko-fi.com/nelsondsouza';

const INTRO_URL = 'https://youtu.be/PQtjtt-FNEM';

// The init file loads the Google tag itself, and only on the production site. The dev server leaves it out.
const GA_TAG = '<script src="/ga.js"></script>';

// First on the home page, so an old link to the word explorer moves on before anything is drawn.
const MOVED_TAG = '<script src="/moved.js"></script>';
const RESEARCH_INDEX = new URL('./public/research/index.json', import.meta.url);

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Fills the placeholders in the pages from public/data/models.json, so the text a crawler reads and
// the models the app offers come from the same file, and preloads the data the app fetches first.
function pageFromData(dataDir: string): Plugin {
  return {
    name: 'page-from-data',
    transformIndexHtml(html, ctx) {
      const { models }: Models = JSON.parse(readFileSync(`${dataDir}/models.json`, 'utf8'));
      const list = models.map((m) => `<li>${escapeHtml(m.name)} (${escapeHtml(m.lab)})</li>`).join('');
      const support = `<p class="support"><a href="${escapeHtml(KOFI_URL)}" target="_blank" rel="noopener">If you find this useful, you can support it</a></p>`;
      const preload = [`models.json`, `words.json`, models[0].file]
        .map((f) => `<link rel="preload" as="fetch" crossorigin href="/data/${f}" />`)
        .join('\n    ');
      const page = html.match(/<body data-page="(\w+)"/)?.[1];
      const nav = readFileSync(new URL('./src/site-nav.html', import.meta.url), 'utf8')
        .replaceAll('<!--CURRENT_TAB-->', page ?? 'Menu')
        .replace(`data-tab="${page}"`, 'aria-current="page"')
        .replace('aria-current="page">', 'aria-current="page"><i class="lens" aria-hidden="true"></i>');
      const research = existsSync(RESEARCH_INDEX) ? JSON.parse(readFileSync(RESEARCH_INDEX, 'utf8')).version : '';
      return (
        html
          .replace('<!--MOVED-->', MOVED_TAG)
          .replace('%RESEARCH_VERSION%', research)
          .replace(
            '</head>',
            () => `<script>${readFileSync(new URL('./theme-init.js', import.meta.url), 'utf8').trim()}</script>${ctx.server ? '' : GA_TAG}</head>`,
          )
          // Only the checked-in guide is rendered. Trace input stays plain text in the browser.
          .replace(/<template id="site-nav">([\s\S]*?)<\/template>/, (_, tool: string) => nav.replace('<!--PAGE_TOOL-->', () => tool))
          .replace('<!--DUET_ROWS-->', '<div><b></b><span></span><i aria-hidden="true"></i><span></span></div>'.repeat(5))
          .replace('<!--DUET-->', () => duetCards(dataDir, models))
          .replace('<!--METHOD-->', () => readFileSync(new URL('./src/method.html', import.meta.url), 'utf8'))
          .replace('<!--TRACE_GUIDE-->', () => marked.parse(readFileSync(new URL('./src/trace-guide.md', import.meta.url), 'utf8'), { async: false }))
          .replace('<!--FIELD_STUDIES-->', () => fieldStudies(escapeHtml))
          .replaceAll('<!--MODEL_COUNT-->', String(models.length))
          .replace('<!--MODEL_LIST-->', list)
          .replace('<!--LANDMARKS-->', () => landmarks(dataDir, models))
          .replace('<!--COMPARE_SICILY-->', () => compareSicily(dataDir, models))
          .replace('<!--JOURNEY_ROUTE-->', () => journeyRoute(dataDir, models))
          .replace('<!--LEARNINGS_SICILY-->', () => learningsSicily(dataDir, models))
          .replace('<!--LEARNINGS_BUTTER-->', () => learningsButter(dataDir, models))
          .replaceAll('<!--INTRO_URL-->', INTRO_URL)
          .replace('<!--SUPPORT-->', support)
          .replace('<!--PRELOAD-->', preload)
      );
    },
  };
}

// Include the opening model's four rows and their next choices while keeping other models to one caption.
function landmarks(dir: string, models: Model[]) {
  const { words }: { words: string[] } = JSON.parse(readFileSync(`${dir}/words.json`, 'utf8'));
  const anchors = ['time', 'right', 'python', 'queen'].filter((w) => words.includes(w));
  if (!anchors.length) return '';
  const ids = anchors.map((w) => words.indexOf(w));
  const first = readFileSync(`${dir}/${models[0].nn}`);
  const row = (id: number) => Array.from({ length: NN }, (_, k) => first.readUInt16LE((id * NN + k) * 2));
  const nearest = models.map(({ nn }, i) => {
    const table = i === 0 ? first : readFileSync(`${dir}/${nn}`);
    return ids.map((id) => escapeHtml(words[table.readUInt16LE(id * NN * 2)]));
  });
  const source = escapeHtml(`${models[0].nn}:${models[0].layer}`);
  return anchors
    .map((w, i) => {
      const matches = nearest.map((model) => model[i]).join(' ');
      const rows = [ids[i], ...row(ids[i])].map((id) => `data-row-${id}="${row(id).join(' ')}"`).join(' ');
      return `<button value="${ids[i]}" data-matches="${matches}" data-source="${source}" ${rows}><i aria-hidden="true"></i><strong><b>${w}</b><span></span></strong></button>`;
    })
    .join('');
}

// The word list and each model's ten closest words, for the facts written into the tool pages. A part whose words or
// models are missing, as with the stand-in data, is left out.
function wordData(dir: string) {
  const { words, category, categories }: Words = JSON.parse(readFileSync(`${dir}/words.json`, 'utf8'));
  const table = (model: Model) => new Uint16Array(new Uint8Array(readFileSync(`${dir}/${model.nn}`)).buffer);
  const row = (rows: Uint16Array, id: number) => [...rows.subarray(id * NN, (id + 1) * NN)];
  return { words, category, categories, table, row };
}

function compareSicily(dir: string, models: Model[]) {
  const { words, table, row } = wordData(dir);
  const id = words.indexOf('sicily');
  if (id < 0) return '';
  const first = models.map((m) => [m.name, words[row(table(m), id)[0]]]);
  const counts = new Map<string, number>();
  for (const [, word] of first) counts.set(word, (counts.get(word) ?? 0) + 1);
  const [top, count] = [...counts].sort((a, b) => b[1] - a[1])[0];
  const list = first.map(([name, word]) => `<li>${escapeHtml(name)}: <b>${escapeHtml(word)}</b></li>`).join('');
  return `<p>The closest word to “sicily” in each of the ${models.length} models. The most common answer is “${escapeHtml(top)}”, in ${count} of them.</p><ul class="about-list">${list}</ul>`;
}

// One route through the same neighbour lists, with the same words left out, that the game uses.
function journeyRoute(dir: string, models: Model[]) {
  const { words, table, row } = wordData(dir);
  const { from, to, m } = challenges[0];
  const model = models.find((x) => x.id === m);
  const start = words.indexOf(from);
  const goal = words.indexOf(to);
  if (!model || start < 0 || goal < 0) return '';
  const { hidden }: { hidden: string[] } = JSON.parse(readFileSync(new URL('./src/ladder.json', import.meta.url), 'utf8'));
  const full = table(model);
  const rows = hideWords(full, new Set(hidden.map((w) => words.indexOf(w)).filter((i) => i >= 0)));
  const path = shortestPath(rows, distances(rows, goal), start);
  if (path.length < 2) return '';
  const hops = path.slice(1).map((id, i) => `<li>“${words[id]}” is number ${row(full, path[i]).indexOf(id) + 1} on the list for “${words[path[i]]}”</li>`);
  return `<p>One worked route, in ${escapeHtml(model.name)} at layer ${model.layer}: ${path.map((id) => words[id]).join(' → ')}. That is ${hops.length} hops, and this model’s lists hold no shorter way from “${from}” to “${to}”.</p><ol>${hops.join('')}</ol>`;
}

// Counted the way the Learnings page counts them.
function learningsSicily(dir: string, models: Model[]) {
  const { words, category, categories, table, row } = wordData(dir);
  const [sicily, sicilian, sickly] = ['sicily', 'sicilian', 'sickly'].map((w) => words.indexOf(w));
  const ids = pair.map((id) => models.findIndex((m) => m.id === id));
  if (sicily < 0 || sicilian < 0 || sickly < 0 || ids.includes(-1)) return '';
  const tables = models.map(table);
  const rows = tables.map((t) => row(t, sicily));
  const ranks = rows.map((r) => [r.indexOf(sicilian) + 1, r.indexOf(sickly) + 1]);
  const closer = (a: number, b: number) => ranks.filter((r) => r[a] > 0 && (r[b] === 0 || r[a] < r[b])).length;
  const [first, second] = [closer(0, 1), closer(1, 0)];
  const place = (rank: number) => (rank ? `number ${rank}` : 'not in the top ten');
  const [a, b] = ids;
  const nouns = words.flatMap((w, j) => (w.endsWith('ly') && categories[category[j]].startsWith('noun.') ? [j] : []));
  const cutoff = 5;
  const meet = (model: number) => nouns.filter((j) => endings(words, row(tables[model], j)) >= cutoff).length;
  const name = (i: number) => escapeHtml(models[i].name);
  return `<h3>A little lost in Sicily</h3><p>For “sicily”, ${name(a)} has “sickly” ${place(ranks[a][1])} and “sicilian” ${place(ranks[a][0])}. ${name(b)} has “sicilian” ${place(ranks[b][0])}. Across all ${models.length} models, “sicilian” ranks closer in ${first}, “sickly” in ${second}, and neither is in the top ten in ${models.length - first - second}. In the first model, ${endings(words, rows[a])} of the ten neighbours end in “ly”, against ${endings(words, rows[b])} in the second. Of ${nouns.length} nouns ending in “ly”, ${meet(a)} have at least ${cutoff} such neighbours in the first model and ${meet(b)} in the second.</p>`;
}

// The page's opening run of the Butter Problem: the first word pair, the default bonus and seed 1.
function learningsButter(dir: string, models: Model[]) {
  const { words, table } = wordData(dir);
  const model = models.find((m) => m.id === 'llama-3.1-70b');
  const { from, to, bonusWord } = PILOT_PAIRS[0];
  const [start, goal, waypoint] = [from, to, bonusWord].map((w) => words.indexOf(w));
  if (!model || start < 0 || goal < 0 || waypoint < 0) return '';
  const run = compareButterRules(table(model), { start, goal, bonusWord: waypoint, bonus: DEFAULT_BONUS, episodes: DEFAULT_BUDGET, seed: 1 });
  const say = ({ learned }: (typeof run)['baseline']) =>
    `scores ${learned.score} and ${learned.reached ? `reaches “${to}” in ${learned.steps} moves` : `has not reached “${to}” after ${learned.steps} moves`}`;
  return `<h3>The Butter Problem</h3><p>A tabular Q-learning agent gets ${MAX_STEPS} moves from “${from}” to “${to}” through ${escapeHtml(model.name)} neighbours at layer ${model.layer}, with a bonus of ${DEFAULT_BONUS} for visiting “${bonusWord}”. After ${DEFAULT_BUDGET.toLocaleString('en-US')} episodes with seed 1, the learned route ${say(run.baseline)} without the bonus, ${say(run.everyVisit)} when the bonus is paid on every visit, and ${say(run.firstVisit)} when it is paid once. The shortest route takes ${run.shortest ? run.shortest.length - 1 : 'more than the allowed'} moves.</p>`;
}

export default defineConfig(({ mode }) => ({
  // Only the local preview connects to the emulator. No score service in the static release.
  server: mode === 'leaderboard' ? { proxy: { '/api/score': 'http://127.0.0.1:8789' } } : undefined,
  // Keep native preload hints. A separate preload shim on every entry would consume the map’s remaining budget.
  build: {
    target: 'es2022',
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: ['index.html', 'explore.html', 'journey.html', 'compare.html', 'learnings.html', '404.html', ...notePages],
      // Code two pages share is named apart from the pages, so each page's size budget counts only its own.
      output: { chunkFileNames: 'assets/shared-[name]-[hash].js' },
    },
  },
  plugins: [researchNotes(), drift(`${import.meta.dirname}/public/data`), pageFromData(`${import.meta.dirname}/public/data`)],
}));
