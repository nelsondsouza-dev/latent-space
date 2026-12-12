export interface CardList {
  name: string; // the model, shown above the list only when two are side by side
  ids: number[]; // nearest first
}

// The word card: the word, its category, and its nearest words in the model on screen.
// While comparing, both models' lists sit side by side. Marked words stand out: the words
// that are new since the previous model, or the words both models share.
export class WordCard {
  private dot = document.createElement('i');
  private word = document.createElement('b');
  private cat = document.createElement('span');
  private note = document.createElement('p');
  private cols = document.createElement('div');

  constructor(
    private root: HTMLElement,
    private words: string[],
    private category: (word: number) => string,
    private cssColor: (word: number) => string,
    onWord: (word: number) => void,
    onClose: () => void,
  ) {
    const close = document.createElement('button');
    close.className = 'x';
    close.type = 'button';
    close.setAttribute('aria-label', 'Clear word');
    close.textContent = '×';
    close.addEventListener('click', onClose);
    const head = document.createElement('div');
    head.className = 'hd';
    head.append(this.dot, this.word, this.cat, close);
    this.note.className = 'note';
    this.cols.className = 'cols';
    this.cols.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-w]');
      if (b) onWord(Number(b.dataset.w));
    });
    root.inert = true;
    root.append(head, this.note, this.cols);
  }

  /** A word was chosen: show it now, its neighbours follow when they arrive. */
  open(word: number): void {
    this.dot.style.background = this.cssColor(word);
    this.word.textContent = this.words[word];
    this.cat.textContent = this.category(word);
    this.note.textContent = '';
    this.cols.replaceChildren();
    this.root.classList.add('on');
    this.root.inert = false;
  }

  close(): void {
    this.root.classList.remove('on');
    this.root.inert = true;
  }

  /** `fresh`: a new word, the chips rise in one after another; otherwise they are replaced in place. */
  fill(lists: CardList[], marked: Set<number>, note: string, fresh: boolean, animate: boolean): void {
    this.note.textContent = note;
    this.root.classList.toggle('two', lists.length > 1);
    this.cols.replaceChildren(
      ...lists.map((l) => {
        const col = document.createElement('div');
        if (lists.length > 1) col.append(Object.assign(document.createElement('h3'), { textContent: l.name }));
        const ol = document.createElement('ol');
        ol.append(
          ...l.ids.map((w, k) => {
            const li = document.createElement('li');
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.w = String(w);
            b.textContent = this.words[w];
            b.style.setProperty('--i', String(k));
            if (marked.has(w)) b.classList.add('mark');
            if (!fresh || !animate) b.classList.add('in');
            li.append(b);
            return li;
          }),
        );
        col.append(ol);
        return col;
      }),
    );
    if (fresh && animate) requestAnimationFrame(() => this.cols.querySelectorAll('button').forEach((b) => b.classList.add('in')));
  }
}
