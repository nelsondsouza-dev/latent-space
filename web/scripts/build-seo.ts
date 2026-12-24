import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import notes from '../research-notes/notes.json';
import { formatParams, type Model, type Models, type Words } from '../src/data';
import { checkModels, checkNeighbours, checkWords, NN } from '../src/validate';
import { type Atlas, questionPages } from './questions';
import { notePath, noteUrls } from './research-notes';
import { AUTHOR, esc, renderPage, SITE, writeOut } from './seo-page';

function argValue(flag: string, fallback: string): string {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const DATA_DIR = argValue('--data-dir', 'public/data');
const DIST_DIR = argValue('--out-dir', 'dist');

const CURATED_WORDS = [
  'sicily',
  'cat',
  'bank',
  'water',
  'milk',
  'sugar',
  'king',
  'queen',
  'python',
  'java',
  'freedom',
  'justice',
  'love',
  'war',
  'home',
  'fire',
  'dream',
  'time',
  'space',
  'money',
  'music',
  'doctor',
  'apple',
  'bat',
  'mercury',
  'light',
  'shadow',
  'winter',
  'ocean',
  'mountain',
  'code',
  'truth',
  'power',
  'river',
  'forest',
  'bridge',
  'gold',
  'blood',
  'stone',
  'star',
];

const MODEL_BENCHMARK_WORDS = ['sicily', 'cat', 'bank', 'water', 'python'];
const COMPARE_BENCHMARK_WORDS = ['sicily', 'cat', 'bank', 'python', 'freedom'];

const FLAGSHIP_PAIRS: Array<[string, string, string]> = [
  // Top parameter peers & cross-family flagships
  ['qwen2.5-72b', 'llama-3.1-70b', '70B-class base models'],
  ['deepseek-r1-distill-llama-70b', 'llama-3.1-70b', 'Reasoning distill vs base'],
  ['deepseek-r1-distill-llama-70b', 'gemma-3-27b-pt', 'Learnings default comparison'],
  ['qwen2.5-72b', 'mixtral-8x7b-v0.1', 'Dense 72B vs sparse MoE 8x7B'],
  ['llama-3.1-70b', 'gemma-4-31b', 'Large open-weight base peers'],
  // 24B-34B peers & reasoning/code comparisons
  ['deepseek-r1-distill-qwen-32b', 'qwq-32b', '32B reasoning peers'],
  ['gemma-4-31b', 'qwq-32b', 'Base vs reasoning at 32B'],
  ['gemma-4-31b', 'gemma-3-27b-pt', 'Gemma 4 vs Gemma 3'],
  ['gemma-3-27b-pt', 'mistral-small-24b-base-2501', '24B-27B open-weight peers'],
  ['codellama-34b-hf', 'llama-3.1-70b', 'Code vs general Llama'],
  ['codellama-34b-hf', 'llama-3.1-8b', 'CodeLlama-34B vs Llama-3.1-8B'],
  ['gpt-oss-20b', 'mistral-small-24b-base-2501', '20B reasoning vs 24B base'],
  // 12B-14B & reasoning vs base
  ['phi-4-reasoning', 'mistral-nemo-base-2407', '14B reasoning vs 12B base'],
  ['gemma-3-12b-pt', 'mistral-nemo-base-2407', '12B base peers'],
  ['gemma-3-27b-pt', 'gemma-3-12b-pt', 'Same-family Gemma 3 scale'],
  // 7B-8B peers & code vs base
  ['llama-3.1-8b', 'qwen3-8b-base', '8B open-weight peers'],
  ['llama-3.1-8b', 'mistral-7b-v0.1', 'Classic 7B-8B base peers'],
  ['qwen2.5-coder-7b', 'qwen3-8b-base', 'Code vs base in Qwen'],
  ['qwen2.5-coder-7b', 'llama-3.1-8b', '7B code vs 8B general'],
  ['qwen2.5-coder-7b', 'codellama-34b-hf', 'Small vs large code models'],
  // Big vs small within same family
  ['llama-3.1-70b', 'llama-3.1-8b', 'Same-family Llama 3.1 scale'],
  ['llama-3.1-8b', 'llama-3.2-3b', 'Llama 8B vs 3B'],
  ['llama-3.2-3b', 'llama-3.2-1b', 'Llama 3.2 3B vs 1B'],
  ['gemma-3-12b-pt', 'gemma-3-1b-pt', 'Gemma 3 12B vs 1B'],
  ['qwen2.5-72b', 'qwen3-8b-base', 'Qwen 72B vs 8B'],
  ['mistral-small-24b-base-2501', 'mistral-7b-v0.1', 'Mistral 24B vs 7B'],
  ['mixtral-8x7b-v0.1', 'mistral-7b-v0.1', 'Mixtral 8x7B MoE vs Mistral 7B'],
  // 1B-4B & historical GPT-2 comparisons
  ['phi-4-mini-reasoning', 'phi-2', 'Phi-4 reasoning vs Phi-2'],
  ['gemma-2-2b', 'phi-2', '2B-class small models'],
  ['deepseek-r1-distill-qwen-1.5b', 'smollm2-1.7b', '1.5B reasoning vs 1.7B base'],
  ['gpt2-xl', 'gpt2', 'GPT-2 XL vs GPT-2 base'],
  ['gemma-3-1b-pt', 'gpt2-xl', 'Modern 1B vs GPT-2 XL'],
];

const enc = (s: string) => esc(encodeURIComponent(s));
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
const catLabel = (c: string) => c.replace('.', ' · ');
// The first wording that fits the limit, so a long name gets a shorter tail.
const fit = (max: number, ...options: string[]) => options.find((s) => s.length <= max) ?? options[options.length - 1];
const CKA_GLOSS = 'a 0 to 100% score for how alike two maps are';

const json = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;

const catalog = json<Models>(`${DATA_DIR}/models.json`);
const vocab = json<Words>(`${DATA_DIR}/words.json`);
checkModels(catalog, `${DATA_DIR}/models.json`);
checkWords(vocab, `${DATA_DIR}/words.json`);

const models = catalog.models;
const words = vocab.words;
const wordToId = new Map<string, number>();
for (let i = 0; i < words.length; i++) wordToId.set(words[i], i);

const fake = models.every((m) => m.nn.startsWith('fake/'));
const modelIdx = new Map(models.map((m, i) => [m.id, i]));

// Clear previously generated SEO hub directories inside dist/ so stale outputs never linger.
for (const dir of ['models', 'words', 'compare', 'questions']) {
  rmSync(join(DIST_DIR, dir), { recursive: true, force: true });
}

// Load uint16 [N, NN] neighbour tables for every model.
const nnTables: Uint16Array[] = models.map((m) => {
  const buf = readFileSync(join(DATA_DIR, m.nn));
  return checkNeighbours(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, words.length, m.nn);
});

const getRow = (mIndex: number, wIndex: number): number[] => {
  const tbl = nnTables[mIndex];
  const off = wIndex * NN;
  const row: number[] = [];
  for (let k = 0; k < NN; k++) row.push(tbl[off + k]);
  return row;
};

const countOverlap = (a: number[], b: number[]): number => {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (b.includes(a[i])) n++;
  return n;
};

const rankedPeers = (i: number) =>
  models
    .map((m, j) => ({
      index: j,
      model: m,
      cka: catalog.similarity[i][j],
      shared: catalog.shared_neighbours[i][j],
    }))
    .filter((p) => p.index !== i)
    .sort((a, b) => b.cka - a.cka || b.shared - a.shared);

// Build deduplicated flagship matchups when running on real data.
interface Matchup {
  slug: string;
  aIdx: number;
  bIdx: number;
  a: Model;
  b: Model;
  angle: string;
}

const matchups: Matchup[] = [];
if (!fake) {
  const seenPairs = new Set<string>();
  for (const [idA, idB, angle] of FLAGSHIP_PAIRS) {
    const aIdx = modelIdx.get(idA);
    const bIdx = modelIdx.get(idB);
    if (aIdx === undefined || bIdx === undefined || aIdx === bIdx) continue;
    const key = aIdx < bIdx ? `${aIdx}:${bIdx}` : `${bIdx}:${aIdx}`;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);
    matchups.push({
      slug: `${idA}-vs-${idB}`,
      aIdx,
      bIdx,
      a: models[aIdx],
      b: models[bIdx],
      angle,
    });
  }
}

