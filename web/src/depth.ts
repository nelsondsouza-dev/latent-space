import { loadPositions, type Model, releaseDepth } from './data';
import { requireEl } from './dom';

/** The slider uses sample indices. The readout and shared link use real layer numbers. */
export class Depth {
  readonly root = requireEl('#depth');
  private range = requireEl<HTMLInputElement>('#layer');
  private label = requireEl('output', this.root);
  private reset = requireEl<HTMLButtonElement>('button', this.root);
  private model?: Model;
  private request = 0;
  step = -1; // -1 always uses the published files

  constructor(
    private words: number,
    private change: (positions?: Float32Array) => void,
  ) {
    this.range.onkeydown = (e) => {
      if (e.key.startsWith('Arrow')) e.stopPropagation();
    };
    this.range.oninput = () => void this.select(this.range.valueAsNumber);
    this.reset.onclick = () => void this.select(-1);
  }

  get layer(): string | null {
    return this.step < 0 ? null : String(this.model?.depth?.layers[this.step]);
  }

  show(model?: Model, step = -1, failed = false): void {
    this.request++;
    if (this.model) releaseDepth(this.model);
    this.model = model;
    this.step = step;
    this.root.hidden = !model?.depth;
    if (!model?.depth) return;
    const { layers } = model.depth;
    this.range.max = String(layers.length - 1);
    this.paint(failed);
  }

  private paint(failed = false): void {
    const model = this.model;
    if (!model?.depth) return;
    const layer = this.layer ?? String(model.layer);
    this.range.valueAsNumber = this.step < 0 ? model.depth.layers.indexOf(model.layer) : this.step;
    this.range.setAttribute('aria-valuetext', `Layer ${layer}`);
    this.label.textContent = failed ? `Failed to load · Still on layer ${layer}` : `Layer ${layer}`;
    this.reset.disabled = this.step < 0;
    this.reset.textContent = this.reset.disabled ? 'Default' : `Reset to ${model.layer}`;
  }

  private async select(i: number): Promise<void> {
    const model = this.model;
    if (!model?.depth) return;
    const request = ++this.request;
    const step = model.depth.layers[i] === model.layer ? -1 : i;
    if (step === this.step) return this.paint();
    let positions: Float32Array | undefined;
    if (step >= 0) {
      this.label.textContent = 'Loading…';
      this.reset.disabled = false;
      try {
        positions = await loadPositions(model, this.words, step);
      } catch {
        if (request !== this.request) return;
        this.paint(true);
        return;
      }
    }
    if (request !== this.request) return;
    this.step = step;
    this.paint();
    this.change(positions);
  }
}
