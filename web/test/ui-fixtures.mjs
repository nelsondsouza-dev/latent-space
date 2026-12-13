// CI has no published graphs. Adapt a few synthetic rows in memory only.
// The browser still loads the built app, its ladder and its binary files.
import { readFileSync } from 'node:fs';

const json = (file) => JSON.parse(readFileSync(`dist/${file}`, 'utf8'));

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
  const first = row(graphs[0], 0);
  const goal = first.flatMap((i) => row(graphs[0], i)).find((i) => i !== 0 && !first.includes(i));
  if (!goal) throw Error('Synthetic route needs a second hop');
  vocab.words[0] = 'moon';
  vocab.words[goal] = 'ocean';
  await serve('data/models.json', catalog);
  await serve('data/words.json', vocab);

  const index = json('research/index.json');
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
