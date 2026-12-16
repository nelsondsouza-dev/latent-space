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
  return get('#measurement').innerHTML.replace('WORDCOUNT', data.words.length.toLocaleString('en-US')).replace('EDITION', data.version);
}
