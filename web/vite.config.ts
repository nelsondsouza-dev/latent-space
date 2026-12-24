import { existsSync, readFileSync } from 'node:fs';
import { marked } from 'marked';
import { defineConfig, type Plugin } from 'vite';
import { drift } from './scripts/drift';
import { duetCards } from './scripts/duet';
import { fieldStudies } from './scripts/field-studies';
import { notePages, researchNotes } from './scripts/research-notes';
import type { Model, Models } from './src/data';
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

export default defineConfig(({ mode }) => ({
  // Only the local preview connects to the emulator. No score service in the static release.
  server: mode === 'leaderboard' ? { proxy: { '/api/score': 'http://127.0.0.1:8789' } } : undefined,
  // Keep native preload hints. A separate preload shim on every entry would consume the map’s remaining budget.
  build: {
    target: 'es2022',
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: ['index.html', 'explore.html', 'journey.html', 'compare.html', 'learnings.html', ...notePages],
      // Code two pages share is named apart from the pages, so each page's size budget counts only its own.
      output: { chunkFileNames: 'assets/shared-[name]-[hash].js' },
    },
  },
  plugins: [researchNotes(), drift(`${import.meta.dirname}/public/data`), pageFromData(`${import.meta.dirname}/public/data`)],
}));
