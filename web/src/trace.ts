import { requireEl } from './dom';
import type { WordIndex } from './search';

// Preserve gaps and repeated words. Splitting a contraction can invent a match.
export function traceWords(sentence: string, index: WordIndex) {
  const tokens = sentence.match(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu) ?? [];
  const words = tokens.slice(0, 10);
  const ids = words.map((word) => index.lookup(word.toLowerCase()));
  const missing = words.filter((_, i) => ids[i] < 0);
  return { ids, missing, limited: tokens.length > words.length };
}

/** This input is separate from single-word search, which writes a shareable URL. */
export function sentenceTrace(index: WordIndex, start: () => void, highlight: (ids: number[]) => void) {
  const open = requireEl('#start-trace');
  const panel = requireEl('#trace');
  const input = requireEl<HTMLInputElement>('#sentence');
  const examples = document.querySelectorAll<HTMLButtonElement>('#examples button');
  const guide = requireEl<HTMLDialogElement>('#trace-guide');
  requireEl('#read-trace').onclick = () => {
    guide.showModal();
    requireEl('article', guide).scrollTop = 0;
  };
  const status = requireEl('#matches');
  function update() {
    const { ids, missing, limited } = traceWords(input.value, index);
    highlight(ids);
    for (const option of examples) option.setAttribute('aria-pressed', String(input.value === option.textContent));
    status.textContent = !ids.length
      ? ''
      : [limited ? 'First 10 only' : '', `${ids.length - missing.length} of ${ids.length} mapped`, missing.length ? `Missing “${missing.join('”, “')}”` : '']
          .filter(Boolean)
          .join(' · ');
  }
  open.hidden = false;
  open.onclick = (event) => {
    start();
    document.body.classList.add('tracing');
    panel.hidden = false;
    update();
    // Keep the three choices above the fold without opening a software keyboard.
    if (!event.detail || matchMedia('(pointer: fine)').matches) input.focus();
    else examples[0].focus({ preventScroll: true });
  };
  const close = () => {
    input.value = '';
    update();
    panel.hidden = true;
    document.body.classList.remove('tracing');
    open.focus();
  };
  requireEl('#end-trace').onclick = close;
  input.oninput = update;
  input.onkeydown = (e) => {
    if (e.key === 'Enter') input.blur();
  };
  for (const option of examples) {
    option.onclick = () => {
      input.value = option.textContent ?? '';
      input.blur();
      update();
    };
  }
  return (e: KeyboardEvent) => {
    if (guide.open) return true;
    if (panel.hidden) return false;
    if (e.key === 'Escape') close();
    else if (document.activeElement === input) return true;
    else if (e.key === '/') {
      e.preventDefault();
      input.focus();
    } else return false;
    return true;
  };
}
