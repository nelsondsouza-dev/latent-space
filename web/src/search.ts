/** Case-folded word lookup: an exact match first, else the shortest word that starts with the query (or contains it, from 3 letters). */
export class WordIndex {
  // Built on the first search, not at boot.
  private lower: string[] | null = null;
  private exact: Map<string, number> | null = null;

  constructor(private words: string[]) {}

  private ensure(): string[] {
    if (this.lower) return this.lower;
    const lower = new Array<string>(this.words.length);
    const exact = new Map<string, number>();
    for (let i = 0; i < this.words.length; i++) {
      const w = this.words[i].toLowerCase();
      lower[i] = w;
      exact.set(w, i);
    }
    this.lower = lower;
    this.exact = exact;
    return lower;
  }

  /** A trace must never silently substitute a longer or similar word. */
  lookup(q: string): number {
    this.ensure();
    return this.exact?.get(q) ?? -1;
  }

  /** Index of the best match for a lower-case query, or -1. */
  find(q: string): number {
    const hit = this.lookup(q);
    if (hit >= 0) return hit;
    const lower = this.lower ?? [];
    let best = -1;
    let bestLen = Infinity;
    for (let i = 0; i < lower.length; i++) {
      const w = lower[i];
      if (w.length >= bestLen) continue;
      if (q.length >= 3 ? w.includes(q) : w.startsWith(q)) {
        best = i;
        bestLen = w.length;
      }
    }
    return best;
  }
}

const TYPE_DELAY = 220; // ms of quiet before guessing a partial word
const EXACT_DELAY = 140; // let typing continue through a match, e.g. rain in rainbow

export interface SearchHandlers {
  /** The word now in focus, or -1. */
  focused(): number;
  focus(word: number): void;
  clear(): void;
}

/** The search field: typing finds a word and focuses it; an empty field clears the focus. */
export class Search {
  private timer = 0;

  constructor(
    private input: HTMLInputElement,
    private index: WordIndex,
    private words: string[],
    private on: SearchHandlers,
  ) {
    const update = (event: Event) => {
      clearTimeout(this.timer);
      input.classList.toggle('miss', false);
      const { data, isComposing } = event as InputEvent;
      if (isComposing) return;
      const q = this.query();
      let delay = q ? TYPE_DELAY : 0;
      if (q.length >= 3 && index.lookup(q) >= 0) delay = data?.trim().toLowerCase() === q ? 0 : EXACT_DELAY;
      this.timer = window.setTimeout(() => this.run(q), delay);
    };
    input.addEventListener('input', update);
    input.addEventListener('compositionend', update);
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') {
        clearTimeout(this.timer);
        this.run(this.query());
        if (!input.classList.contains('miss')) input.blur();
      } else if (e.key === 'Escape') {
        e.stopPropagation(); // the window handler is for Escape outside the field
        clearTimeout(this.timer);
        input.value = '';
        input.blur();
        this.run('');
      }
    });
  }

  /** Show a word in the field without searching (it was chosen elsewhere). */
  show(word: number): void {
    clearTimeout(this.timer);
    this.input.value = this.words[word];
    this.input.classList.remove('miss');
  }

  /** Empty the field and drop the focus. */
  dismiss(): void {
    clearTimeout(this.timer);
    this.input.value = '';
    this.input.classList.remove('miss');
    this.on.clear();
  }

  private query(): string {
    return this.input.value.trim().toLowerCase();
  }

  run(q: string): void {
    const idx = q ? this.index.find(q) : -1;
    this.input.classList.toggle('miss', !!q && idx < 0);
    if (idx === this.on.focused()) return;
    if (idx < 0) this.on.clear();
    else this.on.focus(idx);
  }
}
