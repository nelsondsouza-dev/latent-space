// The five research notes, as published, and the numbers behind their charts.

export interface Note {
  slug: string;
  date: string;
  /** The headline number, and the share of agreement that sets its weight. */
  n: string;
  s: number;
  title: string;
  find: string;
  short: string;
  miss: string;
  did: string;
  failed: string;
  limit: string;
}

export interface Extra {
  toy: 'dots' | 'records' | 'report' | 'bridge';
  run?: 'f' | 'e';
  try: string;
}

export interface Figure {
  title: string;
  cap: string;
  /** Rows of [label, value, out of, highlighted]. */
  bars?: [string, number, number, number][];
  /** Before-and-after lines of [label, before %, after %]. */
  shift?: [string, number, number][];
  /** One bar split into parts of [label, size]. */
  parts?: [string, number][];
}

export const NOTES: Note[] = [
  {
    slug: 'shared-ai-mistakes',
    date: '21 December 2026',
    n: '60%',
    s: 0.6,
    title: 'Can I predict a large language model’s exact mistake?',
    find: 'Four questions repaired most shared mistakes',
    short: 'Two models gave the same wrong answer 530 times. Asking four linked questions fully fixed 318 of them.',
    miss: 'It also made 8 new shared mistakes, and a fourth model didn’t improve at all.',
    did: 'I wrote short made-up race reports and asked two small models who won. Then I asked who lost, reversed every result in the report, and asked both again. An answer that comes from the facts flips when they flip. One that comes from a favourite name doesn’t.',
    failed:
      'I had set a pass mark across all the models, and it failed: Qwen3 0.6B stayed at 51%. Eight new shared mistakes appeared, and 204 answers that had been reliably right stopped being reliable.',
    limit:
      'The races are invented, the names are single words and the models are small. This repairs mistakes after asking four questions. It doesn’t yet predict them.',
  },
  {
    slug: 'shared-defaults',
    date: '21 December 2026',
    n: '257/257',
    s: 1,
    title: 'Sometimes the song title makes no difference',
    find: 'Ignoring the song title was always wrong',
    short: 'On 257 songs, a model gave the same artist it gives when the title is left blank. All 257 were wrong.',
    miss: 'Rewording cut the shared mistakes, but none of them became right for both models.',
    did: 'I asked three models for the artist behind 1,331 chart songs, then asked again with the title removed. If the answer stays the same, the title wasn’t used.',
    failed:
      'Adding the word “solo” cut shared mistakes from 209 to 77. None of the 209 became right for both models, 32 new shared mistakes appeared, and many replies became unusable.',
    limit: 'This is an exploratory sample from one chart archive. Gaps and errors in the catalogues are possible.',
  },
  {
    slug: 'competing-facts',
    date: '22 December 2026',
    n: '89%',
    s: 0.892,
    title: 'When relevant facts compete',
    find: 'Less to read, more right answers',
    short: 'Given only the minute being asked about, both models were right on 371 of 416 football questions, up from 306.',
    miss: 'Twenty answers that had been right became wrong.',
    did: 'Each match report held two goals. I asked who assisted one of them, first with the whole report and then with only the minute in question.',
    failed:
      'The gain of 85 came with 20 losses. My forecast of which wrong player they would name didn’t catch a single case. In a second test, a small model named 33 of 137 shared wrong film directors in advance, but it also matched 43 right answers.',
    limit: 'I knew which minute to keep. A real system would have to work that out first. The example shown was chosen after scoring.',
  },
  {
    slug: 'forward-reverse-recall',
    date: '22 December 2026',
    n: '0/256',
    s: 0,
    title: 'A model can recall a fact in one direction and fail in the other',
    find: 'It knew every fact forwards and none backwards',
    short: 'A small model recalled 256 of 256 facts in the direction it learned them. Asked the other way round, it got none.',
    miss: 'Reading the weights directly found 159 of them, but using that everywhere broke 120 answers it already had right.',
    did: 'I trained a small model on invented facts of the form “A leads to B”, then asked which A leads to B.',
    failed:
      'A direct readout of the frozen weights recovered 159 of the 256 missing names. Used for every question, it broke 120 of 128 answers the model already had right. A separate attempt to teach a model when to decline also missed its pass mark.',
    limit:
      'The model has 146 million parameters and the facts are synthetic. The missing names had never been in the answer position during training, which the next note tests.',
  },
  {
    slug: 'twin-world-reversal',
    date: '23 December 2026',
    n: '0/768',
    s: 0,
    title: 'Balanced exposure still gave zero paired reversals',
    find: 'Balancing the training didn’t fix it',
    short: 'I gave every name equal practice as question and answer. Across 72 training runs, six versions of the model each got 0 of 768 reversed pairs.',
    miss: 'A separate part got them all, but it was trained on those same reversed facts, so it doesn’t count as working backwards.',
    did: 'I built pairs of matching invented worlds in which every name appears equally often as a question and as an answer. The same question has a different right answer in each world, so guessing can’t pass.',
    failed:
      'All six versions missed the pass mark. Where the standard model went wrong, it often repeated the fact forwards instead: 1,318 of 3,072 questions.',
    limit: 'One model size, three random seeds and synthetic facts. It doesn’t show that a language model can’t learn to work backwards.',
  },
];

