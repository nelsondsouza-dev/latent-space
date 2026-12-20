export const pair = ['deepseek-r1-distill-llama-70b', 'gemma-3-27b-pt'] as const;
export const examples = ['sicily', 'italy', 'july'];
export const blockSize = 128;
export type Finding = { version: string; word: string; track: string; models: [string, string] };
export type Index = {
  version: string;
  words: string[];
  models: { id: string; name: string; layer: number }[];
};
export type Rows = number[][];
export type SicilyStory = {
  sicilianId: number;
  sicklyId: number;
  revSicilian: number[];
  revSickly: number[];
};
export type Study = {
  nouns: number[];
  counts: number[][];
  examples: Record<string, { rows: Rows; depth: { layer: number; row: number[] }[][] }>;
  directions: { word: string; track: string; forward: number; reverse: number; first: number }[];
  reviewed: ReturnType<typeof evidence>[];
  sicilyStory?: SicilyStory;
};

export function key(f: Finding) {
  return JSON.stringify([f.version, f.word, f.track, ...[...f.models].sort()]);
}
export function parseFinding(raw: unknown): Finding {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).sort().join() !== 'models,track,version,word')
    throw new Error('Expected only word, track, version and models');
  const f = raw as Finding;
  if (
    !Array.isArray(f.models) ||
    f.models.length !== 2 ||
    f.models[0] === f.models[1] ||
    f.word === f.track ||
    ![f.word, f.track, f.version, ...f.models].every((s) => typeof s === 'string' && s.length > 0 && s.length <= 100)
  )
    throw new Error('Invalid finding');
  return f;
}
export function evidence(index: Index, rows: Rows, raw: unknown) {
  const f = parseFinding(raw);
  if (f.version !== index.version) throw new Error('Different data version');
  const target = index.words.indexOf(f.track);
  const [a, b] = f.models.map((id) => index.models.findIndex((m) => m.id === id));
  if (a < 0 || b < 0 || target < 0 || !index.words.includes(f.word)) throw new Error('Unknown word or model');
  const ranks = rows.map((row) => row.indexOf(target) + 1);
  if (!ranks[a] && !ranks[b]) throw new Error('Track a neighbour in at least one selected list');
  return {
    finding: f,
    layers: [index.models[a].layer, index.models[b].layer],
    ranks: [ranks[a], ranks[b]],
    shared: rows[a].filter((id) => rows[b].includes(id)).length,
    seen: ranks.filter(Boolean).length,
    first: ranks.filter((r) => r === 1).length,
  };
}
export function unpack(block: Uint16Array, offset: number, models: number): Rows {
  return Array.from({ length: models }, (_, i) => {
    const start = (offset * models + i) * 10;
    return Array.from(block.subarray(start, start + 10));
  });
}
export const endings = (words: string[], row: number[]) => row.filter((i) => words[i].endsWith('ly')).length;
export function link(f: Finding) {
  return `./compare.html#${new URLSearchParams({ w: f.word, track: f.track, m: f.models[0], vs: f.models[1], version: f.version })}`;
}
export function draft(f: Finding) {
  const url = new URL('https://github.com/nelsondsouza-dev/latent-space/issues/new');
  url.searchParams.set('title', `Finding · ${f.word} → ${f.track}`);
  url.searchParams.set(
    'body',
    [
      'What surprised me (add your observation here)',
      '',
      'What might challenge it?',
      '',
      new URL(link(f), 'https://adaptiveweights.com/').href,
      '',
      JSON.stringify(parseFinding(f)),
    ].join('\n'),
  );
  return url.href;
}
