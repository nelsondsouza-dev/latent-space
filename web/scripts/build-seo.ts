import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import notes from '../research-notes/notes.json';
import { formatParams, type Model, type Models, type Words } from '../src/data';
import { checkModels, checkNeighbours, checkWords, NN } from '../src/validate';
import { noteUrls } from './research-notes';

function argValue(flag: string, fallback: string): string {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const SITE = 'https://adaptiveweights.com';
const DATA_DIR = argValue('--data-dir', 'public/data');
const DIST_DIR = argValue('--out-dir', 'dist');
const BUILD_DATE = new Date().toISOString().slice(0, 10);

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

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const enc = (s: string) => esc(encodeURIComponent(s));
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
const catLabel = (c: string) => c.replace('.', ' · ');

const CSS = `
:root{color-scheme:light dark;--ease-out:cubic-bezier(0.23,1,0.32,1);--bg:#f5efdf;--paper:#fff9e9;--card:#fbf5e6;--ink:#20201d;--sub:#4e4b43;--line:#2522192e;--ice:#09537e;--gold:#813806;--hot:#ad4026;--sea:#007262;--tint:#d6e5e6}
@media (prefers-color-scheme:dark){:root{--bg:#050609;--paper:#14171f;--card:#101218;--ink:#f4f3ee;--sub:#b4becd;--line:#e6edff30;--ice:#93d9ff;--gold:#ffd18d;--hot:#ff9476;--sea:#49cab1;--tint:#19344b}}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--bg);color:var(--ink);font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.58;font-variant-numeric:tabular-nums}
a{color:var(--ice);text-decoration-thickness:1px;text-underline-offset:3px}
:focus-visible{outline:2px solid var(--ice);outline-offset:2px}
.bar{border-bottom:1px solid var(--line);background:var(--paper)}
.bar-inner,.wrap{max-width:1040px;margin:0 auto;padding:12px 18px}
.bar-inner{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.brand{display:inline-flex;align-items:center;gap:8px;font-weight:600;color:var(--ink);text-decoration:none;min-height:44px}
.brand small{color:var(--sub);font-weight:400}
nav.top-nav{display:flex;flex-wrap:wrap;gap:6px}
nav.top-nav a{display:inline-flex;align-items:center;padding:0 10px;min-height:44px;border-radius:8px;text-decoration:none;color:var(--sub);font-weight:500;transition:transform 150ms var(--ease-out),background-color 150ms ease,color 150ms ease}
nav.top-nav a[aria-current="page"]{background:var(--tint);color:var(--ink)}
nav.top-nav a:active,.btn:active,ul.chips li a:active{transform:scale(0.97)}
.wrap{padding-top:22px;padding-bottom:48px}
.crumbs{display:flex;flex-wrap:wrap;gap:6px;font-size:.875rem;color:var(--sub);margin-bottom:10px}
.crumbs a{color:var(--sub)}.crumbs a,.crumbs span{display:inline-flex;align-items:center;min-height:44px}
h1{font-size:clamp(1.65rem,3.5vw,2.45rem);line-height:1.15;letter-spacing:-.02em;margin:4px 0 12px}
h2{font-size:1.25rem;line-height:1.25;margin:28px 0 10px;letter-spacing:-.01em}
h3{font-size:1.02rem;margin:18px 0 8px}
p{margin:0 0 12px;color:var(--sub);max-width:72ch}
p strong,.answer strong{color:var(--ink)}
.answer{background:var(--paper);border:1px solid var(--line);border-left:4px solid var(--ice);border-radius:12px;padding:14px 16px;margin:14px 0 20px}
.answer p:last-child{margin-bottom:0}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px;margin:16px 0 22px}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.kpi small{display:block;font-size:.78rem;color:var(--sub);text-transform:uppercase;letter-spacing:.05em}
.kpi strong{display:block;font-size:1.25rem;margin-top:2px;color:var(--ink)}
.actions{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0 24px}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border-radius:999px;border:1px solid var(--line);background:var(--paper);color:var(--ink);text-decoration:none;font-weight:600;font-size:.92rem;transition:transform 150ms var(--ease-out),background-color 150ms ease,border-color 150ms ease}
.btn.primary{background:var(--ice);color:#fff;border-color:var(--ice)}
@media (prefers-color-scheme:dark){.btn.primary{color:#050609}}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin:12px 0 22px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.card h3{margin:0 0 6px;font-size:1.05rem}
.card p{font-size:.9rem;margin:0 0 8px}
.meta{font-size:.84rem;color:var(--sub)}
.pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:.76rem;border:1px solid var(--line);background:var(--paper);color:var(--ink);margin-right:4px}
.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:12px;background:var(--paper);margin:10px 0 22px}
table{width:100%;border-collapse:collapse;font-size:.9rem;min-width:520px}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:.8rem;text-transform:uppercase;letter-spacing:.04em;color:var(--sub);background:var(--card)}
tr:last-child td{border-bottom:0}
td.num,th.num{text-align:right;white-space:nowrap}
.match{color:var(--sea);font-weight:600}
.diff{color:var(--hot);font-weight:600}
ul.chips{list-style:none;padding:0;margin:8px 0 18px;display:flex;flex-wrap:wrap;gap:8px}
ul.chips li a{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;border-radius:999px;border:1px solid var(--line);background:var(--card);text-decoration:none;color:var(--ink);transition:transform 150ms var(--ease-out),border-color 150ms ease}
@media (hover:hover) and (pointer:fine){a:hover{text-decoration-thickness:2px}nav.top-nav a:hover{color:var(--ink);background:var(--card)}.btn:hover,ul.chips li a:hover{border-color:var(--ice)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important}}
footer.site-foot{border-top:1px solid var(--line);padding:18px;margin-top:36px;color:var(--sub);font-size:.86rem}
.foot-inner{max-width:1040px;margin:0 auto;display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:center}
.foot-links{display:flex;flex-wrap:wrap;gap:14px}
.foot-links a{display:inline-flex;align-items:center;min-height:44px;color:var(--sub)}
`;

interface PageShell {
  title: string;
  description: string;
  canonical: string;
  current: 'models' | 'words' | 'compare';
  ogImage?: string;
  breadcrumbs: Array<{ name: string; href: string }>;
  jsonLd: unknown[];
  body: string;
}

function renderPage(spec: PageShell): string {
  const ogImg = spec.ogImage ?? `${SITE}/og.png`;
  const crumbHtml = spec.breadcrumbs
    .map((c, idx) =>
      idx === spec.breadcrumbs.length - 1
        ? `<span aria-current="page">${esc(c.name)}</span>`
        : `<a href="${esc(c.href)}">${esc(c.name)}</a><span aria-hidden="true">/</span>`,
    )
    .join('');

  const breadcrumbLd = {
    '@type': 'BreadcrumbList',
    itemListElement: spec.breadcrumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: c.href.startsWith('http') ? c.href : `${SITE}${c.href}`,
    })),
  };

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE}/#website`,
        url: `${SITE}/`,
        name: 'Adaptive Weights',
        alternateName: 'adaptiveweights.com',
        inLanguage: 'en',
      },
      ...spec.jsonLd,
      breadcrumbLd,
    ],
  };

  const navLink = (href: string, label: string, active: boolean) => `<a href="${href}"${active ? ' aria-current="page"' : ''}>${label}</a>`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="referrer" content="no-referrer" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>${esc(spec.title)}</title>
    <meta name="description" content="${esc(spec.description)}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="canonical" href="${esc(spec.canonical)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="adaptiveweights.com" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:title" content="${esc(spec.title)}" />
    <meta property="og:description" content="${esc(spec.description)}" />
    <meta property="og:url" content="${esc(spec.canonical)}" />
    <meta property="og:image" content="${esc(ogImg)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(spec.title)}" />
    <meta name="twitter:description" content="${esc(spec.description)}" />
    <meta name="twitter:image" content="${esc(ogImg)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <style>${CSS.trim()}</style>
    <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
    <script src="/ga.js"></script>
  </head>
  <body>
    <header class="bar">
      <div class="bar-inner">
        <a class="brand" href="/">Adaptive Weights <small>Latent Space</small></a>
        <nav class="top-nav" aria-label="Primary">
          ${navLink('/explore.html', 'Map', false)}
          ${navLink('/journey.html', 'Journey', false)}
          ${navLink('/compare.html', 'Compare', spec.current === 'compare')}
          ${navLink('/learnings.html', 'Learnings', false)}
          ${navLink('/research-notes/', 'Research', false)}
          ${navLink('/models/', 'Models', spec.current === 'models')}
          ${navLink('/words/', 'Words', spec.current === 'words')}
        </nav>
      </div>
    </header>
    <main class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">${crumbHtml}</nav>
      ${spec.body}
    </main>
    <footer class="site-foot">
      <div class="foot-inner">
        <span>Adaptive Weights · Latent Space · Open-weight embeddings on static hosting</span>
        <div class="foot-links">
          <a href="/explore.html">3D Map</a>
          <a href="/models/">Models</a>
          <a href="/words/">Words</a>
          <a href="/compare.html">Interactive Compare</a>
          <a href="/journey.html">Journey</a>
          <a href="/learnings.html">Learnings</a>
          <a href="/research-notes/">Research</a>
          <a href="/llms.txt">llms.txt</a>
          <a href="mailto:nelson@adaptiveweights.com">nelson@adaptiveweights.com</a>
          <a href="https://github.com/nelsondsouza-dev/latent-space" rel="noopener noreferrer">GitHub</a>
        </div>
      </div>
    </footer>
  </body>
</html>`;
}

function writeOut(relPath: string, content: string): void {
  const full = join(DIST_DIR, relPath);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content, 'utf8');
}

function renderModelOgSvg(model: Model, closest: { model: Model; cka: number; shared: number }, sampleWord: string, topNeighbours: string[]): string {
  const paramsLabel = formatParams(model.params);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b101b"/>
      <stop offset="100%" stop-color="#141926"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1060" cy="120" r="220" fill="#93d9ff" opacity="0.08"/>
  <circle cx="140" cy="540" r="200" fill="#ffd18d" opacity="0.08"/>
  <rect x="56" y="54" width="1088" height="522" rx="22" fill="none" stroke="#e6edff" stroke-opacity="0.18"/>
  <text x="92" y="114" fill="#93d9ff" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22" font-weight="600">ADAPTIVE WEIGHTS · LATENT SPACE</text>
  <text x="92" y="190" fill="#f4f3ee" font-family="ui-sans-serif, system-ui, sans-serif" font-size="52" font-weight="700">${esc(model.name)}</text>
  <text x="92" y="242" fill="#b4becd" font-family="ui-sans-serif, system-ui, sans-serif" font-size="28">${esc(model.lab)} · ${esc(model.family)} · ${esc(paramsLabel)} · ${esc(model.kind)} · Layer ${model.layer}</text>
  <rect x="92" y="294" width="490" height="196" rx="14" fill="#101521" stroke="#e6edff" stroke-opacity="0.16"/>
  <text x="120" y="338" fill="#b4becd" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20">CLOSEST CKA PEER</text>
  <text x="120" y="388" fill="#ffd18d" font-family="ui-sans-serif, system-ui, sans-serif" font-size="30" font-weight="600">${esc(closest.model.name)}</text>
  <text x="120" y="434" fill="#f4f3ee" font-family="ui-sans-serif, system-ui, sans-serif" font-size="24">${pct(closest.cka)} linear CKA · ${pct(closest.shared)} shared neighbours</text>
  <rect x="618" y="294" width="490" height="196" rx="14" fill="#101521" stroke="#e6edff" stroke-opacity="0.16"/>
  <text x="646" y="338" fill="#b4becd" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20">NEAREST TO “${esc(sampleWord.toUpperCase())}”</text>
  <text x="646" y="392" fill="#93d9ff" font-family="ui-sans-serif, system-ui, sans-serif" font-size="28" font-weight="600">${esc(topNeighbours.slice(0, 3).join(' · '))}</text>
  <text x="646" y="438" fill="#b4becd" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22">30,000 English words · Prompt: "The word is …"</text>
  <text x="92" y="540" fill="#b4becd" font-family="ui-sans-serif, system-ui, sans-serif" font-size="21">adaptiveweights.com/models/${esc(model.id)}/</text>
</svg>`;
}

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
for (const dir of ['models', 'words', 'compare', 'og']) {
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
          const cmpHref = mu
            ? `/compare/${encodeURIComponent(mu.slug)}/`
            : `/compare.html#m=${encodeURIComponent(m.id)}&vs=${encodeURIComponent(top.model.id)}`;
          const cmpLabel = mu ? `${mu.a.id === m.id ? mu.b.name : mu.a.name} matchup` : `Compare vs ${top.model.name}`;
          return `<tr>
            <td><a href="/models/${enc(m.id)}/"><strong>${esc(m.name)}</strong></a><div class="meta">${esc(m.lab)}</div></td>
            <td><span class="pill">${esc(m.kind)}</span></td>
            <td class="num">${esc(formatParams(m.params))}</td>
            <td class="num">Layer ${m.layer}</td>
            <td><a href="/models/${enc(top.model.id)}/">${esc(top.model.name)}</a> <span class="meta">(${pct(top.cka)} CKA)</span></td>
            <td><a href="/explore.html?m=${enc(m.id)}">Map</a> · <a href="${esc(cmpHref)}">${esc(cmpLabel)}</a></td>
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
    ? `<h2>Flagship head-to-head comparisons</h2>
      <ul class="chips">${matchups
        .slice(0, 12)
        .map((mu) => `<li><a href="/compare/${enc(mu.slug)}/">${esc(mu.a.name)} vs ${esc(mu.b.name)}</a></li>`)
        .join('')}</ul>`
    : '';

  const body = `
    <h1>All ${models.length} open-weight language models in Latent Space</h1>
    <div class="answer">
      <p><strong>Direct overview:</strong> Adaptive Weights maps <strong>${models.length}</strong> open-weight language models across <strong>${words.length.toLocaleString('en-US')}</strong> English words from wordfreq and <strong>${vocab.categories.length}</strong> WordNet categories under the prompt “The word is …”. Across this edition, the closest pair by linear CKA is <strong>${esc(bestPair.a.name)}</strong> and <strong>${esc(bestPair.b.name)}</strong> (${pct(bestPair.cka)} CKA, ${pct(bestPair.shared)} shared neighbours), while the furthest pair is <strong>${esc(worstPair.a.name)}</strong> and <strong>${esc(worstPair.b.name)}</strong> (${pct(worstPair.cka)} CKA).</p>
    </div>
    <div class="kpis">
      <div class="kpi"><small>Models indexed</small><strong>${models.length}</strong></div>
      <div class="kpi"><small>English vocabulary</small><strong>${words.length.toLocaleString('en-US')}</strong></div>
      <div class="kpi"><small>Model families</small><strong>${families.length}</strong></div>
      <div class="kpi"><small>Top CKA pair</small><strong>${pct(bestPair.cka)}</strong></div>
    </div>
    <div class="actions">
      <a class="btn primary" href="/explore.html">Open 3D Latent Space Map</a>
      <a class="btn" href="/words/">Browse ${curatedWordIds.length || words.length} words</a>
      <a class="btn" href="/compare.html">Interactive Compare</a>
    </div>
    ${familySections}
    ${featuredMatchupsHtml}
  `;

  writeOut(
    'models/index.html',
    renderPage({
      title: `All ${models.length} Open-Weight Language Models · Latent Space · adaptiveweights.com`,
      description: `Compare word representations, default layers, and linear CKA similarity across ${models.length} open-weight language models on ${words.length.toLocaleString('en-US')} English words.`,
      canonical: `${SITE}/models/`,
      current: 'models',
      breadcrumbs: [
        { name: 'Latent Space', href: '/explore' },
        { name: 'Models', href: '/models/' },
      ],
      jsonLd: [
        {
          '@type': 'CollectionPage',
          name: `All ${models.length} open-weight language models in Latent Space`,
          url: `${SITE}/models/`,
          description: `Directory of ${models.length} open-weight language models mapped across ${words.length.toLocaleString('en-US')} English words.`,
          isPartOf: { '@id': `${SITE}/#website` },
        },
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