const matchupByModel = new Map<string, Matchup>();
for (const mu of matchups) {
  if (!matchupByModel.has(mu.a.id)) matchupByModel.set(mu.a.id, mu);
  if (!matchupByModel.has(mu.b.id)) matchupByModel.set(mu.b.id, mu);
}

// Determine words to generate dedicated /words/<word>/ pages for (real data) and benchmark samples.
const curatedWordIds = fake
  ? []
  : CURATED_WORDS.filter((w) => {
      if (!wordToId.has(w)) throw new Error(`Curated word missing from words.json: ${w}`);
      return true;
    });
const curatedSet = new Set(curatedWordIds);

const modelBenchmarkWords = fake
  ? words.slice(0, 5)
  : MODEL_BENCHMARK_WORDS.filter((w) => {
      if (!wordToId.has(w)) throw new Error(`Benchmark word missing: ${w}`);
      return true;
    });

const compareBenchmarkWords = fake
  ? words.slice(0, 5)
  : COMPARE_BENCHMARK_WORDS.filter((w) => {
      if (!wordToId.has(w)) throw new Error(`Compare benchmark word missing: ${w}`);
      return true;
    });

// Global CKA stats for models/index.html.
let bestPair = { a: models[0], b: models[1], cka: catalog.similarity[0][1], shared: catalog.shared_neighbours[0][1] };
let worstPair = { a: models[0], b: models[1], cka: catalog.similarity[0][1], shared: catalog.shared_neighbours[0][1] };
for (let i = 0; i < models.length; i++) {
  for (let j = i + 1; j < models.length; j++) {
    const cka = catalog.similarity[i][j];
    const shared = catalog.shared_neighbours[i][j];
    if (cka > bestPair.cka) bestPair = { a: models[i], b: models[j], cka, shared };
    if (cka < worstPair.cka) worstPair = { a: models[i], b: models[j], cka, shared };
  }
}

const sitemapUrls: string[] = [
  `${SITE}/`,
  `${SITE}/explore`,
  `${SITE}/journey`,
  `${SITE}/compare`,
  `${SITE}/learnings`,
  ...noteUrls,
  `${SITE}/models/`,
  `${SITE}/words/`,
];

