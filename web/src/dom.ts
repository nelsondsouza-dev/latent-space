/** The element with this id; a page that lacks it is broken, so fail at boot rather than later at a null. */
export function requireEl<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`index.html has no element ${selector}`);
  return el;
}

/** The small "×" button that closes a card or panel. */
export function closeButton(label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'x';
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.textContent = '×';
  b.addEventListener('click', onClick);
  return b;
}

/** A wheel delta in pixels, whatever unit the browser reports it in (pixels, lines or pages). */
export function wheelPixels(e: WheelEvent, delta: number): number {
  return delta * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
}

/** Overlay scrollbars are hidden on touch screens. Show the cue only while more rows follow. */
export function scrollCue(panel: HTMLElement): void {
  const sync = () => {
    panel.classList.toggle('more', panel.scrollHeight - panel.scrollTop > panel.clientHeight + 1);
  };
  const resize = new ResizeObserver(sync);
  resize.observe(panel);
  for (const child of panel.children) resize.observe(child);
  panel.addEventListener('scroll', sync);
}
