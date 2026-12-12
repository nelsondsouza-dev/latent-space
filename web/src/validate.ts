import type { Models, Words } from './data';

/** Neighbours listed per word in an nn file. */
export const NN = 10;

function fail(file: string, what: string): never {
  throw new Error(`${file}: ${what}`);
}

/** words.json: the three per-word arrays are as long as the word list, and every category index names a category. */
export function checkWords(w: Words, file = 'words.json'): void {
  const n = w.words.length;
  if (w.category.length !== n) fail(file, `category has ${w.category.length} entries for ${n} words`);
  if (w.senses.length !== n) fail(file, `senses has ${w.senses.length} entries for ${n} words`);
  const k = w.categories.length;
  for (let i = 0; i < n; i++)
    if (!(w.category[i] >= 0 && w.category[i] < k)) fail(file, `word ${i} has category ${w.category[i]}, but there are ${k} categories`);
}

/** models.json: at least one model, and each similarity matrix is M by M. */
export function checkModels(m: Models, file = 'models.json'): void {
  const size = m.models.length;
  if (size === 0) fail(file, 'no models');
  for (const key of ['similarity', 'shared_neighbours'] as const) {
    const rows = m[key];
    if (!Array.isArray(rows) || rows.length !== size || rows.some((row) => row.length !== size)) fail(file, `${key} is missing or not ${size} by ${size}`);
  }
}

/** A model's position file: Int16 xyz for every word. Checked before the typed array is built, which throws on an odd length. */
export function checkPositions(buf: ArrayBuffer, words: number, file: string): Int16Array {
  if (buf.byteLength !== words * 3 * 2) fail(file, `${buf.byteLength} bytes, expected ${words * 3 * 2} (${words} words * 3 Int16)`);
  return new Int16Array(buf);
}

/** A model's neighbour file: NN Uint16 word indices for every word, each below the word count. */
export function checkNeighbours(buf: ArrayBuffer, words: number, file: string, steps = 1): Uint16Array {
  const bytes = words * NN * 2 * steps;
  if (buf.byteLength !== bytes) fail(file, `${buf.byteLength} bytes, expected ${bytes}`);
  const rows = new Uint16Array(buf);
  for (let i = 0; i < rows.length; i++) if (rows[i] >= words) fail(file, `entry ${i} is word ${rows[i]}, but there are ${words} words`);
  return rows;
}
