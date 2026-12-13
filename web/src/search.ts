/** Case-folded word lookup: an exact match first, else the shortest word that starts with the query (or contains it, from 3 letters). */
export class WordIndex {
  // Built on the first search, not at boot.
  private lower: string[] | null = null;
  private exact: Map<string, number> | null = null;

  constructor(private words: string[]) {}

  /** A trace must never silently substitute a longer or similar word. */
  lookup(q: string): number {
    this.lower ??= this.words.map((w) => w.toLowerCase());
    this.exact ??= new Map(this.lower.map((w, i) => [w, i]));
    return this.exact.get(q) ?? -1;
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
      if (w.startsWith(q) || (q.length >= 3 && w.includes(q))) {
        best = i;
        bestLen = w.length;
      }
    }
    return best;
  }
}

const TYPE_DELAY = 220; // ms of quiet before a typed query runs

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
    input.addEventListener('input', () => {
      clearTimeout(this.timer);
      const q = this.query();
      this.timer = window.setTimeout(() => this.run(q), q ? TYPE_DELAY : 0);
    });
    input.addEventListener('keydown', (e) => {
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

  get typing(): boolean {
    return document.activeElement === this.input;
  }

  find(q: string): number {
    return this.index.find(q);
  }

  /** Put the cursor in the field. */
  focus(): void {
    this.input.focus();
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

  private run(q: string): void {
    this.input.classList.remove('miss');
    if (!q) {
      if (this.on.focused() >= 0) this.on.clear();
      return;
    }
    const idx = this.index.find(q);
    if (idx < 0) {
      if (this.on.focused() >= 0) this.on.clear();
      this.input.classList.add('miss');
    } else if (idx !== this.on.focused()) this.on.focus(idx);
  }
}
