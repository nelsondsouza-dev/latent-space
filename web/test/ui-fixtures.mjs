// CI has no published graphs. Adapt a few synthetic rows in memory only.
// The browser still loads the built app, its ladder and its binary files.
import { readFileSync } from 'node:fs';

const json = (file) => JSON.parse(readFileSync(`dist/${file}`, 'utf8'));

// A software GPU drawing 30,000 sprites every frame can stall unrelated page
// loads. Bound only the Map chrome test. The workflow never selects a word.
export async function sampleMap(page, baseURL) {
  const vocab = json('data/words.json');
  const total = vocab.words.length;
  const size = Math.min(total, 512);
  for (const key of ['words', 'category', 'senses']) vocab[key].length = size;
  await page.route('**/data/words.json', (route) => route.fulfill({ json: vocab }));
  const positions = new Set(json('data/models.json').models.map((m) => `/data/${m.file}`));
  await page.route(
    (url) => url.origin === baseURL && positions.has(url.pathname),
    async (route) => {
      const response = await route.fetch({ maxRedirects: 0 });
      if (!response.ok()) return route.fulfill({ response });
      const bytes = await response.body();
      const stride = 3 * Int16Array.BYTES_PER_ELEMENT;
      if (bytes.length !== total * stride) throw Error('Map positions do not match vocabulary');
      const body = bytes.subarray(0, size * stride);
      await route.fulfill({ response, body });
    },
  );
}

export async function prepare(context) {
  const catalog = json('data/models.json');
  if (!catalog.models.every((m) => m.nn.startsWith('fake/'))) return;
  console.log('Using synthetic UI data for Journey and Learnings');
  const serve = (path, data) => context.route(`**/${path}`, (route) => route.fulfill({ json: data }));
  const ids = ['mixtral-8x7b-v0.1', 'llama-3.1-8b', 'gpt2', 'mistral-nemo-base-2407'];
  ids.forEach((id, i) => {
    catalog.models[i].id = id;
  });
  const vocab = json('data/words.json');
  const graphs = catalog.models.map((m) => new Uint16Array(readFileSync(`dist/data/${m.nn}`).buffer));
  const row = (graph, i) => Array.from(graph.subarray(i * 10, i * 10 + 10));
  // Keep the first three rows for the study examples below.
  const start = 3;
  const first = row(graphs[0], start);
  const goal = first.flatMap((i) => row(graphs[0], i)).find((i) => i > start && !first.includes(i));
  if (!goal) throw Error('Synthetic route needs a second hop');
  vocab.words[start] = 'moon';
  vocab.words[goal] = 'ocean';
  await serve('data/models.json', catalog);
  await serve('data/words.json', vocab);

  const index = json('research/index.json');
  index.words = vocab.words;
  const study = json(`research/${index.version}-study.json`);
  index.models[0].id = 'deepseek-r1-distill-llama-70b';
  index.models[1].id = 'gemma-3-27b-pt';
  for (const [i, word] of ['sicily', 'italy', 'july'].entries()) {
    index.words[i] = word;
    const rows = graphs.map((graph) => row(graph, i));
    const depth = rows.slice(0, 2).map((r, j) => [{ layer: index.models[j].layer, row: r }]);
    study.examples[word] = { rows, depth };
  }
  await serve('research/index.json', index);
  await serve(`research/${index.version}-study.json`, study);
}
