import { draft, type Finding, key, link, parseFinding } from './findings';
import { get } from './research-ui';

type Note = { finding: Finding; memo: string };
const storageKey = 'latent-space.notebook.1';
function notes(): Note[] {
  const items: Note[] = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  return items.map(({ finding, memo }) => ({ finding: parseFinding(finding), memo: String(memo) }));
}
function update(change: (items: Note[]) => Note[]) {
  localStorage.setItem(storageKey, JSON.stringify(change(notes())));
}
export function save(f: Finding) {
  update((items) => (items.some((n) => key(n.finding) === key(f)) ? items : [{ finding: f, memo: '' }, ...items]));
  location.assign('./learnings.html#notebook');
}
export function notebook(version: string) {
  const panel = get('#notebook');
  let removed: Note | undefined;
  function render() {
    let items: Note[];
    try {
      items = notes();
    } catch {
      panel.textContent = 'Notebook unavailable. Allow site storage to save findings in this browser.';
      return;
    }
    panel.innerHTML = `<h2>My notebook</h2><p>Private to this browser. Clearing site data removes these notes.</p>
  <p role="status"></p>${removed ? '<button id="undo">Undo removal</button>' : ''}
  ${items.length ? '' : '<a href="./compare.html">Find a word in Compare →</a>'}`;
    const status = get('[role=status]', panel);
    const undo = panel.querySelector<HTMLButtonElement>('#undo');
    if (undo)
      undo.onclick = () => {
        if (!removed) return;
        const item = removed;
        try {
          update((list) => (list.some((n) => key(n.finding) === key(item.finding)) ? list : [item, ...list]));
          removed = undefined;
          render();
          get('textarea', panel).focus();
        } catch {
          status.textContent = 'Couldn’t restore this note.';
        }
      };
    for (const item of items) {
      const f = item.finding;
      const current = f.version === version;
      const el = document.createElement('article');
      el.innerHTML = `<h3></h3><small></small><label>Private note<textarea rows="2" maxlength="180" placeholder="What surprised you?"></textarea></label>
    <small role="status"></small><div class="actions">${current ? '<a class="solid">Replay →</a>' : 'Older data edition · replay unavailable'}<button>Remove</button></div>
    ${current ? '<details><summary>Propose for publication</summary><p>Open a public GitHub issue draft with the word pair, models, edition and replay link. Your private note stays here. Add your observation there. You’ll need a GitHub account to post. We check the numbers and review the interpretation before publication.</p><a target="_blank" rel="noopener noreferrer">Open GitHub draft ↗</a></details>' : ''}`;
      get('h3', el).textContent = `${f.word} → ${f.track}`;
      get('small', el).textContent = `${f.models.join(' · ')} · ${f.version}`;
      if (current) {
        get<HTMLAnchorElement>('a', el).href = link(f);
        get<HTMLAnchorElement>('details a', el).href = draft(f);
      }
      const field = get<HTMLTextAreaElement>('textarea', el);
      const message = get('[role=status]', el);
      field.value = item.memo;
      field.oninput = () => {
        try {
          update((list) => {
            const note = list.find((n) => key(n.finding) === key(f));
            if (!note) throw new Error('Removed elsewhere');
            note.memo = field.value;
            return list;
          });
          item.memo = field.value;
          message.textContent = 'Saved in this browser';
        } catch {
          message.textContent = 'Couldn’t save. Copy your note before leaving.';
        }
      };
      get('button', el).onclick = () => {
        try {
          update((list) => list.filter((n) => key(n.finding) !== key(f)));
          removed = item;
          render();
          get('#undo').focus();
        } catch {
          message.textContent = 'Couldn’t remove this note.';
        }
      };
      panel.append(el);
    }
  }
  render();
  if (location.hash === '#notebook') panel.scrollIntoView();
}