// 1. Generate /models/index.html
{
  const families = Array.from(new Set(models.map((m) => m.family)));
  const familySections = families
    .map((fam) => {
      const group = models
        .map((m, i) => ({ m, i }))
        .filter(({ m }) => m.family === fam)
        .sort((x, y) => y.m.params - x.m.params);
      const rows = group
        .map(({ m, i }) => {
          const peers = rankedPeers(i);
          const top = peers[0];
          const mu = matchupByModel.get(m.id);
          const cmpHref = mu ? `/compare/${encodeURIComponent(mu.slug)}/` : `/compare#m=${encodeURIComponent(m.id)}&vs=${encodeURIComponent(top.model.id)}`;
          const cmpLabel = mu ? `${mu.a.id === m.id ? mu.b.name : mu.a.name} matchup` : `Compare vs ${top.model.name}`;
          return `<tr>
            <td><a href="/models/${enc(m.id)}/"><strong>${esc(m.name)}</strong></a><div class="meta">${esc(m.lab)}</div></td>
            <td><span class="pill">${esc(m.kind)}</span></td>
            <td class="num">${esc(formatParams(m.params))}</td>
            <td class="num">Layer ${m.layer}</td>
            <td><a href="/models/${enc(top.model.id)}/">${esc(top.model.name)}</a> <span class="meta">(${pct(top.cka)} CKA)</span></td>
            <td><a href="/explore?m=${enc(m.id)}">Map</a> · <a href="${esc(cmpHref)}">${esc(cmpLabel)}</a></td>
          </tr>`;
        })
        .join('');
      return `<h2>${esc(fam)} family (${group.length} ${group.length === 1 ? 'model' : 'models'})</h2>
      <div class="table-wrap"><table>
        <thead><tr><th>Model</th><th>Kind</th><th class="num">Parameters</th><th class="num">Layer</th><th>Closest CKA peer</th><th>Explore</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>`;
    })
    .join('');

  const featuredMatchupsHtml = matchups.length
    ? `<h2>Head-to-head comparisons</h2>
      <ul class="chips">${matchups.map((mu) => `<li><a href="/compare/${enc(mu.slug)}/">${esc(mu.a.name)} vs ${esc(mu.b.name)}</a></li>`).join('')}</ul>`
    : '';

  const body = `
    <h1>All ${models.length} open-weight language models in Latent Space</h1>
    <div class="answer">
      <p>This list has <strong>${models.length} open-weight language models</strong>, compared by how each places <strong>${words.length.toLocaleString('en-US')}</strong> English words. The most alike pair is <strong>${esc(bestPair.a.name)}</strong> and <strong>${esc(bestPair.b.name)}</strong> at <strong>${pct(bestPair.cka)}</strong> linear CKA (${CKA_GLOSS}), and the least alike is <strong>${esc(worstPair.a.name)}</strong> and <strong>${esc(worstPair.b.name)}</strong> at <strong>${pct(worstPair.cka)}</strong>.</p>
    </div>
    <div class="kpis">
      <div class="kpi"><small>Models indexed</small><strong>${models.length}</strong></div>
      <div class="kpi"><small>English vocabulary</small><strong>${words.length.toLocaleString('en-US')}</strong></div>
      <div class="kpi"><small>Model families</small><strong>${families.length}</strong></div>
      <div class="kpi"><small>Top CKA pair</small><strong>${pct(bestPair.cka)}</strong></div>
    </div>
    <div class="actions">
      <a class="btn primary" href="/explore">Open 3D Latent Space Map</a>
      <a class="btn" href="/words/">Browse ${curatedWordIds.length || words.length} words</a>
      <a class="btn" href="/compare">Interactive Compare</a>
    </div>
    ${familySections}
    ${featuredMatchupsHtml}
  `;

  writeOut(
    DIST_DIR,
    'models/index.html',
    renderPage({
      title: `Open-weight models list: ${models.length} language models compared`,
      description: `A list of ${models.length} open-weight language models with lab, size and kind, and how alike they place ${words.length.toLocaleString('en-US')} English words.`,
      canonical: `${SITE}/models/`,
      current: 'models',
      pageType: 'CollectionPage',
      breadcrumbs: [
        { name: 'Latent Space', href: '/explore' },
        { name: 'Models', href: '/models/' },
      ],
      jsonLd: [
        {
          '@type': 'ItemList',
          name: `All ${models.length} open-weight language models in Latent Space`,
          numberOfItems: models.length,
          itemListElement: models.map((m, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: m.name,
            url: `${SITE}/models/${encodeURIComponent(m.id)}/`,
          })),
        },
      ],
      body,
    }),
  );
}

