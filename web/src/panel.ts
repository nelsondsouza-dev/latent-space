import type { Mover } from './compare';
import type { Model } from './data';
import { closeButton, scrollCue } from './dom';
import { NN } from './validate';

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
    pair.append(this.a, this.b, closeButton('Stop comparing', onClose));
    root.inert = true;
    this.list.setAttribute('aria-label', 'Largest moves in 3D');
    const summary = document.createElement('div');
    summary.className = 'summary';
    summary.append(pair, this.sim);
    root.append(this.list, summary);
    scrollCue(summary);
    scrollCue(this.list);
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
    this.sim.replaceChildren();
    if (input.shared !== undefined) {
      const mean = (input.shared * NN).toFixed(2);
      this.sim.append(
        `Average across ${this.words.length.toLocaleString('en-US')} words`,
        document.createElement('br'),
        Object.assign(document.createElement('b'), { textContent: `${mean} of ${NN} neighbours shared` }),
      );
    }
    if (!fresh) return;
    this.list.scrollTop = 0;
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
    const rise = () => {
      for (const r of rows) r.classList.add('in');
    };
    if (animate) requestAnimationFrame(rise);
    else rise();
  }

  /** Mark the row of the word now in focus, if it is one of the movers. */
  mark(word: number): void {
    this.list.querySelector('.on')?.classList.remove('on');
    this.list.querySelector(`[data-w="${word}"]`)?.classList.add('on');
  }
}
