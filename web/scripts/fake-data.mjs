// Writes contract-conforming stand-in data to public/data/fake/.
// Usage: node scripts/fake-data.mjs [modelCount=6] [wordCount=30000]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const M = Number(process.argv[2] ?? 6);
const N = Number(process.argv[3] ?? 30000);
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data', 'fake');
mkdirSync(out, { recursive: true });

let seed = 12345;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

const categories = ['animal', 'body', 'food', 'place', 'person', 'tool', 'feeling', 'idea', 'nature', 'motion'];
const C = categories.length;

const onset = ['b', 'd', 'f', 'g', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'z', 'br', 'tr', 'sh', 'st'];
const vowel = ['a', 'e', 'i', 'o', 'u', 'ai', 'ou'];
const coda = ['', 'n', 'r', 'l', 's', 'th', 'nd'];
const seen = new Set();
const words = [];
while (words.length < N) {
  const syl = 1 + Math.floor(rnd() * 3);
  let w = '';
  for (let s = 0; s < syl; s++) {
    w += onset[Math.floor(rnd() * onset.length)] + vowel[Math.floor(rnd() * vowel.length)];
  }
  w += coda[Math.floor(rnd() * coda.length)];
  if (!seen.has(w)) {
    seen.add(w);
    words.push(w);
  }
}
const category = Array.from({ length: N }, () => Math.floor(rnd() * C));
// A third of the words have one to four other senses, in categories other than their own.
const senses = category.map((c) => (rnd() < 0.33 ? Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => (c + 1 + Math.floor(rnd() * (C - 1))) % C) : []));

// Shared structure: category centres on a sphere, a few sub-clusters each, words
// scatter around their sub-cluster. Each model rotates, jitters and re-spreads it.
const subs = 5;
const unit = () => {
  const v = [gauss(), gauss(), gauss()];
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const centres = Array.from({ length: C }, () => unit().map((x) => x * 0.6));
const subOff = Array.from({ length: C * subs }, () => unit().map((x) => x * 0.22));
const sub = Array.from({ length: N }, () => Math.floor(rnd() * subs));
const base = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  const c = centres[category[i]];
  const o = subOff[category[i] * subs + sub[i]];
  for (let k = 0; k < 3; k++) base[i * 3 + k] = c[k] + o[k] + gauss() * 0.07;
}

const rotation = (a, b, c) => {
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  return [
    [ca * cb, ca * sb * sc - sa * cc, ca * sb * cc + sa * sc],
    [sa * cb, sa * sb * sc + ca * cc, sa * sb * cc - ca * sc],
    [-sb, cb * sc, cb * cc],
  ];
};

const lab = ['Meta', 'Google', 'Alibaba', 'Mistral', 'Microsoft', 'AI2', 'DeepSeek', 'Stanford'];
const family = ['Llama', 'Gemma', 'Qwen', 'Mistral', 'Phi', 'OLMo', 'DeepSeek', 'Pythia'];
const NN = 10;

// Ten nearest other words by distance in the model's own latent space, searched inside the word's
// sub-cluster. Stand-in for the pipeline's true neighbours: they differ from the 3D picture.
const nearest = (latent, groups) => {
  const out = new Uint16Array(N * NN);
  for (const g of groups) {
    for (const i of g) {
      const best = [];
      for (const j of g) {
        if (j === i) continue;
        const d = (latent[i * 3] - latent[j * 3]) ** 2 + (latent[i * 3 + 1] - latent[j * 3 + 1]) ** 2 + (latent[i * 3 + 2] - latent[j * 3 + 2]) ** 2;
        if (best.length < NN || d < best[NN - 1][0]) {
          best.push([d, j]);
          best.sort((a, b) => a[0] - b[0]);
          if (best.length > NN) best.pop();
        }
      }
      for (let k = 0; k < NN; k++) out[i * NN + k] = best[k]?.[1] ?? (i + k + 1) % N;
    }
  }
  return out;
};
const groups = Array.from({ length: C * subs }, () => []);
for (let i = 0; i < N; i++) groups[category[i] * subs + sub[i]].push(i);
const models = [];
const latents = [];
for (let m = 0; m < M; m++) {
  const id = `fake-${m}`;
  const R = rotation(m * 0.35, m * 0.2, m * 0.27);
  const jitterScale = 0.05 + 0.03 * m;
  const subJit = subOff.map(() => [gauss(), gauss(), gauss()].map((x) => x * jitterScale));
  const bin = new Int16Array(N * 3);
  const latent = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const j = subJit[category[i] * subs + sub[i]];
    const p = [0, 1, 2].map((k) => base[i * 3 + k] + j[k] + gauss() * 0.01);
    latent.set(p, i * 3);
    for (let k = 0; k < 3; k++) {
      const v = R[k][0] * p[0] + R[k][1] * p[1] + R[k][2] * p[2];
      bin[i * 3 + k] = Math.max(-32767, Math.min(32767, Math.round(v * 32767 * 0.85)));
    }
  }
  writeFileSync(join(out, `${id}.bin`), Buffer.from(bin.buffer));
  writeFileSync(join(out, `${id}.nn.bin`), Buffer.from(nearest(latent, groups).buffer));
  const a = (m / M) * Math.PI * 2 * 1.7 + rnd() * 0.5;
  const r = 0.35 + 0.55 * rnd();
  models.push({
    id,
    name: `${family[m % family.length]} ${1 + Math.floor(m / family.length)}`,
    lab: lab[m % lab.length],
    family: family[m % family.length],
    kind: 'base',
    params: [1, 3, 7, 8, 9, 14][m % 6] * 1e9,
    layer: 12 + (m % 4) * 4,
    pos: [Math.cos(a) * r, Math.sin(a) * r],
    file: `fake/${id}.bin`,
    nn: `fake/${id}.nn.bin`,
  });
  latents.push([Math.cos(a) * r, Math.sin(a) * r]);
}
const similarity = latents.map((p) => latents.map((q) => Math.round(Math.exp(-Math.hypot(p[0] - q[0], p[1] - q[1]) * 1.5) * 1000) / 1000));

writeFileSync(join(out, 'words.json'), JSON.stringify({ words, category, categories, senses }));
writeFileSync(join(out, 'models.json'), JSON.stringify({ models, similarity, shared_neighbours: similarity }));
console.log(`wrote ${M} models, ${N} words to ${out}`);
