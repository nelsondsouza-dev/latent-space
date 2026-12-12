import type { Model } from './data';
import type { Mover } from './compare';

export interface PanelInput {
  a: Model;
  b: Model;
  shown: 0 | 1; // which of the two the cloud is showing
  shared?: number; // share of a word's 10 nearest words the two models have in common
  movers: Mover[];
}

// The comparison readout: the two models (tap the dimmer one to flip to it), how
// much their neighbourhoods agree, and the words that moved most.
export class ComparePanel {
  private a = document.createElement('button');
  private b = document.createElement('button');
  private sim = document.createElement('p');
  private list = document.createElement('ol');

  constructor(
    private root: HTMLElement,
    private words: string[],
    private cssColor: (word: number) => string,
    onFlip: () => void,
    onWord: (word: number) => void,
    onClose: () => void,
  ) {
    const close = document.createElement('button');
    close.className = 'x';
    close.type = 'button';
    close.setAttribute('aria-label', 'Stop comparing');
    close.textContent = '×';
    close.addEventListener('click', onClose);
    for (const el of [this.a, this.b]) {
      el.type = 'button';
      el.className = 'm';
    }
    for (const el of [this.a, this.b]) el.addEventListener('click', () => !el.classList.contains('on') && onFlip());
    this.sim.className = 'sim';
    this.list.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-w]');
      if (row) onWord(Number(row.dataset.w));
    });
    const pair = document.createElement('div');
    pair.className = 'pair';
    pair.append(this.a, this.b, close);
    root.inert = true;
    root.append(pair, this.sim, this.list);
  }

  show(): void {
    this.root.classList.add('on');
    this.root.inert = false;
  }

  hide(): void {
    this.root.classList.remove('on');
    this.root.inert = true;
  }

  /** Render a new pair (`fresh`, rebuilds the rows) or only the flip state of the same pair. */
  render(input: PanelInput, fresh: boolean, animate: boolean): void {
    this.a.textContent = input.a.name;
    this.b.textContent = input.b.name;
    for (const [k, el] of [this.a, this.b].entries()) {
      el.classList.toggle('on', k === input.shown);
      el.toggleAttribute('aria-current', k === input.shown);
    }
    const lead = input.shared === undefined ? [] : [Object.assign(document.createElement('b'), { textContent: `shares ${Math.round(input.shared * 10)} of a word's 10 nearest words` })];
    this.sim.replaceChildren(...lead, Object.assign(document.createElement('span'), { textContent: `${lead.length ? ' · ' : ''}most moved` }));
    if (!fresh) return;
    this.list.replaceChildren(
      ...input.movers.map((m, k) => {
        const li = document.createElement('li');
        const row = document.createElement('button');
        row.type = 'button';
        row.dataset.w = String(m.word);
        row.style.setProperty('--i', String(k));
        const dot = document.createElement('i');
        dot.style.background = this.cssColor(m.word);
        row.append(dot, this.words[m.word]);
        li.append(row);
        return li;
      }),
    );
    // rows rise in one after another; without animation they are simply there
    const rows = this.list.querySelectorAll('button');
    if (animate) requestAnimationFrame(() => rows.forEach((r) => r.classList.add('in')));
    else rows.forEach((r) => r.classList.add('in'));
  }

  /** Mark the row of the word now in focus, if it is one of the movers. */
  mark(word: number): void {
    this.list.querySelector('.on')?.classList.remove('on');
    this.list.querySelector(`[data-w="${word}"]`)?.classList.add('on');
  }
}