// 2. Generate /models/<id>/index.html + /og/models/<id>.svg
for (let i = 0; i < models.length; i++) {
  const m = models[i];
  const peers = rankedPeers(i);
  const closest = peers[0];
  const closest3 = peers.slice(0, 3);
  const furthest2 = peers.slice(-2).reverse();
  const meanShared = peers.reduce((acc, p) => acc + p.shared, 0) / Math.max(1, peers.length);
  const paramsLabel = formatParams(m.params);

  // Pick a cross-family rival if available, or flagship matchup, or second closest peer.
  const flagship = matchupByModel.get(m.id);
  const rival = flagship ? (flagship.a.id === m.id ? flagship.b : flagship.a) : (peers.find((p) => p.model.family !== m.family)?.model ?? closest.model);

  const peerRows = [...closest3.map((p) => ({ ...p, tag: 'Closest' })), ...furthest2.map((p) => ({ ...p, tag: 'Furthest' }))]
    .map((p) => {
      const directMu = matchups.find((mu) => (mu.a.id === m.id && mu.b.id === p.model.id) || (mu.b.id === m.id && mu.a.id === p.model.id));
      const cmpHref = directMu
        ? `/compare/${encodeURIComponent(directMu.slug)}/`
        : `/compare.html#m=${encodeURIComponent(m.id)}&vs=${encodeURIComponent(p.model.id)}`;
      return `<tr>
        <td><span class="pill">${p.tag}</span></td>
        <td><a href="/models/${enc(p.model.id)}/"><strong>${esc(p.model.name)}</strong></a><div class="meta">${esc(p.model.lab)} · ${esc(formatParams(p.model.params))} · ${esc(p.model.kind)}</div></td>
        <td class="num">${pct(p.cka)}</td>
        <td class="num">${pct(p.shared)}</td>
        <td><a href="${esc(cmpHref)}">Compare</a></td>
      </tr>`;
    })
    .join('');

  const sampleWord = modelBenchmarkWords[0];
  const sampleWordId = wordToId.get(sampleWord) ?? 0;
  const sampleNeighbours = getRow(i, sampleWordId).map((id) => words[id]);

  const wordRows = modelBenchmarkWords
    .map((w) => {
      const wid = wordToId.get(w) ?? 0;
      const rowA = getRow(i, wid);
      const rowB = getRow(closest.index, wid);
      const overlap = countOverlap(rowA, rowB);
      const wordHref = curatedSet.has(w) ? `/words/${encodeURIComponent(w)}/` : `/explore.html?m=${encodeURIComponent(m.id)}&w=${encodeURIComponent(w)}`;
      const cat = vocab.categories[vocab.category[wid]];
      return `<tr>
        <td><a href="${esc(wordHref)}"><strong>${esc(w)}</strong></a><div class="meta">${esc(catLabel(cat))}</div></td>
        <td><strong>${esc(words[rowA[0]])}</strong>, ${rowA
          .slice(1, 5)
          .map((id) => esc(words[id]))
          .join(', ')}</td>
        <td>${esc(words[rowB[0]])}</td>
        <td class="num">${overlap}/10</td>
        <td><a href="/explore.html?m=${enc(m.id)}&amp;w=${enc(w)}">Map</a> · <a href="/compare.html#w=${enc(w)}&amp;m=${enc(m.id)}&amp;vs=${enc(closest.model.id)}">Live</a></td>
      </tr>`;
    })
    .join('');

  const sampledLayersNote = m.depth
    ? `Sampled depth layers available in the explorer: ${m.depth.layers.join(', ')}.`
    : 'Published at its default WordNet-aligned layer.';

  const ogPath = `og/models/${m.id}.svg`;
  writeOut(ogPath, renderModelOgSvg(m, closest, sampleWord, sampleNeighbours));

  const canonical = `${SITE}/models/${encodeURIComponent(m.id)}/`;
  sitemapUrls.push(canonical);

  const body = `
    <h1>${esc(m.name)}</h1>
    <div class="answer">
      <p><strong>${esc(m.name)}</strong> is a <strong>${esc(paramsLabel)}</strong> (${m.params.toLocaleString('en-US')} parameters) <strong>${esc(m.kind)}</strong> language model from <strong>${esc(m.lab)}</strong> (${esc(m.family)} family), sampled at <strong>Layer ${m.layer}</strong> across <strong>${words.length.toLocaleString('en-US')}</strong> English words. Its closest peer by linear CKA is <a href="/models/${enc(closest.model.id)}/"><strong>${esc(closest.model.name)}</strong></a> (<strong>${pct(closest.cka)}</strong> CKA, <strong>${pct(closest.shared)}</strong> shared top-10 neighbours), while its furthest peer is <a href="/models/${enc(furthest2[furthest2.length - 1].model.id)}/"><strong>${esc(furthest2[furthest2.length - 1].model.name)}</strong></a> (<strong>${pct(furthest2[furthest2.length - 1].cka)}</strong> CKA).</p>
      <p>${esc(sampledLayersNote)}</p>
    </div>
    <div class="kpis">
      <div class="kpi"><small>Parameters</small><strong>${esc(paramsLabel)}</strong></div>
      <div class="kpi"><small>Lab / Family</small><strong>${esc(m.lab)} · ${esc(m.family)}</strong></div>
      <div class="kpi"><small>Model Kind</small><strong>${esc(cap(m.kind))}</strong></div>
      <div class="kpi"><small>Published Layer</small><strong>Layer ${m.layer}</strong></div>
      <div class="kpi"><small>Mean Peer Overlap</small><strong>${pct(meanShared)}</strong></div>
    </div>
    <div class="actions">
      <a class="btn primary" href="/explore.html?m=${enc(m.id)}">Open ${esc(m.name)} in 3D Map</a>
      <a class="btn" href="/compare.html#m=${enc(m.id)}&amp;vs=${enc(rival.id)}">Compare vs ${esc(rival.name)}</a>
      ${flagship ? `<a class="btn" href="/compare/${enc(flagship.slug)}/">Read ${esc(flagship.a.name)} vs ${esc(flagship.b.name)} report</a>` : ''}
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
  `;

  writeOut(
    `models/${m.id}/index.html`,
    renderPage({
      title: `${m.name} (${paramsLabel}) Word Embeddings & Nearest Neighbours · adaptiveweights.com`,
      description: `${m.name} by ${m.lab} (${paramsLabel} ${m.kind}, Layer ${m.layer}): closest CKA peer is ${closest.model.name} (${pct(closest.cka)} CKA, ${pct(closest.shared)} shared neighbours) across ${words.length.toLocaleString('en-US')} words.`,
      canonical,
      current: 'models',
      ogImage: `${SITE}/${ogPath}`,
      breadcrumbs: [
        { name: 'Latent Space', href: '/explore' },
        { name: 'Models', href: '/models/' },
        { name: m.name, href: `/models/${encodeURIComponent(m.id)}/` },
      ],
      jsonLd: [
        {
          '@type': 'SoftwareApplication',
          name: m.name,
          applicationCategory: 'AI Language Model',
          operatingSystem: 'Any',
          author: { '@type': 'Organization', name: m.lab },
          description: `${m.name} (${paramsLabel}, ${m.kind}) word representation analysis at Layer ${m.layer}, closest to ${closest.model.name} (${pct(closest.cka)} CKA).`,
          url: canonical,
        },
        {
          '@type': 'Dataset',
          name: `${m.name} ${words.length.toLocaleString('en-US')}-word embeddings`,
          description: `Layer ${m.layer} hidden-state nearest neighbours and 3D AlignedUMAP coordinates for ${m.name} across ${words.length.toLocaleString('en-US')} English words.`,
          url: canonical,
          license: 'https://creativecommons.org/licenses/by-sa/4.0/',
          creator: { '@type': 'Organization', name: m.lab },
        },
      ],
      body,
    }),
  );
}

