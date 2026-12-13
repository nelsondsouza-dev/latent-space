const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  vm = require('node:vm');
const read = (p) => fs.readFileSync('dist/lab/' + p, 'utf8');
const { graph, atlas } = vm.runInNewContext(read('seed.js') + '\n' + read('paths.js') + '\n;({graph,atlas})');
const { words, models, chunks, samples } = atlas,
  ids = new Map(words.map((w, i) => [w, i]));
const sources = require('./public/data/models.json').models;
let n = 0,
  tally = 0;
for (let [i, m] of models.entries()) {
  const data = fs.readFileSync('public/data/' + m.nn);
  for (let [w, row] of Object.entries(chunks[i])) {
    for (let k = 0; k < 10; k++) assert.equal(row[k], data.readUInt16LE(20 * +w + k * 2));
    n++;
  }
  const depth = fs.readFileSync('public/data/' + sources[i].depth.nn);
  for (let [topic, word] of ['bank', 'milk', 'home', 'love', 'cat'].entries()) {
    for (let [step, row] of samples[i].rows[topic].entries()) {
      for (let k = 0; k < 10; k++) assert.equal(row[k], words[depth.readUInt16LE((words.length * step + ids.get(word)) * 20 + 2 * k)]);
      tally++;
    }
  }
}
const count = (a, b, k = 10) => models.filter((m, i) => graph.routes(i, a, b, k).length).length;
assert.equal(count('home', 'kitchen'), 17);
assert.equal(count('kitchen', 'home'), 4);
assert.equal(count('coffee', 'moon'), 1);
assert.equal(count('bank', 'river'), 12);
assert.equal(count('bank', 'money'), 13);
assert.equal(models.filter((m, i) => graph.row(i, 'love').includes('hate')).length, 27);
assert.equal(models.filter((m, i) => graph.row(i, 'mother')[0] === 'father').length, 15);
assert.equal(models.filter((m, i) => graph.row(i, graph.row(i, 'tomorrow')[0])[0] === 'tomorrow').length, 25);
for (const [i, sequence] of [
  [0, ['rain', 'snow', 'winter', 'night', 'dawn']],
  [2, ['milk', 'honey', 'sugar']],
]) {
  const data = fs.readFileSync('public/data/' + models[i].nn);
  for (let j = 1; j < sequence.length; j++)
    assert.ok(Array.from({ length: 10 }, (_, k) => words[data.readUInt16LE(ids.get(sequence[j - 1]) * 20 + k * 2)]).includes(sequence[j]));
}
console.log(n, 'default and', tally, 'sampled rankings matched raw files. Chapter examples passed.');
