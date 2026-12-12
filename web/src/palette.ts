// Restrained categorical palette in OKLCH, returned as linear sRGB because the
// renderer encodes to sRGB on output.
function oklchToLinear(l: number, c: number, hDeg: number): [number, number, number] {
  const h = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ].map((v) => Math.min(1, Math.max(0, v))) as [number, number, number];
}

// WordNet lexicographer files, ordered so related categories sit next to each
// other. Hue follows this order inside each part of speech, so a family of
// categories reads as one colour region instead of 45 unrelated colours.
const ORDER = [
  // nouns, living and material things: green-teal
  'noun.plant',
  'noun.animal',
  'noun.food',
  'noun.body',
  'noun.substance',
  'noun.object',
  // nouns, made and placed things: cyan-blue
  'noun.artifact',
  'noun.location',
  'noun.shape',
  'noun.phenomenon',
  'noun.quantity',
  // nouns, mind and language: blue-violet
  'noun.cognition',
  'noun.communication',
  'noun.feeling',
  'noun.motive',
  'noun.attribute',
  'noun.state',
  // nouns, people and events: violet-purple
  'noun.person',
  'noun.group',
  'noun.act',
  'noun.event',
  'noun.process',
  'noun.time',
  'noun.possession',
  'noun.relation',
  'noun.Tops',
  // verbs: red to yellow
  'verb.body',
  'verb.motion',
  'verb.contact',
  'verb.change',
  'verb.creation',
  'verb.consumption',
  'verb.weather',
  'verb.perception',
  'verb.cognition',
  'verb.emotion',
  'verb.communication',
  'verb.social',
  'verb.competition',
  'verb.possession',
  'verb.stative',
  // adjectives and adverbs: pink
  'adj.all',
  'adj.pert',
  'adj.ppl',
  'adv.all',
];
// Hue range per part of speech (OKLCH degrees).
const HUES: Record<string, [number, number]> = { noun: [150, 320], verb: [20, 105], adj: [340, 360], adv: [340, 360] };

export function categoryColors(names: string[]): { linear: [number, number, number]; css: string }[] {
  const rank = (n: string) => {
    const r = ORDER.indexOf(n);
    return r < 0 ? ORDER.length : r;
  };
  // Position within the part of speech, 0..1, by ORDER.
  const groups = new Map<string, string[]>();
  for (const n of [...names].sort((a, b) => rank(a) - rank(b))) {
    const pos = n.split('.')[0];
    groups.set(pos, [...(groups.get(pos) ?? []), n]);
  }
  return names.map((name) => {
    const pos = name.split('.')[0];
    const members = groups.get(pos) ?? [];
    const k = members.indexOf(name);
    const [h0, h1] = HUES[pos] ?? [0, 360];
    const hue = members.length > 1 ? h0 + ((h1 - h0) * k) / (members.length - 1) : h0;
    // Alternate lightness and chroma so neighbours in hue still differ.
    const lightness = [0.68, 0.78, 0.73][k % 3];
    const chroma = [0.16, 0.13, 0.145][k % 3];
    return {
      linear: oklchToLinear(lightness, chroma, hue),
      css: `oklch(${lightness} ${chroma} ${hue.toFixed(0)})`,
    };
  });
}
