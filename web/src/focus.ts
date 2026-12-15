import { FOV, type Orbit } from './camera';
import type { WordCard } from './card';
import type { Cloud } from './cloud';
import type { Model, Words } from './data';
import { loadNeighbours } from './data';
import type { Labels } from './labels';
import type { ComparePanel } from './panel';
import { NN } from './validate';

// The camera frames this many of a word's true neighbours (8 of 10, nearest first).
const FRAME_COUNT = 8;
const FRAME_MARGIN = 1.15; // room around the farthest of them, for their labels

/** How the camera reaches a newly chosen word: fly, jump (shared link), or stay (the link carries its own view). */
export type Arrive = 'fly' | 'jump' | 'hold';

/** What focusing a word needs to know about the models on screen. */
export interface ModelView {
  models: Model[];
  /** The model on screen. */
  current(): number;
  /** The pair being compared, or null. */
  slots(): [number, number] | null;
  step(): number;
}

/** The focused word: highlighted in the cloud, labelled, its neighbours listed on the card and framed by the camera. */
export class Focus {
  /** The focused word, or -1. */
  idx = -1;
  private shown: { word: number; model: number; ids: number[] } | null = null; // the last single-model list the card showed

  constructor(
    private words: Words,
    private on: ModelView,
    private cloud: Cloud,
    private orbit: Orbit,
    private card: WordCard,
    private panel: ComparePanel,
    private labels: Labels,
    private reduced: () => boolean,
    /** The focus changed: the shared link has a new word. */
    private changed: () => void,
  ) {}

  wordPos(idx: number): [number, number, number] {
    const { rest } = this.cloud;
    return [rest[idx * 3], rest[idx * 3 + 1], rest[idx * 3 + 2]];
  }

  /** Focus a word. Its neighbours come from the model's own data and appear when it arrives. */
  focusWord(idx: number, arrive: Arrive = 'fly'): void {
    this.idx = idx;
    document.body.classList.add('word');
    this.panel.mark(idx);
    this.changed();
    this.labels.hideHover();
    this.card.open(idx);
    this.orbit.flyTo(this.wordPos(idx), this.orbit.goalDistance, this.reduced() || arrive !== 'fly');
    void this.showNeighbours(idx, arrive);
  }

  clear(): void {
    this.idx = -1;
    this.shown = null;
    document.body.classList.remove('word');
    this.panel.mark(-1);
    this.changed();
    this.cloud.setFocus([], []);
    this.labels.clearFocus();
    this.card.close();
    this.orbit.flyTo(null, undefined, this.reduced());
  }

  /**
   * Load the focused word's neighbours in the shown model (and the partner's, when comparing),
   * then highlight them, fill the card, and frame the camera if the word was just chosen.
   */
  async showNeighbours(idx: number, arrive?: Arrive): Promise<void> {
    const { models } = this.on;
    const slots = this.on.slots();
    const at = this.on.current();
    const step = this.on.step();
    const pair = slots ?? [at];
    // A model change keeps the word, but its previous neighbours no longer apply.
    this.cloud.setFocus([idx], [1]);
    this.labels.showFocus(idx);
    // Show a published landmark or its next choice while the full table loads.
    const key = `data-row-${idx}`;
    const pin = !slots && at === 0 && step < 0 ? document.querySelector<HTMLElement>(`#landmarks [${key}]`) : null;
    const ids = pin?.dataset.source === `${models[at].nn}:${models[at].layer}` ? pin.getAttribute(key)?.split(' ').map(Number) : null;
    const row = ids?.length === NN && new Set([idx, ...ids]).size === NN + 1 && ids.every((id) => this.words.words[id]) ? ids : null;
    if (row) this.render(idx, pair, [{ ids: row }], arrive);
    else this.card.status('Loading neighbours…');
    const lists = await Promise.all(
      pair.map((m) =>
        loadNeighbours(models[m], this.words.words.length, idx, step).catch((err) => {
          console.error(err);
          return null;
        }),
      ),
    );
    if (this.idx !== idx || this.on.current() !== at || this.on.slots() !== slots || this.on.step() !== step) return;
    // A matching response must not replace a focused button or restart the camera.
    if (row && (!lists[0] || row.every((id, i) => id === lists[0]?.ids[i]))) return;
    if (!lists.every((list) => list !== null)) {
      this.shown = null;
      const failed = pair.filter((_, k) => lists[k] === null).map((m) => models[m].name);
      this.card.status(`Neighbours unavailable for ${failed.join(' and ')}.`);
      return;
    }
    this.render(idx, pair, lists, arrive);
  }

  private render(idx: number, pair: number[], lists: { ids: number[]; baseline?: number[] }[], arrive?: Arrive) {
    const { models } = this.on;
    const at = this.on.current();
    const step = this.on.step();
    const { ids: mine, baseline } = lists[pair.indexOf(at)];
    let marked = new Set<number>();
    let note = '';
    if (lists.length === 2) {
      const other = new Set(lists[1].ids);
      marked = new Set(lists[0].ids.filter((w) => other.has(w)));
      note = `${marked.size} of its ${NN} nearest in common`;
    } else if (baseline) {
      marked = new Set(mine.filter((w) => !baseline.includes(w)));
      note = `${marked.size} of ${NN} new compared with layer ${models[at].layer}`;
    } else if (this.shown && this.shown.word === idx && this.shown.model !== at) {
      const before = new Set(this.shown.ids);
      marked = new Set(mine.filter((w) => !before.has(w)));
      note = `${marked.size} new since ${models[this.shown.model].name}`;
    }
    this.shown = lists.length === 1 && step < 0 ? { word: idx, model: at, ids: mine } : null;
    const reduced = this.reduced();
    this.card.fill(
      pair.map((m, k) => ({ name: models[m].name, ids: lists[k].ids })),
      marked,
      note,
      arrive !== undefined,
      !reduced && arrive === 'fly',
    );
    this.cloud.setFocus([idx, ...mine], [1, ...mine.map(() => 0.55)]);
    this.labels.showNear(mine);
    if (arrive && arrive !== 'hold') this.frame(idx, mine, reduced || arrive === 'jump');
  }

  /** Fly the camera to a word, backed off far enough to show most of its neighbours. */
  private frame(idx: number, near: number[], instant: boolean): void {
    const { rest } = this.cloud;
    const [x, y, z] = this.wordPos(idx);
    const d = near.map((w) => Math.hypot(rest[w * 3] - x, rest[w * 3 + 1] - y, rest[w * 3 + 2] - z)).sort((p, q) => p - q)[FRAME_COUNT - 1];
    const fit = (FRAME_MARGIN * d) / (Math.tan((FOV * Math.PI) / 360) * Math.min(1, innerWidth / innerHeight));
    this.orbit.flyTo([x, y, z], fit, instant);
  }
}