// 3. Generate /compare/<a-vs-b>/index.html (~30 flagship matchups when !fake)
for (const mu of matchups) {
  const { a, b, aIdx, bIdx, slug, angle } = mu;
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
        : `/compare.html#w=${encodeURIComponent(c.word)}&m=${encodeURIComponent(a.id)}&vs=${encodeURIComponent(b.id)}`;
      return `<tr>
        <td><a href="${esc(wordHref)}"><strong>${esc(c.word)}</strong></a><div class="meta">${esc(catLabel(c.cat))}</div></td>
        <td><strong>${esc(words[c.rowA[0]])}</strong>, ${esc(words[c.rowA[1]])}, ${esc(words[c.rowA[2]])}</td>
        <td><strong>${esc(words[c.rowB[0]])}</strong>, ${esc(words[c.rowB[1]])}, ${esc(words[c.rowB[2]])}</td>
        <td class="num">${c.overlap}/10</td>
        <td><a href="/compare.html#w=${enc(c.word)}&amp;m=${enc(a.id)}&amp;vs=${enc(b.id)}">Replay</a></td>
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
      <p><strong>${esc(angle)}:</strong> Comparing <a href="/models/${enc(a.id)}/"><strong>${esc(a.name)}</strong></a> (${esc(formatParams(a.params))}, ${esc(a.kind)}, Layer ${a.layer}) and <a href="/models/${enc(b.id)}/"><strong>${esc(b.name)}</strong></a> (${esc(formatParams(b.params))}, ${esc(b.kind)}, Layer ${b.layer}) across <strong>${words.length.toLocaleString('en-US')}</strong> English words yields <strong>${pct(cka)}</strong> linear CKA similarity (${cka.toFixed(4)}) and <strong>${pct(shared)}</strong> mean 10-nearest-neighbour overlap. They pick the exact same rank-1 neighbour on <strong>${rank1Matches.toLocaleString('en-US')}</strong> words (${pct(rank1Matches / words.length)}), while sharing zero top-10 neighbours on <strong>${zeroOverlap.toLocaleString('en-US')}</strong> words.</p>
    </div>
    <div class="kpis">
      <div class="kpi"><small>Linear CKA</small><strong>${pct(cka)} (${cka.toFixed(4)})</strong></div>
      <div class="kpi"><small>Shared Neighbours</small><strong>${pct(shared)}</strong></div>
      <div class="kpi"><small>Exact #1 Agreement</small><strong>${pct(rank1Matches / words.length)}</strong></div>
      <div class="kpi"><small>Zero-Overlap Words</small><strong>${zeroOverlap.toLocaleString('en-US')}</strong></div>
      <div class="kpi"><small>High-Overlap (&ge;7/10)</small><strong>${highOverlap.toLocaleString('en-US')}</strong></div>
    </div>
    <div class="actions">
      <a class="btn primary" href="/compare.html#w=sicily&amp;m=${enc(a.id)}&amp;vs=${enc(b.id)}">Open live comparison</a>
      <a class="btn" href="/explore.html?m=${enc(a.id)}&amp;vs=${enc(b.id)}">Compare on 3D Map</a>
      <a class="btn" href="/models/${enc(a.id)}/">${esc(a.name)} profile</a>
      <a class="btn" href="/models/${enc(b.id)}/">${esc(b.name)} profile</a>
    </div>
    <h2>Top disagreeing words across the 30,000-word vocabulary</h2>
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
    `compare/${slug}/index.html`,
    renderPage({
      title: `${a.name} vs ${b.name}: Word Embeddings & Nearest Neighbours · adaptiveweights.com`,
      description: `${a.name} vs ${b.name}: ${pct(cka)} linear CKA similarity, ${pct(shared)} shared top-10 neighbours, and ${zeroOverlap.toLocaleString('en-US')} zero-overlap words across 30,000 English words.`,
      canonical,
      current: 'compare',
      breadcrumbs: [
        { name: 'Latent Space', href: '/explore' },
        { name: 'Compare', href: '/compare.html' },
        { name: `${a.name} vs ${b.name}`, href: `/compare/${slug}/` },
      ],
      jsonLd: [
        {
          '@type': 'WebPage',
          name: `${a.name} vs ${b.name}`,
          url: canonical,
          description: `${angle}: ${pct(cka)} linear CKA and ${pct(shared)} shared nearest neighbours across ${words.length.toLocaleString('en-US')} words.`,
          isPartOf: { '@id': `${SITE}/#website` },
        },
      ],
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
  outlierName: string;
  outlierTop1: string;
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

  const topOutlier = modelOutlierScores[0];
  const outlierList = modelOutlierScores.filter((x) => x.row[0] !== top1WinnerId).slice(0, 4);

  wordSummaries.push({
    word: w,
    wid,
    category: cat,
    top1Word: words[top1WinnerId],
    top1Count: top1WinnerCount,
    distinctTop1: sortedRank1.length,
    outlierName: topOutlier.m.name,
    outlierTop1: words[topOutlier.row[0]],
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
        <td><a href="/compare.html#w=${enc(w)}&amp;m=${enc(m.id)}&amp;vs=${enc(peer.id)}">Compare</a></td>
      </tr>`;
    })
    .join('');

  const outlierText = outlierList.length
    ? outlierList.map((o) => `${o.m.name} puts “${words[o.row[0]]}” at #1 (${o.consensusOverlap}/10 consensus overlap)`).join('; ')
    : `All ${models.length} models agree on “${words[top1WinnerId]}” at #1`;

  const canonical = `${SITE}/words/${encodeURIComponent(w)}/`;
  sitemapUrls.push(canonical);

  const body = `
    <h1>“${esc(w)}” across ${models.length} language models</h1>
    <div class="answer">
      <p><strong>Consensus &amp; outliers:</strong> In WordNet, <strong>${esc(w)}</strong> is tagged primarily as <strong>${esc(catLabel(cat))}</strong>${altSenses.length ? ` (with alternate senses: ${esc(altSenses.map(catLabel).join(', '))})` : ''}. Across ${models.length} open-weight models, the #1 consensus nearest neighbour is <strong>${esc(words[top1WinnerId])}</strong> (${top1WinnerCount} of ${models.length} models; ${sortedRank1.length} distinct #1 picks overall). Notable outliers: ${esc(outlierText)}.</p>
    </div>
    <div class="kpis">
      <div class="kpi"><small>Primary Category</small><strong>${esc(catLabel(cat))}</strong></div>
      <div class="kpi"><small>Consensus #1</small><strong>${esc(words[top1WinnerId])} (${top1WinnerCount}/${models.length})</strong></div>
      <div class="kpi"><small>Distinct #1 Picks</small><strong>${sortedRank1.length}</strong></div>
      <div class="kpi"><small>Top Outlier #1</small><strong>${esc(words[topOutlier.row[0]])}</strong></div>
    </div>
    <div class="actions">
      <a class="btn primary" href="/explore.html?w=${enc(w)}">Explore “${esc(w)}” on 3D Map</a>
      <a class="btn" href="/compare.html#w=${enc(w)}">Compare all models on “${esc(w)}”</a>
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
    `words/${w}/index.html`,
    renderPage({
      title: `“${w}” in ${models.length} Language Models: Nearest Neighbours & Outliers · adaptiveweights.com`,
      description: `How ${models.length} open-weight LLMs embed “${w}” (${cat}): ${top1WinnerCount}/${models.length} pick “${words[top1WinnerId]}” #1 across ${sortedRank1.length} distinct #1 choices.`,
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
              <td><a href="/explore.html?w=${enc(w)}">Map</a> · <a href="/compare.html#w=${enc(w)}">Compare</a></td>
            </tr>`;
          })
          .join('');
        return `
          <h1>Curated words in Latent Space</h1>
          <div class="answer">
            <p><strong>Fixture edition:</strong> This CI fixture build indexes <strong>${words.length.toLocaleString('en-US')}</strong> words across <strong>${models.length}</strong> models and <strong>${vocab.categories.length}</strong> categories. Full curated word pages are generated from the 28-model published dataset.</p>
          </div>
          <div class="actions">
            <a class="btn primary" href="/explore.html">Open 3D Map</a>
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
              <td>${esc(s.outlierName)} <span class="meta">(${esc(s.outlierTop1)})</span></td>
              <td><a href="/explore.html?w=${enc(s.word)}">Map</a> · <a href="/compare.html#w=${enc(s.word)}">Compare</a></td>
            </tr>`,
          )
          .join('');
        return `
          <h1>${wordSummaries.length} curated words across ${models.length} language models</h1>
          <div class="answer">
            <p><strong>Cross-model consensus &amp; splits:</strong> Each curated word page compares all <strong>${models.length}</strong> open-weight models inside the <strong>${words.length.toLocaleString('en-US')}</strong>-word Latent Space dataset. Among these ${wordSummaries.length} words, <strong>“${esc(mostAgreed.word)}”</strong> shows the strongest consensus (<strong>${mostAgreed.top1Count}/${models.length}</strong> models put “${esc(mostAgreed.top1Word)}” #1), whereas <strong>“${esc(mostSplit.word)}”</strong> splits across <strong>${mostSplit.distinctTop1}</strong> distinct #1 neighbours.</p>
          </div>
          <div class="kpis">
            <div class="kpi"><small>Curated Words</small><strong>${wordSummaries.length}</strong></div>
            <div class="kpi"><small>Models Compared</small><strong>${models.length}</strong></div>
            <div class="kpi"><small>Highest Consensus</small><strong>${esc(mostAgreed.word)} (${mostAgreed.top1Count}/${models.length})</strong></div>
            <div class="kpi"><small>Widest #1 Split</small><strong>${esc(mostSplit.word)} (${mostSplit.distinctTop1})</strong></div>
          </div>
          <div class="actions">
            <a class="btn primary" href="/compare.html">Interactive Compare</a>
            <a class="btn" href="/models/">All ${models.length} models</a>
          </div>
          <div class="table-wrap"><table>
            <thead><tr><th>Word</th><th>Consensus #1</th><th class="num">#1 choices</th><th>Notable outlier</th><th>Explore</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        `;
      })();

  writeOut(
    'words/index.html',
    renderPage({
      title: `${fake ? 'Words' : `${wordSummaries.length} Curated Words`} Across ${models.length} Language Models · adaptiveweights.com`,
      description: `Compare nearest neighbours, consensus rankings, and model outliers across ${models.length} open-weight language models on ${words.length.toLocaleString('en-US')} English words.`,
      canonical: `${SITE}/words/`,
      current: 'words',
      breadcrumbs: [
        { name: 'Latent Space', href: '/explore' },
        { name: 'Words', href: '/words/' },
      ],
      jsonLd: [
        {
          '@type': 'CollectionPage',
          name: fake ? 'Curated words in Latent Space' : `${wordSummaries.length} curated words across ${models.length} language models`,
          url: `${SITE}/words/`,
          description: `Index of word embedding comparisons across ${models.length} open-weight language models.`,
          isPartOf: { '@id': `${SITE}/#website` },
        },
      ],
      body: wordsBody,
    }),
  );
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

  writeOut('llms.txt', `${lines.join('\n')}\n`);
}

// 6. Write dist/sitemap.xml
{
  const uniqueUrls = Array.from(new Set(sitemapUrls));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${uniqueUrls.map((u) => `  <url><loc>${esc(u)}</loc><lastmod>${BUILD_DATE}</lastmod></url>`).join('\n')}
</urlset>
`;
  writeOut('sitemap.xml', xml);
}

console.log(
  `SEO build (${fake ? 'fixture' : 'real'}): ${models.length} models, ${matchups.length} matchups, ${wordSummaries.length} words, ${sitemapUrls.length} sitemap URLs`,
);