/** The experiment to try on each note's page. */
export const EXTRA: Extra[] = [
  { toy: 'dots', try: 'Can four questions fix them?' },
  { toy: 'records', try: 'Hide the titles yourself' },
  { toy: 'report', try: 'Cover the other goal' },
  { toy: 'bridge', run: 'f', try: 'Send the facts across' },
  { toy: 'bridge', run: 'e', try: 'Try coming back' },
];
// the numbers behind each note, redrawn from its published figures
export const FIGS: Figure[][] = [
  [
    {
      title: 'The wording decides it',
      bars: [
        ['“finished just after”', 72, 128, 1],
        ['“was slower than”', 6, 128, 0],
      ],
      cap: 'How often both models named the loser as the winner. The races were the same; only the wording changed. Just one of the 72 became right for both.',
    },
    {
      title: 'The same method on four models',
      shift: [
        ['Qwen3 1.7B', 66.4, 97.0],
        ['OLMo 2 1B', 50.4, 76.2],
        ['Pythia 1.4B', 31.1, 36.3],
        ['Qwen3 0.6B', 51.2, 51.1],
      ],
      cap: 'Right answers when asked directly, then with the four questions. 6,144 answers for each model.',
    },
  ],
  [
    {
      title: 'Where 209 shared mistakes went',
      parts: [
        ['still the same wrong answer', 45],
        ['the two models now disagree', 110],
        ['no usable reply', 54],
      ],
      cap: 'What happened after adding the word “solo” to the question. None of the 209 became right for both models.',
    },
  ],
  [
    {
      title: 'Take away the goal that gets in the way',
      bars: [
        ['The whole report', 306, 416, 0],
        ['Only the minute asked about', 371, 416, 1],
      ],
      cap: 'Questions both models got right. 85 were gained and 20 were lost.',
    },
  ],
  [
    {
      title: 'The fact is in there',
      bars: [
        ['Asked forwards', 256, 256, 0],
        ['Asked backwards', 0, 256, 1],
        ['Read straight from the weights', 159, 256, 0],
      ],
      cap: 'The same 256 facts, three ways. Reading the weights finds many of the missing names, but the model can’t say them.',
    },
  ],
  [
    {
      title: 'Right answers when asked backwards',
      bars: [
        ['The standard model', 0, 3072, 1],
        ['The best of five redesigned versions', 29, 3072, 1],
        ['A separate part, trained on the reversed facts', 3072, 3072, 0],
      ],
      cap: 'Single questions. To count as a reversed pair, both twin worlds had to be right, and no version managed one.',
    },
    {
      title: 'What the standard model said instead',
      parts: [
        ['the same fact, forwards', 1318],
        ['another name of the right kind', 1126],
        ['a name of the wrong kind', 275],
        ['something not on the list', 353],
      ],
      cap: 'All 3,072 of its wrong answers. This check was designed after the results were in.',
    },
  ],
];
