import { closeButton, scrollCue } from './dom';
import { exportShareCard } from './share-card';

export interface CardList {
  name: string; // the model, shown above the list only when two are side by side
  ids: number[]; // nearest first
}

// How many of a word's other senses the card names before it says "+N".
const ALSO = 3;

// The word card: the word, its category, and its nearest words in the model on screen.
// While comparing, both models' lists sit side by side. Marked words stand out: the words
// that are new since the previous model, or the words both models share.
export class WordCard {
  private dot = document.createElement('i');
  private word = document.createElement('b');
  private cat = document.createElement('span');
  private also = document.createElement('p');
  private note = document.createElement('p');
  private cols = document.createElement('div');
  private fold = document.createElement('button');
  private actions = document.createElement('div');
  private share = document.createElement('button');
  private currentWord = -1;
  private lastLists: CardList[] = [];
  private lastMarked = new Set<number>();
  private lastNote = '';
  private shareTimer = 0;

  constructor(
    private root: HTMLElement,
    private words: string[],
    private category: (word: number) => string,
    private otherSenses: (word: number) => string[],
    private cssColor: (word: number) => string,
    onWord: (word: number) => void,
    onClose: () => void,
    private shareMeta: () => { layer: string | null; url: string } = () => ({ layer: null, url: 'adaptiveweights.com/explore' }),
  ) {
    const head = document.createElement('div');
    head.className = 'hd';
    this.fold.className = 'fold';
    this.fold.setAttribute('aria-controls', 'neighbours');
    this.cols.id = 'neighbours';
    this.fold.onclick = () => this.expand(this.fold.getAttribute('aria-expanded') !== 'true');
    head.append(this.dot, this.word, this.cat, this.fold, closeButton('Clear word', onClose));
    this.also.className = 'note';
    this.note.className = 'note';
    this.note.setAttribute('role', 'status');
    this.cols.className = 'cols';
    this.cols.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-w]');
      if (b) onWord(Number(b.dataset.w));
    });
    this.actions.className = 'actions';
    this.share.type = 'button';
    this.share.className = 'share';
    this.share.textContent = 'Share card';
    this.share.disabled = true;
    this.share.setAttribute('aria-live', 'polite');
    this.share.addEventListener('click', () => {
      void this.saveCard();
    });
    this.actions.append(this.share);
    root.inert = true;
    root.append(head, this.also, this.note, this.cols, this.actions);
    scrollCue(root);
  }

  private async saveCard(): Promise<void> {
    if (this.currentWord < 0 || !this.lastLists.length) return;
    clearTimeout(this.shareTimer);
    try {
      const { layer, url } = this.shareMeta();
      const outcome = await exportShareCard({
        word: this.words[this.currentWord],
        category: this.category(this.currentWord),
        lists: this.lastLists.map((l) => ({ model: l.name, words: l.ids.map((id) => this.words[id]) })),
        marked: new Set([...this.lastMarked].map((id) => this.words[id])),
        markKind: this.lastLists.length > 1 ? 'shared' : 'new',
        note: this.lastNote,
        layer,
        url,
      });
      this.share.textContent = outcome === 'copied' ? 'Copied' : 'Card saved';
    } catch {
      this.share.textContent = 'Could not save';
    }
    this.shareTimer = window.setTimeout(() => {
      this.share.textContent = 'Share card';
    }, 2400);
  }

  private expand(open: boolean) {
    this.root.scrollTop = 0;
    this.fold.setAttribute('aria-expanded', String(open));
    this.fold.textContent = open ? 'Hide lists' : 'Show lists';
  }

  /** A word was chosen: show it now, its neighbours follow when they arrive. */
  open(word: number): void {
    this.currentWord = word;
    this.lastLists = [];
    this.share.disabled = true;
    this.share.textContent = 'Share card';
    clearTimeout(this.shareTimer);
    this.expand(true);
    this.dot.style.background = this.cssColor(word);
    this.word.textContent = this.words[word];
    this.cat.textContent = this.category(word);
    const other = this.otherSenses(word);
    this.also.textContent = other.length ? `also ${other.slice(0, ALSO).join(', ')}${other.length > ALSO ? ` +${other.length - ALSO}` : ''}` : '';
    this.root.classList.add('on');
    this.root.inert = false;
  }

  status(message: string): void {
    this.lastLists = [];
    this.share.disabled = true;
    this.note.textContent = message;
    this.cols.replaceChildren();
  }

  close(): void {
    this.currentWord = -1;
    this.lastLists = [];
    clearTimeout(this.shareTimer);
    this.root.classList.remove('on');
    this.root.inert = true;
  }

  /** `fresh`: a new word, the chips rise in one after another; otherwise they are replaced in place. */
  fill(lists: CardList[], marked: Set<number>, note: string, fresh: boolean, animate: boolean): void {
    this.lastLists = lists;
    this.lastMarked = marked;
    this.lastNote = note;
    this.share.disabled = false;
    this.note.textContent = note;
    this.root.classList.toggle('two', lists.length > 1);
    const markTag = lists.length > 1 ? 'shared' : 'new';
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
            b.style.setProperty('--i', String(k));
            const rk = document.createElement('small');
            rk.className = 'rk';
            rk.textContent = String(k + 1);
            const label = document.createElement('span');
            label.textContent = this.words[w];
            b.append(rk, ' ', label);
            if (marked.has(w)) {
              b.classList.add('mark');
              const tag = document.createElement('em');
              tag.className = 'tag';
              tag.textContent = markTag;
              b.append(' ', tag);
            }
            if (!fresh || !animate) b.classList.add('in');
            li.append(b);
            return li;
          }),
        );
        col.append(ol);
        return col;
      }),
    );
    if (fresh && animate)
      requestAnimationFrame(() => {
        for (const b of this.cols.querySelectorAll('button')) b.classList.add('in');
      });
  }
}
