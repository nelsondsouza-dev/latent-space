// The /questions/ pages: short answers to common questions, with every number worked out from the published data.
import type { Model, Models } from '../src/data';
import { AUTHOR, esc, type PageShell, SITE } from './seo-page';

export interface Atlas {
  catalog: Models;
  words: string[];
  /** The ten closest words to a word in one model, closest first. */
  closest: (model: number, word: number) => number[];
  /** The same at each sampled layer of a model. */
  byLayer: (model: number, word: number) => number[][];
}

interface Question {
  slug: string;
  question: string;
  title: string;
  description: string;
  /** Answers the question on its own, wherever it is quoted. */
  answer: string;
  body: string;
}

const median = (list: number[]) => {
  const sorted = [...list].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
};
const count = (n: number) => n.toLocaleString('en-US');
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const percent = (v: number) => `${Math.round(v * 100)}%`;
const paper = (href: string, text: string) => `<a href="${href}" rel="noopener noreferrer">${text}</a>`;

function facts({ catalog, words, closest, byLayer }: Atlas) {
  const { models, similarity, shared_neighbours: shared } = catalog;
  const id = new Map(words.map((word, i) => [word, i]));
  const idOf = (word: string) => {
    const found = id.get(word);
    if (found === undefined) throw new Error(`The question pages need the word “${word}”`);
    return found;
  };

  /** How many models put each word first, most votes first. */
  const votes = (word: string) => {
    const tally = new Map<string, number>();
    for (let m = 0; m < models.length; m++) {
      const first = words[closest(m, idOf(word))[0]];
      tally.set(first, (tally.get(first) ?? 0) + 1);
    }
    return [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };

  let unanimous = 0;
  for (let w = 0; w < words.length; w++) {
    const first = closest(0, w)[0];
    if (models.every((_, m) => closest(m, w)[0] === first)) unanimous++;
  }

  const pairs = models.flatMap((a, i) => models.slice(i + 1).map((b, k) => ({ a, b, cka: similarity[i][i + 1 + k], shared: shared[i][i + 1 + k] })));
  const between = (from: number, to: number) => {
    const inside = ({ params }: Model) => params >= from * 1e9 && params < to * 1e9;
    const list = pairs.filter(({ a, b }) => a.lab !== b.lab && inside(a) && inside(b));
    return { pairs: list.length, shared: median(list.map((p) => p.shared)) };
  };

  const king = models.map((model, m) => {
    const rank = (list: number[]) => list.indexOf(idOf('queen')) + 1;
    const ranks = model.depth ? byLayer(m, idOf('king')).map(rank) : [];
    return { model, first: words[closest(m, idOf('king'))[0]], rank: rank(closest(m, idOf('king'))), seen: ranks.filter(Boolean).length, layers: ranks.length };
  });

  return { models, words, votes, unanimous, pairs, between, king };
}

const tally = (list: Array<[string, number]>, of: number) => list.map(([word, n]) => `<b>${esc(word)}</b> in ${n} of ${of}`).join(', ');

export function questions(atlas: Atlas): Question[] {
  const { models, words, votes, unanimous, pairs, between, king } = facts(atlas);
  const n = models.length;
  const all = count(words.length);
  const apple = votes('apple');
  const middle = median(pairs.map((p) => p.shared));
  const byShared = [...pairs].sort((a, b) => a.shared - b.shared);
  const [least, most] = [byShared[0], byShared[byShared.length - 1]];
  const [small, mid, large] = [between(0, 5), between(5, 20), between(20, Number.POSITIVE_INFINITY)];
  const queenFirst = king.filter((k) => k.first === 'queen').length;
  const kingsFirst = king.filter((k) => k.first === 'kings').length;
  const queenNear = king.filter((k) => k.rank).length;
  const lost = king.filter((k) => k.layers && k.seen < k.layers).length;
  const measured = `<h2>How this was measured</h2>
<p>Each of ${all} common English words was put in the same sentence, “The word is …”, and read by ${n} open-weight models. The model’s numbers for the word’s last token were standardised, then compared by cosine similarity, and the ten closest words were kept. Unless a table lists several layers, a model is read at the one where neighbours best match WordNet’s categories. The code is <a href="https://github.com/nelsondsouza-dev/latent-space" rel="noopener noreferrer">open source</a> and the word data is CC BY-SA 4.0.</p>`;

  return [
    {
      slug: 'what-is-latent-space',
      question: 'What is latent space?',
      title: 'What is latent space? A plain answer, with a real map',
      description: `Latent space is where an AI model keeps what words mean to it, as points. A plain explanation with real examples from ${n} language models.`,
      answer: `Latent space is the space of numbers an AI model uses inside itself to represent what it reads. Each word becomes a point with hundreds or thousands of coordinates, and words the model treats as alike sit close together. Nobody draws this map: it forms while the model is trained.`,
      body: `<h2>What does “close” look like?</h2>
<p>Take one word and ask which other word’s point is nearest. Across ${n} open-weight language models, the closest word to “apple” is ${tally(apple, n)}. For “bank” it is ${tally(votes('bank'), n)}. For “python” it is ${tally(votes('python'), n)}, so most of these models file it with programming before snakes.</p>
<p>The models were never given a list of synonyms. Closeness comes from how words are used in the text they were trained on, which is why a closest word can be a plural, a synonym, an opposite or only a word that keeps the same company.</p>
<h2>Is latent space the same as an embedding?</h2>
<p>Not quite. An embedding is the list of numbers for one thing, such as a word. Latent space is the space all those lists live in. A language model also has more than one: every layer moves the points, so “the” latent space of a model depends on where you look.</p>
<h2>Is it the same in every model?</h2>
<p>No. Two of these models typically share ${percent(middle)} of a word’s ten closest words. <a href="/questions/do-ai-models-agree/">See how far they agree</a>.</p>
<h2>Can you see it?</h2>
<p>Only a flattened view. A space with thousands of directions cannot be drawn, so a map squeezes it into three and some distances bend. That is why the lists of closest words here are worked out in the full space and not measured on the picture. <a href="/explore">Fly through all ${all} words in 3D</a>, or <a href="/words/">look up a single word</a>.</p>
${measured}`,
    },
    {
      slug: 'do-ai-models-agree',
      question: 'Do AI models share one map of meaning?',
      title: `Do AI models share one map of meaning? ${n} compared`,
      description: `Partly. Two of ${n} open language models typically share ${percent(middle)} of a word’s ten closest words. Bigger models agree more, up to a point.`,
      answer: `Partly. Across ${n} open-weight language models and ${all} English words, two models typically share ${percent(middle)} of a word’s ten closest words. All ${n} name the same closest word for only ${count(unanimous)} words, ${percent(unanimous / words.length)} of them.`,
      body: `<h2>Which models agree most, and least?</h2>
<p>Of ${pairs.length} pairs, ${esc(most.a.name)} and ${esc(most.b.name)} agree most: they share ${pct(most.shared)} of neighbours. ${esc(least.a.name)} and ${esc(least.b.name)} agree least, at ${pct(least.shared)}. The closest pairs are often relatives, one trained from the other or from the same base.</p>
<h2>Do bigger models agree more?</h2>
<p>Up to a point. The table takes only pairs from different labs, so that family ties count less.</p>
<div class="table-wrap"><table><thead><tr><th scope="col">Size of both models</th><th scope="col" class="num">Pairs</th><th scope="col" class="num">Typical share of neighbours in common</th></tr></thead><tbody>
<tr><td>Under 5 billion parameters</td><td class="num">${small.pairs}</td><td class="num">${pct(small.shared)}</td></tr>
<tr><td>5 to 20 billion</td><td class="num">${mid.pairs}</td><td class="num">${pct(mid.shared)}</td></tr>
<tr><td>20 billion and over</td><td class="num">${large.pairs}</td><td class="num">${pct(large.shared)}</td></tr>
</tbody></table></div>
<h2>Is this the platonic representation hypothesis?</h2>
<p>It bears on it. ${paper('https://arxiv.org/abs/2405.07987', 'Huh and colleagues (2024)')} proposed that models grow alike as they get larger and better, as if they were all learning one picture of the world. Here the smallest models do agree least, but past about 5 billion parameters agreement stops rising. This is an after-the-fact look at ${n} models and single words, not a test designed to settle the question.</p>
<h2>See it for yourself</h2>
<p><a href="/compare">Compare two models on any word</a>, or browse <a href="/models/">all ${n} models</a>.</p>
${measured}
<p>“Typical” means the median pair.</p>`,
    },
    {
      slug: 'king-and-queen',
      question: 'Is “queen” the closest word to “king”?',
      title: `Is “queen” closest to “king”? What ${n} AI models say`,
      description: `In ${queenFirst} of ${n} open language models “queen” is the closest word to “king”. See every model’s answer, and where queen disappears.`,
      answer: `Often, but not always. “Queen” is the closest word to “king” in ${queenFirst} of ${n} open-weight language models, and “kings” is closest in ${kingsFirst}. Queen is among the ten closest words in ${queenNear} of the ${n}.`,
      body: `<h2>Where does queen go?</h2>
<p>It depends on the layer. A language model reads a word through dozens of layers, and each one moves the points. In ${lost} of ${n} models, “queen” drops out of the ten words closest to “king” in at least one of the layers sampled here. <a href="/#watch">A four-minute film</a> follows her through one model. The last column counts the sampled layers where “queen” is among the ten closest words.</p>
<div class="table-wrap"><table><thead><tr><th scope="col">Model</th><th scope="col">Closest to “king”</th><th scope="col" class="num">Place of “queen”</th><th scope="col" class="num">Layers with “queen”</th></tr></thead><tbody>
${king
  .map(
    (k) =>
      `<tr><td><a href="/models/${esc(k.model.id)}/">${esc(k.model.name)}</a></td><td>${esc(k.first)}</td><td class="num">${k.rank || 'not in ten'}</td><td class="num">${k.layers ? `${k.seen} of ${k.layers}` : 'not sampled'}</td></tr>`,
  )
  .join('\n')}
</tbody></table></div>
<h2>What about king − man + woman = queen?</h2>
<p>That famous sum comes from ${paper('https://aclanthology.org/N13-1090/', 'Mikolov, Yih and Zweig (2013)')}, who found that simple arithmetic on word vectors can land near the right word. This page asks an easier question: with no arithmetic at all, which word is nearest to “king”? It does not test the sum.</p>
<h2>See it for yourself</h2>
<p><a href="/words/king/">The full lists for “king”</a>, <a href="/words/queen/">the lists for “queen”</a>, or <a href="/explore?w=king">“king” on the 3D map</a>.</p>
${measured}`,
    },
  ];
}

/** Every page under /questions/, the list first. Stand-in data has no real answers, so it gets the list page only. */
export function questionPages(atlas: Atlas, standIn = false): Array<PageShell & { path: string }> {
  const list = standIn ? [] : questions(atlas);
  const n = atlas.catalog.models.length;
  const home = { name: 'Latent Space', href: '/' };
  const hub = { name: 'Questions', href: '/questions/' };
  const pages = list.map((q) => {
    const url = `${SITE}/questions/${q.slug}/`;
    const others = list.filter((other) => other !== q).map((other) => `<li><a href="/questions/${other.slug}/">${esc(other.question)}</a></li>`);
    return {
      path: `questions/${q.slug}/index.html`,
      title: q.title,
      description: q.description,
      canonical: url,
      ogType: 'article',
      breadcrumbs: [home, hub, { name: q.question, href: `/questions/${q.slug}/` }],
      jsonLd: [
        {
          '@type': 'Article',
          '@id': url,
          url,
          headline: q.question,
          name: q.question,
          description: q.description,
          inLanguage: 'en',
          author: AUTHOR,
          isPartOf: { '@id': `${SITE}/#website` },
          image: `${SITE}/og.png`,
        },
      ],
      body: `<h1>${esc(q.question)}</h1>
<div class="answer"><p>${q.answer}</p></div>
<p class="meta">By <a href="https://www.nelsondsouza.dev">Nelson Dsouza</a>, from the Adaptive Weights word data</p>
${q.body}
<h2>More questions</h2>
<ul class="chips">${others.join('')}</ul>`,
    };
  });
  const shared = [
    {
      question: 'What is the reversal curse?',
      answer:
        'A language model that learns “A is B” often cannot answer when asked the other way round. In one experiment here, a small model recalled 256 of 256 invented facts forwards and none backwards. Giving every name equal practice in both positions did not fix it: six versions scored 0 of 768.',
      links:
        '<a href="/research-notes/forward-reverse-recall">Read the first experiment</a> or <a href="/research-notes/twin-world-reversal">the balanced one</a>.',
    },
    {
      question: 'Why do different AI models make the same mistake?',
      answer:
        'Sometimes the wording of the question pulls them the same way. In one test here, two models gave the same wrong answer 530 times, and asking four linked questions fully fixed 318 of those. It also made 8 new shared mistakes.',
      links: '<a href="/research-notes/shared-ai-mistakes">Read the experiment</a>.',
    },
  ];
  const url = `${SITE}/questions/`;
  return [
    {
      path: 'questions/index.html',
      title: 'How AI models store meaning: questions and answers',
      description: `Short answers about latent space, word embeddings and the reversal curse, with numbers measured on ${n} open language models.`,
      canonical: url,
      breadcrumbs: [home, hub],
      pageType: 'CollectionPage',
      jsonLd: [],
      body: `<h1>Questions about how AI models store meaning</h1>
${list.map((q) => `<section><h2><a href="/questions/${q.slug}/">${esc(q.question)}</a></h2><p>${q.answer}</p></section>`).join('\n')}
${shared.map((q) => `<section><h2>${q.question}</h2><p>${q.answer} ${q.links}</p></section>`).join('\n')}`,
    },
    ...pages,
  ];
}
