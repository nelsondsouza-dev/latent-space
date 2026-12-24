// The quick word chips and the type-any-word boxes.
import { all, el } from './core';
import { count, data, setWord } from './store';

const CHIPS = ['sicily', 'apple', 'python', 'king', 'love', 'oregon'];

function searchBox(host: HTMLElement, n: number): void {
  const id = `find-${n}`;
  const input = el('input', { id, type: 'text', autocomplete: 'off', placeholder: 'Type any word', enterKeyHint: 'go', spellcheck: false });
  const list = el('ul', { id: `${id}-l`, hidden: true });
  const miss = el('p', { className: 'miss', hidden: true });
  list.setAttribute('role', 'listbox');
  miss.setAttribute('role', 'status');
  for (const [name, value] of Object.entries({
    'aria-label': 'Type any word',
    role: 'combobox',
    'aria-controls': list.id,
    'aria-expanded': 'false',
    'aria-autocomplete': 'list',
    autocapitalize: 'none',
  }))
    input.setAttribute(name, value);

  let at = -1;
  const shut = () => {
    list.hidden = true;
    at = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const go = (word: string) => {
    shut();
    input.value = '';
    miss.hidden = true;
    // puts a phone's keyboard away
    if (matchMedia('(pointer: coarse)').matches) input.blur();
    void setWord(word);
  };
  const typed = () => input.value.trim().toLowerCase();

  input.oninput = () => {
    at = -1;
    const start = typed();
    miss.hidden = true;
    if (!start) {
      shut();
      return;
    }
    const found = data.index.has(start) ? [start] : [];
    for (const word of data.words) {
      if (found.length > 5) break;
      if (word !== start && word.startsWith(start)) found.push(word);
    }
    list.replaceChildren(
      ...found.map((word, i) => {
        const option = el('li', { id: `${id}-${i}`, textContent: word });
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.onpointerdown = (event) => {
          event.preventDefault();
          go(word);
        };
        return option;
      }),
    );
    list.hidden = !found.length;
    input.setAttribute('aria-expanded', String(found.length > 0));
  };
  input.onblur = shut;
  input.onkeydown = (event) => {
    const options = [...list.children];
    if (/Arrow(Up|Down)/.test(event.key) && options.length && !list.hidden) {
      event.preventDefault();
      at = (at + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      options.forEach((option, i) => {
        option.setAttribute('aria-selected', String(i === at));
      });
      input.setAttribute('aria-activedescendant', options[at].id);
    } else if (event.key === 'Escape') shut();
    else if (event.key === 'Enter') {
      event.preventDefault();
      const word = at >= 0 ? (options[at].textContent ?? '') : typed();
      if (data.index.has(word)) go(word);
      else if (word) {
        shut();
        miss.textContent = `“${word}” isn’t one of the ${count(data.words.length)} words. Try a common single word.`;
        miss.hidden = false;
      }
    }
  };
  host.append(input, list, miss);
}

export function setupPicker(): void {
  for (const host of all('[data-chips]'))
    for (const word of CHIPS) host.append(el('button', { type: 'button', textContent: word, onclick: () => void setWord(word) }));
  all('[data-search]').forEach(searchBox);
}

/** Once the words are known, drops the chips this data set cannot answer. */
export function pruneChips(): void {
  for (const chip of all('[data-chips] button')) if (!data.index.has(chip.textContent ?? '')) chip.remove();
}