// 2. Generate /models/<id>/index.html
for (let i = 0; i < models.length; i++) {
  const m = models[i];
  const peers = rankedPeers(i);
  const closest = peers[0];
  const closest3 = peers.slice(0, 3);
  const furthest2 = peers.slice(-2).reverse();
  const meanShared = peers.reduce((acc, p) => acc + p.shared, 0) / Math.max(1, peers.length);
  const paramsLabel = formatParams(m.params);

  const furthest = peers[peers.length - 1];
  const own = matchups.filter((mu) => mu.a.id === m.id || mu.b.id === m.id);
  const ownList = own.length
    ? `<h2>Head-to-head comparisons</h2>
    <ul class="chips">${own.map((mu) => `<li><a href="/compare/${enc(mu.slug)}/">${esc(mu.a.name)} vs ${esc(mu.b.name)}</a></li>`).join('')}</ul>`
    : '';
  const article = /^(8|11|18)\D/.test(paramsLabel) ? 'an' : 'a';

  // Pick a cross-family rival if available, or flagship matchup, or second closest peer.
  const flagship = matchupByModel.get(m.id);
  const rival = flagship ? (flagship.a.id === m.id ? flagship.b : flagship.a) : (peers.find((p) => p.model.family !== m.family)?.model ?? closest.model);

  const peerRows = [...closest3.map((p) => ({ ...p, tag: 'Closest' })), ...furthest2.map((p) => ({ ...p, tag: 'Furthest' }))]
    .map((p) => {
      const directMu = matchups.find((mu) => (mu.a.id === m.id && mu.b.id === p.model.id) || (mu.b.id === m.id && mu.a.id === p.model.id));
      const cmpHref = directMu
        ? `/compare/${encodeURIComponent(directMu.slug)}/`
        : `/compare#m=${encodeURIComponent(m.id)}&vs=${encodeURIComponent(p.model.id)}`;
      return `<tr>
        <td><span class="pill">${p.tag}</span></td>
        <td><a href="/models/${enc(p.model.id)}/"><strong>${esc(p.model.name)}</strong></a><div class="meta">${esc(p.model.lab)} · ${esc(formatParams(p.model.params))} · ${esc(p.model.kind)}</div></td>
        <td class="num">${pct(p.cka)}</td>
        <td class="num">${pct(p.shared)}</td>
        <td><a href="${esc(cmpHref)}">Compare</a></td>
      </tr>`;
    })
    .join('');

  const wordRows = modelBenchmarkWords
    .map((w) => {
      const wid = wordToId.get(w) ?? 0;
      const rowA = getRow(i, wid);
      const rowB = getRow(closest.index, wid);
      const overlap = countOverlap(rowA, rowB);
      const wordHref = curatedSet.has(w) ? `/words/${encodeURIComponent(w)}/` : `/explore?m=${encodeURIComponent(m.id)}&w=${encodeURIComponent(w)}`;
      const cat = vocab.categories[vocab.category[wid]];
      return `<tr>
        <td><a href="${esc(wordHref)}"><strong>${esc(w)}</strong></a><div class="meta">${esc(catLabel(cat))}</div></td>
        <td><strong>${esc(words[rowA[0]])}</strong>, ${rowA
          .slice(1, 5)
          .map((id) => esc(words[id]))
          .join(', ')}</td>
        <td>${esc(words[rowB[0]])}</td>
        <td class="num">${overlap}/10</td>
        <td><a href="/explore?m=${enc(m.id)}&amp;w=${enc(w)}">Map</a> · <a href="/compare#w=${enc(w)}&amp;m=${enc(m.id)}&amp;vs=${enc(closest.model.id)}">Live</a></td>
      </tr>`;
    })
    .join('');

  const sampledLayersNote = m.depth
    ? `Sampled depth layers available in the explorer: ${m.depth.layers.join(', ')}.`
    : 'Published at its default WordNet-aligned layer.';

  const canonical = `${SITE}/models/${encodeURIComponent(m.id)}/`;
  sitemapUrls.push(canonical);

  const body = `
    <h1>${esc(m.name)}</h1>
    <div class="answer">
      <p><strong>${esc(m.name)}</strong> is ${article} ${esc(paramsLabel)}-parameter ${esc(m.kind)} language model from ${esc(m.lab)}. Of ${models.length} open-weight models compared on ${words.length.toLocaleString('en-US')} English words, the most like it is <a href="/models/${enc(closest.model.id)}/"><strong>${esc(closest.model.name)}</strong></a> at <strong>${pct(closest.cka)}</strong> linear CKA (${CKA_GLOSS}), with <strong>${pct(closest.shared)}</strong> of each word’s 10 closest words shared on average, and the least like it is <a href="/models/${enc(furthest.model.id)}/"><strong>${esc(furthest.model.name)}</strong></a> at <strong>${pct(furthest.cka)}</strong>.</p>
      <p>Its words are read at layer ${m.layer}. ${esc(sampledLayersNote)}</p>
    </div>
    <div class="kpis">
      <div class="kpi"><small>Parameters</small><strong>${esc(paramsLabel)}</strong></div>
      <div class="kpi"><small>Lab / Family</small><strong>${esc(m.lab)} · ${esc(m.family)}</strong></div>
      <div class="kpi"><small>Model Kind</small><strong>${esc(cap(m.kind))}</strong></div>
      <div class="kpi"><small>Published Layer</small><strong>Layer ${m.layer}</strong></div>
      <div class="kpi"><small>Mean Peer Overlap</small><strong>${pct(meanShared)}</strong></div>
    </div>
    <div class="actions">
      <a class="btn primary" href="/explore?m=${enc(m.id)}">Open ${esc(m.name)} in 3D Map</a>
      <a class="btn" href="/compare#m=${enc(m.id)}&amp;vs=${enc(rival.id)}">Compare vs ${esc(rival.name)}</a>
    </div>
    <h2>${esc(m.name)} ${words.length.toLocaleString('en-US')}-word embeddings: closest and furthest models</h2>
    <p>Linear CKA measures global geometric alignment across all ${words.length.toLocaleString('en-US')} word embeddings; shared neighbours measures the mean overlap of each word’s 10 closest words.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Rank</th><th>Peer model</th><th class="num">Linear CKA</th><th class="num">Shared neighbours</th><th>Side-by-side</th></tr></thead>
      <tbody>${peerRows}</tbody>
    </table></div>
    <h2>Nearest neighbours on benchmark words</h2>
    <p>Top 5 nearest words in ${esc(m.name)} (Layer ${m.layer}) compared against ${esc(closest.model.name)} under the prompt “The word is …”.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Word</th><th>${esc(m.name)} top 5</th><th>${esc(closest.model.name)} #1</th><th class="num">Top-10 overlap</th><th>Inspect</th></tr></thead>
      <tbody>${wordRows}</tbody>
    </table></div>
    ${ownList}
  `;

  writeOut(
    DIST_DIR,
    `models/${m.id}/index.html`,
    renderPage({
      title: fit(
        60,
        `${m.name} word embeddings: closest words and models`,
        `${m.name} word embeddings: closest words`,
        `${m.name} embeddings: closest words`,
        `${m.name} word embeddings`,
        m.name,
      ),
      description: fit(
        160,
        `Closest words and models for ${m.name} (${paramsLabel}, ${m.lab}) on ${words.length.toLocaleString('en-US')} English words. Most alike: ${closest.model.name}, ${pct(closest.cka)} CKA.`,
        `Closest words and models for ${m.name} on ${words.length.toLocaleString('en-US')} English words. Most alike: ${closest.model.name}, ${pct(closest.cka)} CKA.`,
      ),
      canonical,
      current: 'models',
      breadcrumbs: [
        { name: 'Latent Space', href: '/explore' },
        { name: 'Models', href: '/models/' },
        { name: m.name, href: `/models/${encodeURIComponent(m.id)}/` },
      ],
      jsonLd: [
        {
          '@type': 'Dataset',
          name: `${m.name} ${words.length.toLocaleString('en-US')}-word embeddings`,
          description: `Layer ${m.layer} hidden-state nearest neighbours and 3D AlignedUMAP coordinates for ${m.name} across ${words.length.toLocaleString('en-US')} English words.`,
          url: canonical,
          license: 'https://creativecommons.org/licenses/by-sa/4.0/',
          creator: AUTHOR,
          isAccessibleForFree: true,
          isPartOf: { '@id': `${SITE}/#dataset` },
        },
      ],
      body,
    }),
  );
}

