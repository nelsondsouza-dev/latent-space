import type { Index } from './findings';
export function get<T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Missing ${selector}`);
  return el;
}
export function name(model: Index['models'][number]) {
  if (model.id === 'deepseek-r1-distill-llama-70b') return 'DeepSeek R1 Distill · Llama 70B';
  if (model.id === 'gemma-3-27b-pt') return 'Gemma 3 · 27B';
  return model.name;
}
export function method(data: Index) {
  return `<details class="method"><summary>How we measured this</summary>
 <p>We put each of ${data.words.length.toLocaleString('en-US')} words in the same sentence, “The word is …”. We compared the model’s representation of the final token with the other words using cosine similarity. Here you see the ten closest in order. Map distances are approximate.</p>
 <p>We use each model’s layer where neighbours most often share a WordNet category, unless you pick a sampled layer. A rank outside ten is unknown. Related models can share training history. These observations can’t tell us why a model learned a pattern.</p>
 <p>Data edition <code>${data.version}</code> · Vocabulary from <a href="https://github.com/rspeer/wordfreq">wordfreq</a> by Robyn Speer (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>) · <a href="https://wordnet.princeton.edu/">WordNet</a></p></details>`;
}
