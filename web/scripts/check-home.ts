// The home page states facts about the published lists in plain sentences. Check each one against the data before a release,
// so a new data edition cannot ship with an old claim. Usage: bun scripts/check-home.ts
import { readFileSync } from 'node:fs';
import type { Models, Words } from '../src/data';
import { NN } from '../src/validate';

const read = (file: string) => readFileSync(`public/data/${file}`);
const { words }: Words = JSON.parse(read('words.json').toString());
const { models }: Models = JSON.parse(read('models.json').toString());
const tables = models.map(({ nn }) => {
  const bytes = read(nn);
  return new Uint16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
});
const at = (word: string) => {
  const id = words.indexOf(word);
  if (id < 0) throw new Error(`“${word}” is not in the vocabulary`);
  return id;
};
const nearest = (model: string, word: string, count: number) => {
  const start = at(word) * NN;
  return [...tables[models.findIndex((m) => m.id === model)].subarray(start, start + count)].map((id) => words[id]).join(' ');
};
// How many models put each word first.
const votes = (word: string) => {
  const count: Record<string, number> = {};
  for (const table of tables) {
    const first = words[table[at(word) * NN]];
    count[first] = (count[first] ?? 0) + 1;
  }
  return count;
};
const agreed = words.filter((_, id) => tables.every((table) => table[id * NN] === tables[0][id * NN])).length;
const others = (count: Record<string, number>, ...known: string[]) => models.length - known.reduce((sum, word) => sum + (count[word] ?? 0), 0);

const claims: [string, unknown, unknown][] = [
  ['words', words.length, 30000],
  ['models', models.length, 28],
  ['words with one answer from every model', agreed, 2090],
  ['closest to sicily in Qwen2.5 72B', nearest('qwen2.5-72b', 'sicily', 4), 'sicilian italy tuscany palermo'],
  ['closest to sicily in DeepSeek R1 Distill Llama 70B', nearest('deepseek-r1-distill-llama-70b', 'sicily', 5), 'sickly sicilian filly merrily handily'],
  ['models that put sickly first', votes('sicily').sickly, 1],
  ['different first answers for apple', Object.keys(votes('apple')).length, 1],
  ['king: queen, kings, others', [votes('king').queen, votes('king').kings, others(votes('king'), 'queen', 'kings')].join(), '12,12,4'],
  ['models that put hate next to love', votes('love').hate, 3],
  ['different first answers for oregon', Object.keys(votes('oregon')).length, 14],
  ['closest to cat in Qwen2.5 72B', nearest('qwen2.5-72b', 'cat', 1), 'cats'],
];
const wrong = claims.filter(([, found, stated]) => found !== stated);
for (const [name, found, stated] of wrong) console.error(`${name}: the page says ${stated}, the data says ${found}`);
if (wrong.length) process.exit(1);
console.log(`Home page: ${claims.length} stated facts match the data`);
