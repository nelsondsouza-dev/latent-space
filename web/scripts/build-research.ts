import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import type { Models, Words } from '../src/data';
import { blockSize, endings, evidence, examples, key, pair, parseFinding, type Study, unpack } from '../src/findings';
import { checkModels, checkNeighbours, checkWords, NN } from '../src/validate';

const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const data = 'public/data/';
const vocab: Words = json(`${data}words.json`);
const catalog: Models = json(`${data}models.json`);
checkWords(vocab);
checkModels(catalog);
const { words, category, categories } = vocab;
const models = catalog.models.map(({ id, name, layer }) => ({ id, name, layer }));
const n = words.length,
  m = models.length;
if (n > 65536 || new Set(words).size !== n || m < 2 || new Set(models.map((x) => x.id)).size !== m) throw new Error('Invalid vocabulary or model index');
const out = process.argv[2] === '--check' ? null : process.argv[2] || 'public/research';
const fake = catalog.models.every((x) => x.nn.startsWith('fake/'));
const approved: unknown = json('approved.json');
if (!Array.isArray(approved)) throw new Error('Expected a list of approved findings');
if (fake && approved.length) throw new Error('Approved findings require published data');
const hash = createHash('sha256')
  .update('research-1')
  .update(JSON.stringify([vocab, models]));
const packed = new Uint16Array(n * m * NN);
const study: Study = { nouns: [], counts: [], examples: {}, directions: [], reviewed: [] };
const ids = pair.map((id) => models.findIndex((x) => x.id === id));
if (!fake) {
  if (ids.includes(-1) || examples.some((w) => !words.includes(w))) throw new Error('Missing study inputs');
  for (const w of examples) study.examples[w] = { rows: [], depth: [[], []] };
}
for (const [i, model] of catalog.models.entries()) {
  const read = (file: string, steps = 1) => {
    const bytes = readFileSync(data + file);
    hash.update(bytes);
    return checkNeighbours(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, n, file, steps);
  };
  const rows = read(model.nn);
  for (let j = 0; j < n; j++) {
    const row = rows.subarray(j * NN, (j + 1) * NN);
    if (row.includes(j) || new Set(row).size !== NN) throw new Error(`Invalid neighbours in ${model.id} for ${words[j]}`);
    packed.set(row, (j * m + i) * NN);
  }
  const side = ids.indexOf(i);
  if (side < 0 || fake) continue;
  const depth = model.depth;
  if (!depth?.layers.includes(model.layer)) throw new Error('Study needs sampled layers');
  hash.update(JSON.stringify(depth.layers));
  const layers = read(depth.nn, depth.layers.length);
  for (const w of examples) {
    const j = words.indexOf(w);
    study.examples[w].depth[side] = depth.layers.map((layer, k) => {
      const start = (k * n + j) * NN;
      const row = Array.from(layers.subarray(start, start + NN));
      if (layer === model.layer && row.some((v, r) => v !== rows[j * NN + r])) throw new Error('Default and sampled rows disagree');
      return { layer, row };
    });
  }
}
const version = hash.digest('hex').slice(0, 16);
const index = { words, models, version };
const rowsFor = (w: string) => unpack(packed, words.indexOf(w), m);
const checked = (raw: unknown) => {
  const f = parseFinding(raw);
  return evidence(index, rowsFor(f.word), f);
};
const seen = new Set<string>();
function approve(raw: unknown) {
  const result = checked(raw);
  const id = key(result.finding);
  if (seen.has(id)) throw new Error('Already in Learnings');
  seen.add(id);
  return result;
}
if (!fake) {
  study.reviewed = approved.map(approve);
  for (const w of examples) study.examples[w].rows = rowsFor(w);
  if (words[study.examples.sicily.rows[ids[0]][0]] !== 'sickly') throw new Error('Revisit the Sicily question for this edition');
  words.forEach((w, j) => {
    if (!w.endsWith('ly') || !categories[category[j]].startsWith('noun.')) return;
    study.nouns.push(j);
    study.counts.push(rowsFor(w).map((row) => endings(words, row)));
  });
  if (words.includes('sicilian') && words.includes('sickly')) {
    const sicilianId = words.indexOf('sicilian');
    const sicklyId = words.indexOf('sickly');
    const sicilyId = words.indexOf('sicily');
    study.sicilyStory = {
      sicilianId,
      sicklyId,
      revSicilian: rowsFor('sicilian').map((row) => row.indexOf(sicilyId) + 1),
      revSickly: rowsFor('sickly').map((row) => row.indexOf(sicilyId) + 1),
    };
  }
  for (const [word, track] of [
    ['love', 'hate'],
    ['python', 'java'],
    ['crane', 'stork'],
  ]) {
    if (!words.includes(word) || !words.includes(track)) throw new Error('Missing direction example');
    const ranks = (a: string, b: string) => {
      const j = words.indexOf(b);
      return rowsFor(a).map((row) => row.indexOf(j) + 1);
    };
    const f = ranks(word, track);
    const back = ranks(track, word);
    if (!ids.some((i) => f[i]) || !ids.some((i) => back[i])) throw new Error('No replay for a direction example');
    study.directions.push({
      word,
      track,
      forward: f.filter(Boolean).length,
      first: f.filter((r) => r === 1).length,
      reverse: back.filter(Boolean).length,
    });
  }
}
if (!out) {
  if (fake) throw new Error('Review requires published data');
  console.log(JSON.stringify(approve(json(process.argv[3]))));
} else {
  mkdirSync(out, { recursive: true });
  const previous = readdirSync(out);
  if (out !== 'public/research' && previous.length) throw new Error('Choose an empty output directory');
  for (const file of previous) {
    if (!/^(index\.json|[a-f0-9]{16}-(study\.json|[0-9]+\.bin))$/.test(file)) throw new Error('Unexpected file in research output');
  }
  for (const file of previous) unlinkSync(`${out}/${file}`);
  const write = (file: string, content: string | Uint8Array) => writeFileSync(`${out}/${file}`, content, { flag: 'wx' });
  const bytes = new Uint8Array(packed.buffer);
  const stride = blockSize * m * NN * 2;
  for (let p = 0; p < bytes.length; p += stride) write(`${version}-${p / stride}.bin`, bytes.subarray(p, p + stride));
  write(`${version}-study.json`, JSON.stringify(study));
  write('index.json', JSON.stringify(index));
  console.log('Research', version, n, 'words', m, 'models', study.nouns.length, 'study nouns');
}