// 3. Generate /compare/<a-vs-b>/index.html (~30 flagship matchups when !fake)
for (const mu of matchups) {
  const { a, b, aIdx, bIdx, slug } = mu;
  const cka = catalog.similarity[aIdx][bIdx];
  const shared = catalog.shared_neighbours[aIdx][bIdx];

  let rank1Matches = 0;
  let zeroOverlap = 0;
  let highOverlap = 0;
  const candidates: Array<{ wid: number; word: string; cat: string; overlap: number; rowA: number[]; rowB: number[] }> = [];

  for (let wid = 0; wid < words.length; wid++) {
    const rowA = getRow(aIdx, wid);
    const rowB = getRow(bIdx, wid);
    if (rowA[0] === rowB[0]) rank1Matches++;
    const ov = countOverlap(rowA, rowB);
    if (ov === 0) zeroOverlap++;
    if (ov >= 7) highOverlap++;
    const w = words[wid];
    if (ov <= 2 && w.length >= 4 && w.length <= 10) {
      candidates.push({ wid, word: w, cat: vocab.categories[vocab.category[wid]], overlap: ov, rowA, rowB });
    }
  }

  // Prefer 0-overlap words spread across distinct WordNet categories for high-signal examples.
  candidates.sort((x, y) => x.overlap - y.overlap || x.word.length - y.word.length || x.wid - y.wid);
  const picked: typeof candidates = [];
  const usedCats = new Set<string>();
  for (const c of candidates) {
    if (picked.length >= 10) break;
    if (!usedCats.has(c.cat)) {
      usedCats.add(c.cat);
      picked.push(c);
    }
  }
  for (const c of candidates) {
    if (picked.length >= 10) break;
    if (!picked.includes(c)) picked.push(c);
  }

  const disagreeRows = picked
    .map((c) => {
      const wordHref = curatedSet.has(c.word)
        ? `/words/${encodeURIComponent(c.word)}/`
        : `/compare#w=${encodeURIComponent(c.word)}&m=${encodeURIComponent(a.id)}&vs=${encodeURIComponent(b.id)}`;
      return `<tr>
        <td><a href="${esc(wordHref)}"><strong>${esc(c.word)}</strong></a><div class="meta">${esc(catLabel(c.cat))}</div></td>
        <td><strong>${esc(words[c.rowA[0]])}</strong>, ${esc(words[c.rowA[1]])}, ${esc(words[c.rowA[2]])}</td>
        <td><strong>${esc(words[c.rowB[0]])}</strong>, ${esc(words[c.rowB[1]])}, ${esc(words[c.rowB[2]])}</td>
        <td class="num">${c.overlap}/10</td>
        <td><a href="/compare#w=${enc(c.word)}&amp;m=${enc(a.id)}&amp;vs=${enc(b.id)}">Replay</a></td>
      </tr>`;
    })
    .join('');

  const benchmarkBlocks = compareBenchmarkWords
    .map((w) => {
      const wid = wordToId.get(w) ?? 0;
      const rowA = getRow(aIdx, wid);
      const rowB = getRow(bIdx, wid);
      const setA = new Set(rowA);
      const setB = new Set(rowB);
      const ov = countOverlap(rowA, rowB);
      const trs = Array.from({ length: NN }, (_, rank) => {
        const wa = words[rowA[rank]];
        const wb = words[rowB[rank]];
        const clsA = setB.has(rowA[rank]) ? ' class="match"' : '';
        const clsB = setA.has(rowB[rank]) ? ' class="match"' : '';
        return `<tr><td class="num">#${rank + 1}</td><td${clsA}>${esc(wa)}</td><td${clsB}>${esc(wb)}</td></tr>`;
      }).join('');
      const wordLink = curatedSet.has(w) ? `<a href="/words/${enc(w)}/">${esc(w)}</a>` : esc(w);
      return `<h3>“${wordLink}” — ${ov}/10 shared neighbours (${rowA[0] === rowB[0] ? 'same #1' : `split #1: ${esc(words[rowA[0]])} vs ${esc(words[rowB[0]])}`})</h3>
      <div class="table-wrap"><table>
        <thead><tr><th class="num">Rank</th><th>${esc(a.name)} (Layer ${a.layer})</th><th>${esc(b.name)} (Layer ${b.layer})</th></tr></thead>
        <tbody>${trs}</tbody>
      </table></div>`;
    })
    .join('');

  const canonical = `${SITE}/compare/${encodeURIComponent(slug)}/`;
  sitemapUrls.push(canonical);

  const body = `
    <h1>${esc(a.name)} vs ${esc(b.name)}</h1>
    <div class="answer">
      <p>Across <strong>${words.length.toLocaleString('en-US')}</strong> English words, <a href="/models/${enc(a.id)}/"><strong>${esc(a.name)}</strong></a> and <a href="/models/${enc(b.id)}/"><strong>${esc(b.name)}</strong></a> score <strong>${pct(cka)}</strong> on linear CKA (${CKA_GLOSS}) and share <strong>${pct(shared)}</strong> of each word’s 10 closest words on average. These two of the ${models.length} open-weight models mapped here pick the same closest word for <strong>${rank1Matches.toLocaleString('en-US')}</strong> words (${pct(rank1Matches / words.length)}) and have none of their 10 closest words in common for <strong>${zeroOverlap.toLocaleString('en-US')}</strong>.</p>
    </div>
    <div class="kpis">
      <div class="kpi"><small>Linear CKA</small><strong>${pct(cka)} (${cka.toFixed(4)})</strong></div>
      <div class="kpi"><small>Shared Neighbours</small><strong>${pct(shared)}</strong></div>
      <div class="kpi"><small>Exact #1 Agreement</small><strong>${pct(rank1Matches / words.length)}</strong></div>
      <div class="kpi"><small>Zero-Overlap Words</small><strong>${zeroOverlap.toLocaleString('en-US')}</strong></div>
      <div class="kpi"><small>High-Overlap (&ge;7/10)</small><strong>${highOverlap.toLocaleString('en-US')}</strong></div>
    </div>
    <div class="actions">
      <a class="btn primary" href="/compare#w=sicily&amp;m=${enc(a.id)}&amp;vs=${enc(b.id)}">Open live comparison</a>
      <a class="btn" href="/explore?m=${enc(a.id)}&amp;vs=${enc(b.id)}">Compare on 3D Map</a>
      <a class="btn" href="/models/${enc(a.id)}/">${esc(a.name)} profile</a>
      <a class="btn" href="/models/${enc(b.id)}/">${esc(b.name)} profile</a>
    </div>
    <h2>Top disagreeing words across the ${words.length.toLocaleString('en-US')}-word vocabulary</h2>
    <p>Words where ${esc(a.name)} and ${esc(b.name)} share the fewest top-10 nearest neighbours, sampled across distinct WordNet categories.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Word</th><th>${esc(a.name)} top 3</th><th>${esc(b.name)} top 3</th><th class="num">Overlap</th><th>Replay</th></tr></thead>
      <tbody>${disagreeRows}</tbody>
    </table></div>
    <h2>Side-by-side 10 nearest neighbours on benchmark words</h2>
    <p>Words highlighted in green appear in both models’ top 10 lists.</p>
    ${benchmarkBlocks}
  `;

  writeOut(
    DIST_DIR,
    `compare/${slug}/index.html`,
    renderPage({
      title: fit(
        60,
        `${a.name} vs ${b.name}: word embeddings compared`,
        `${a.name} vs ${b.name}: embeddings compared`,
        `${a.name} vs ${b.name}: compared`,
        `${a.name} vs ${b.name}`,
      ),
      description: fit(
        160,
        `${a.name} vs ${b.name} on ${words.length.toLocaleString('en-US')} English words: ${pct(cka)} linear CKA, ${pct(shared)} of closest words shared, ${zeroOverlap.toLocaleString('en-US')} words with none in common.`,
        `${a.name} vs ${b.name} on ${words.length.toLocaleString('en-US')} English words: ${pct(cka)} linear CKA, ${pct(shared)} of closest words shared.`,
      ),
      canonical,
      current: 'compare',
      breadcrumbs: [
        { name: 'Latent Space', href: '/explore' },
        { name: 'Compare', href: '/compare' },
        { name: `${a.name} vs ${b.name}`, href: `/compare/${slug}/` },
      ],
      jsonLd: [],
      body,
    }),
  );
}

// 4. Generate /words/<word>/index.html (curated 40 words when !fake) and /words/index.html
interface WordSummary {
  word: string;
  wid: number;
  category: string;
  top1Word: string;
  top1Count: number;
  distinctTop1: number;
  outlier?: { name: string; top1: string };
}

const wordSummaries: WordSummary[] = [];

for (const w of curatedWordIds) {
  const wid = wordToId.get(w) ?? 0;
  const cat = vocab.categories[vocab.category[wid]];
  const altSenses = vocab.senses[wid].map((s) => vocab.categories[s]);

  const rowsByModel = models.map((_, i) => getRow(i, wid));
  const rank1Votes = new Map<number, { count: number; modelIndices: number[] }>();
  const top10Stats = new Map<number, { count: number; rankSum: number; firstCount: number }>();

  for (let i = 0; i < models.length; i++) {
    const row = rowsByModel[i];
    const first = row[0];
    const v = rank1Votes.get(first) ?? { count: 0, modelIndices: [] };
    v.count++;
    v.modelIndices.push(i);
    rank1Votes.set(first, v);

    for (let rank = 0; rank < row.length; rank++) {
      const target = row[rank];
      const st = top10Stats.get(target) ?? { count: 0, rankSum: 0, firstCount: 0 };
      st.count++;
      st.rankSum += rank + 1;
      if (rank === 0) st.firstCount++;
      top10Stats.set(target, st);
    }
  }

  const sortedRank1 = [...rank1Votes.entries()].sort((a, b) => b[1].count - a[1].count || a[0] - b[0]);
  const top1WinnerId = sortedRank1[0][0];
  const top1WinnerCount = sortedRank1[0][1].count;

  const consensusTop10 = [...top10Stats.entries()].sort((a, b) => b[1].count - a[1].count || a[1].rankSum - b[1].rankSum || a[0] - b[0]).slice(0, 10);
  const consensusSet = new Set(consensusTop10.map(([id]) => id));

  const modelOutlierScores = models
    .map((m, i) => {
      const row = rowsByModel[i];
      const consensusOverlap = row.filter((id) => consensusSet.has(id)).length;
      const top1VoteCount = rank1Votes.get(row[0])?.count ?? 0;
      return { m, i, row, consensusOverlap, top1VoteCount };
    })
    .sort((a, b) => a.top1VoteCount - b.top1VoteCount || a.consensusOverlap - b.consensusOverlap || b.m.params - a.m.params);

  // No outlier when every model picks the same first word.
  const outlierList = modelOutlierScores.filter((x) => x.row[0] !== top1WinnerId).slice(0, 4);
  const topOutlier = outlierList.at(0);

  wordSummaries.push({
    word: w,
    wid,
    category: cat,
    top1Word: words[top1WinnerId],
    top1Count: top1WinnerCount,
    distinctTop1: sortedRank1.length,
    outlier: topOutlier && { name: topOutlier.m.name, top1: words[topOutlier.row[0]] },
  });

  const consensusRows = consensusTop10
    .map(([id, st], idx) => {
      const avgRank = (st.rankSum / st.count).toFixed(1);
      return `<tr>
        <td class="num">#${idx + 1}</td>
        <td><strong>${esc(words[id])}</strong><div class="meta">${esc(catLabel(vocab.categories[vocab.category[id]]))}</div></td>
        <td class="num">${st.count}/${models.length}</td>
        <td class="num">${st.firstCount}</td>
        <td class="num">${avgRank}</td>
      </tr>`;
    })
    .join('');

  const allModelsRows = models
    .map((m, i) => {
      const row = rowsByModel[i];
      const isWinner = row[0] === top1WinnerId;
      const peer = rankedPeers(i)[0].model;
      return `<tr>
        <td><a href="/models/${enc(m.id)}/"><strong>${esc(m.name)}</strong></a><div class="meta">${esc(m.lab)} · ${esc(formatParams(m.params))} · Layer ${m.layer}</div></td>
        <td class="${isWinner ? 'match' : 'diff'}">${esc(words[row[0]])}</td>
        <td>${row
          .slice(1, 5)
          .map((id) => esc(words[id]))
          .join(', ')}</td>
        <td><a href="/compare#w=${enc(w)}&amp;m=${enc(m.id)}&amp;vs=${enc(peer.id)}">Compare</a></td>
      </tr>`;
    })
    .join('');

  const count = (n: number) => `${n} of ${models.length}`;
  const tied = sortedRank1.filter(([, v]) => v.count === top1WinnerCount).map(([id]) => `“${words[id]}”`);
  const leader =
    sortedRank1.length === 1
      ? `all ${models.length} open-weight language models put “${words[top1WinnerId]}” closest to “${w}”`
      : tied.length > 1
        ? `${tied.join(' and ')} are the words most often closest to “${w}”, each in ${count(top1WinnerCount)} open-weight language models`
        : `${count(top1WinnerCount)} open-weight language models put “${words[top1WinnerId]}” closest to “${w}”, more than any other word`;
  const spread = sortedRank1.length === 1 ? '' : ` The models name ${sortedRank1.length} different closest words in all.`;
  const others = outlierList.length
    ? ` Models that pick another first word include ${outlierList.map((o) => `${o.m.name} (“${words[o.row[0]]}”)`).join(', ')}.`
    : '';

  const canonical = `${SITE}/words/${encodeURIComponent(w)}/`;
  sitemapUrls.push(canonical);

  const body = `
    <h1>“${esc(w)}” across ${models.length} language models</h1>
    <div class="answer">
      <p>Out of ${words.length.toLocaleString('en-US')} English words, ${esc(leader)}.${spread}</p>
      <p>WordNet files ${esc(w)} under ${esc(catLabel(cat))}${altSenses.length ? `, with other senses under ${esc(altSenses.map(catLabel).join(', '))}` : ''}.${esc(others)}</p>
    </div>
    <div class="kpis">
      <div class="kpi"><small>Primary Category</small><strong>${esc(catLabel(cat))}</strong></div>
      <div class="kpi"><small>Consensus #1</small><strong>${esc(words[top1WinnerId])} (${top1WinnerCount}/${models.length})</strong></div>
      <div class="kpi"><small>Distinct #1 Picks</small><strong>${sortedRank1.length}</strong></div>
      <div class="kpi"><small>Top Outlier #1</small><strong>${topOutlier ? esc(words[topOutlier.row[0]]) : 'None'}</strong></div>
    </div>
    <div class="actions">
      <a class="btn primary" href="/explore?w=${enc(w)}">Explore “${esc(w)}” on 3D Map</a>
      <a class="btn" href="/compare#w=${enc(w)}">Compare all models on “${esc(w)}”</a>
    </div>
    <h2>Consensus top 10 neighbours across ${models.length} models</h2>
    <div class="table-wrap"><table>
      <thead><tr><th class="num">Consensus</th><th>Neighbour word</th><th class="num">Models in top 10</th><th class="num">#1 votes</th><th class="num">Mean rank</th></tr></thead>
      <tbody>${consensusRows}</tbody>
    </table></div>
    <h2>Every model’s top 5 nearest neighbours for “${esc(w)}”</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Model</th><th>Rank 1</th><th>Ranks 2–5</th><th>Inspect</th></tr></thead>
      <tbody>${allModelsRows}</tbody>
    </table></div>
  `;

  writeOut(
    DIST_DIR,
    `words/${w}/index.html`,
    renderPage({
      title: fit(60, `“${w}” in ${models.length} AI models: the closest words`, `“${w}”: the closest words`),
      description: `The closest words to “${w}” in ${models.length} open-weight AI models: ${top1WinnerCount} of ${models.length} put “${words[top1WinnerId]}” first, with ${sortedRank1.length} different first picks.`,
      canonical,
      current: 'words',
      breadcrumbs: [
        { name: 'Latent Space', href: '/explore' },
        { name: 'Words', href: '/words/' },
        { name: w, href: `/words/${encodeURIComponent(w)}/` },
      ],
      jsonLd: [
        {
          '@type': 'DefinedTerm',
          name: w,
          description: `Nearest neighbours for "${w}" (${cat}) across ${models.length} open-weight language models; consensus #1 is "${words[top1WinnerId]}" (${top1WinnerCount}/${models.length} models).`,
          url: canonical,
          inDefinedTermSet: `${SITE}/words/`,
        },
      ],
      body,
    }),
  );
}

// /words/index.html (works in both real and fake mode)
{
  const wordsBody = fake
    ? (() => {
        const sample = words.slice(0, 20);
        const rows = sample
          .map((w, idx) => {
            const r = getRow(0, idx);
            return `<tr>
              <td><strong>${esc(w)}</strong></td>
              <td>${esc(catLabel(vocab.categories[vocab.category[idx]]))}</td>
              <td>${esc(words[r[0]])}, ${esc(words[r[1]])}, ${esc(words[r[2]])}</td>
              <td><a href="/explore?w=${enc(w)}">Map</a> · <a href="/compare#w=${enc(w)}">Compare</a></td>
            </tr>`;
          })
          .join('');
        return `
          <h1>Curated words in Latent Space</h1>
          <div class="answer">
            <p>This test build holds <strong>${words.length.toLocaleString('en-US')}</strong> words, <strong>${models.length}</strong> models and <strong>${vocab.categories.length}</strong> categories of generated data.</p>
          </div>
          <div class="actions">
            <a class="btn primary" href="/explore">Open 3D Map</a>
            <a class="btn" href="/models/">Browse ${models.length} models</a>
          </div>
          <div class="table-wrap"><table>
            <thead><tr><th>Word</th><th>Category</th><th>${esc(models[0].name)} top 3</th><th>Explore</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        `;
      })()
    : (() => {
        const mostSplit = [...wordSummaries].sort((a, b) => b.distinctTop1 - a.distinctTop1 || a.top1Count - b.top1Count)[0];
        const mostAgreed = [...wordSummaries].sort((a, b) => b.top1Count - a.top1Count || a.distinctTop1 - b.distinctTop1)[0];
        const rows = wordSummaries
          .map(
            (s) => `<tr>
              <td><a href="/words/${enc(s.word)}/"><strong>${esc(s.word)}</strong></a><div class="meta">${esc(catLabel(s.category))}</div></td>
              <td><strong>${esc(s.top1Word)}</strong> <span class="meta">(${s.top1Count}/${models.length})</span></td>
              <td class="num">${s.distinctTop1}</td>
              <td>${s.outlier ? `${esc(s.outlier.name)} <span class="meta">(${esc(s.outlier.top1)})</span>` : 'None, all agree'}</td>
              <td><a href="/explore?w=${enc(s.word)}">Map</a> · <a href="/compare#w=${enc(s.word)}">Compare</a></td>
            </tr>`,
          )
          .join('');
        return `
          <h1>${wordSummaries.length} curated words across ${models.length} language models</h1>
          <div class="answer">
            <p>AI models place words differently: here are the closest words to <strong>${wordSummaries.length}</strong> words in <strong>${models.length}</strong> open-weight language models, each picking from <strong>${words.length.toLocaleString('en-US')}</strong> English words. The models agree most on <strong>“${esc(mostAgreed.word)}”</strong> (${mostAgreed.top1Count} of ${models.length} put “${esc(mostAgreed.top1Word)}” first) and split most on <strong>“${esc(mostSplit.word)}”</strong> (${mostSplit.distinctTop1} different first words).</p>
          </div>
          <div class="kpis">
            <div class="kpi"><small>Curated Words</small><strong>${wordSummaries.length}</strong></div>
            <div class="kpi"><small>Models Compared</small><strong>${models.length}</strong></div>
            <div class="kpi"><small>Highest Consensus</small><strong>${esc(mostAgreed.word)} (${mostAgreed.top1Count}/${models.length})</strong></div>
            <div class="kpi"><small>Widest #1 Split</small><strong>${esc(mostSplit.word)} (${mostSplit.distinctTop1})</strong></div>
          </div>
          <div class="actions">
            <a class="btn primary" href="/compare">Interactive Compare</a>
            <a class="btn" href="/models/">All ${models.length} models</a>
          </div>
          <div class="table-wrap"><table>
            <thead><tr><th>Word</th><th>Consensus #1</th><th class="num">#1 choices</th><th>Notable outlier</th><th>Explore</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        `;
      })();

  writeOut(
    DIST_DIR,
    'words/index.html',
    renderPage({
      title: `How AI models place words: ${fake ? words.length : wordSummaries.length} words in ${models.length} models`,
      description: `How AI models place words: the closest words in ${models.length} open-weight language models, where they agree and where they split, on ${words.length.toLocaleString('en-US')} words.`,
      canonical: `${SITE}/words/`,
      current: 'words',
      pageType: 'CollectionPage',
      breadcrumbs: [
        { name: 'Latent Space', href: '/explore' },
        { name: 'Words', href: '/words/' },
      ],
      jsonLd: [],
      body: wordsBody,
    }),
  );
}

// Pages that answer common questions, on real data only: the stand-in data has no "king" or "apple".
const atlas: Atlas = {
  catalog,
  words,
  closest: getRow,
  byLayer: (m, w) => {
    const { depth, id } = models[m];
    if (!depth) return [];
    const buf = readFileSync(join(DATA_DIR, depth.nn));
    const stride = words.length * NN;
    if (buf.byteLength !== depth.layers.length * stride * 2) throw new Error(`Unexpected size of the layer table for ${id}`);
    const table = new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
    return depth.layers.map((_, layer) => Array.from(table.subarray((layer * words.length + w) * NN, (layer * words.length + w) * NN + NN)));
  },
};
const answers = questionPages(atlas, fake);
for (const { path, ...page } of answers) {
  writeOut(DIST_DIR, path, renderPage(page));
  sitemapUrls.push(page.canonical);
}

// 5. Write dist/llms.txt
{
  const lines: string[] = [
    '# Adaptive Weights — Latent Space',
    '',
    '> Open-weight language model word-representation atlas: 30,000 English words from wordfreq, categorized with WordNet, embedded under the prompt "The word is ...", laid out in 3D with AlignedUMAP, and compared via linear CKA and 10-nearest-neighbour overlap on static Cloudflare hosting.',
    '',
    `Dataset scope: ${models.length} models, ${words.length.toLocaleString('en-US')} words, ${vocab.categories.length} WordNet categories, 10 nearest cosine neighbours per word at each model's optimal WordNet-category layer.`,
    '',
    '## Core Pages',
    `- [Home](${SITE}/): The word maps explained step by step, five playable experiments, a word game and the short research notes.`,
    `- [3D Latent Space Map](${SITE}/explore): Interactive WebGL2 3D embedding cloud for all ${models.length} models and ${words.length.toLocaleString('en-US')} words.`,
    `- [Semantic Journey](${SITE}/journey): Daily word-hopping game across 10-nearest-neighbour graphs.`,
    `- [Interactive Compare](${SITE}/compare): Side-by-side 10-nearest-neighbour comparison across models.`,
    `- [Research](${SITE}/research-notes/): Active studies and reported research notes.`,
    ...notes.map((note) => `- [${note.title}](${SITE}/research-notes/${note.slug}): ${note.description}`),
    `- [Learnings](${SITE}/learnings): Layer-by-layer and spelling-vs-meaning empirical studies.`,
    `- [Model Directory](${SITE}/models/): Static index of all ${models.length} open-weight models.`,
    `- [Word Directory](${SITE}/words/): Index of curated words and cross-model consensus.`,
    '',
  ];

  if (matchups.length) {
    lines.push('## Flagship Model Comparisons');
    for (const mu of matchups) {
      const cka = catalog.similarity[mu.aIdx][mu.bIdx];
      const sh = catalog.shared_neighbours[mu.aIdx][mu.bIdx];
      lines.push(
        `- [${mu.a.name} vs ${mu.b.name}](${SITE}/compare/${encodeURIComponent(mu.slug)}/): ${mu.angle} — ${pct(cka)} CKA, ${pct(sh)} shared neighbours.`,
      );
    }
    lines.push('');
  }

  lines.push('## Questions', ...answers.map((page) => `- [${page.title}](${page.canonical}): ${page.description}`), '');

  lines.push('## Models');
  for (const m of models) {
    lines.push(`- [${m.name}](${SITE}/models/${encodeURIComponent(m.id)}/): ${m.lab}, ${formatParams(m.params)}, ${m.kind}, Layer ${m.layer}.`);
  }
  lines.push('');

  if (wordSummaries.length) {
    lines.push('## Curated Words');
    for (const s of wordSummaries) {
      lines.push(
        `- [${s.word}](${SITE}/words/${encodeURIComponent(s.word)}/): ${s.category}, consensus #1 "${s.top1Word}" (${s.top1Count}/${models.length} models).`,
      );
    }
    lines.push('');
  }

  writeOut(DIST_DIR, 'llms.txt', `${lines.join('\n')}\n`);
}

// 6. Write dist/sitemap.xml
{
  // A lastmod only where a real date exists: research notes carry one.
  const lastmod = new Map(notes.map((n) => [`${SITE}${notePath(n.slug)}`, (n as { updated?: string }).updated ?? n.date]));
  const uniqueUrls = Array.from(new Set(sitemapUrls));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${uniqueUrls.map((u) => `  <url><loc>${esc(u)}</loc>${lastmod.has(u) ? `<lastmod>${lastmod.get(u)}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
  writeOut(DIST_DIR, 'sitemap.xml', xml);
}

console.log(
  `SEO build (${fake ? 'fixture' : 'real'}): ${models.length} models, ${matchups.length} matchups, ${wordSummaries.length} words, ${sitemapUrls.length} sitemap URLs`,
);
