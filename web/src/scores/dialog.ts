import type { Standing } from './ranking';

export function leaderboard(round: () => { board: string; path: number[]; label: string }) {
  const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const edit = element<HTMLButtonElement>('edit-player');
  const dialog = element<HTMLDialogElement>('standings');
  const trigger = element<HTMLButtonElement>('rank');
  const input = element<HTMLInputElement>('nickname');
  const form = element<HTMLFormElement>('rank-form');
  const status = element<HTMLElement>('rank-state');
  const list = element<HTMLElement>('leaders');
  const join = element<HTMLButtonElement>('join');
  const withdraw = element<HTMLButtonElement>('withdraw');
  const today = () => new Date().toISOString().slice(0, 10);
  let pending: AbortController | undefined;
  let day: string;
  let storage: string;
  let key: string;

  function show({ rank, total, best, tied, top }: Standing) {
    status.textContent = total === 1 ? `First on the board · ${best} hops` : `${tied > 1 ? 'Tied for ' : ''}#${rank} of ${total} · Best ${best}\u00a0hops`;
    list.replaceChildren(
      ...top.map((row) => {
        const li = document.createElement('li');
        for (const text of [`#${row.rank}`, (row.name || 'Anonymous') + (row.mine ? ' (you)' : ''), `${row.hops} hops`]) {
          const cell = document.createElement('span');
          cell.textContent = text;
          li.append(cell);
        }
        if (row.mine) li.className = 'mine';
        return li;
      }),
    );
    form.hidden = true;
    edit.hidden = false;
    join.textContent = 'Update';
    status.focus();
  }

  async function submit(action: 'join' | 'remove') {
    if (pending || (action === 'join' && join.hidden)) return;
    const { board, path } = round();
    const name = input.value.trim();
    const joining = action === 'join';
    if (joining && name && !/^[A-Za-z][A-Za-z0-9_]{1,15}$/.test(name)) {
      status.textContent = 'Use 2–16 letters, digits or underscores. Start with a letter.';
      input.focus();
      return;
    }
    if (today() !== day) {
      status.textContent = 'A new day has started. Reopen the leaderboard to join today’s game.';
      return;
    }
    try {
      const record = JSON.parse(localStorage.getItem(storage) || 'null');
      if (record?.day === day) key = record.key;
      localStorage.setItem(storage, JSON.stringify({ key, day, name: joining ? name : input.value }));
    } catch {
      status.textContent = 'Allow storage in this browser so you can remove your score later.';
      return;
    }
    const controller = new AbortController();
    pending = controller;
    const timer = setTimeout(() => controller.abort(), 6000);
    join.disabled = withdraw.disabled = input.disabled = true;
    status.textContent = joining ? 'Checking your route…' : 'Removing score…';
    try {
      const res = await fetch('/api/score', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, day, board, key, ...(joining ? { route: path, name } : {}) }),
        signal: controller.signal,
      });
      if (pending !== controller) return;
      if (res.status === 422) {
        status.textContent = 'Choose another username or leave it blank.';
        return;
      }
      if (!res.ok) throw Error();
      const result = await res.json();
      if (pending !== controller) return;
      if (joining) {
        show(result);
        withdraw.hidden = false;
      } else {
        list.replaceChildren();
        input.value = '';
        withdraw.hidden = true;
        join.textContent = 'Join leaderboard';
        status.textContent = 'Score removed.';
        localStorage.removeItem(storage);
        status.focus();
      }
    } catch {
      if (pending === controller) {
        status.textContent = 'Couldn’t confirm the change. Try again later or keep playing.';
        withdraw.hidden = false;
      }
    } finally {
      clearTimeout(timer);
      if (pending === controller) {
        pending = undefined;
        join.disabled = withdraw.disabled = input.disabled = false;
      }
    }
  }
  edit.onclick = () => {
    edit.hidden = true;
    form.hidden = false;
    input.focus();
  };
  trigger.hidden = false;
  trigger.onclick = () => {
    const { path, board, label } = round();
    day = today();
    edit.hidden = true;
    storage = `journey:score:${board}`;
    list.replaceChildren();
    input.value = '';
    status.textContent = '';
    element('rank-puzzle').textContent = `${element('from').textContent} → ${element('to').textContent} · ${label} · ${path.length - 1}\u00a0hops`;
    form.hidden = false;
    join.hidden = path.length > 65;
    if (join.hidden) status.textContent = 'The leaderboard accepts routes up to 64 hops.';
    try {
      const stored = JSON.parse(localStorage.getItem(storage) || 'null');
      const previous = stored?.day === day ? stored : null;
      key = previous?.key ?? crypto.randomUUID();
      input.value = previous?.name ?? '';
      withdraw.hidden = !previous;
      form.hidden = join.hidden && !previous;
      join.textContent = previous ? 'Post score' : 'Join leaderboard';
    } catch {
      form.hidden = true;
      status.textContent = 'This browser can’t save the key needed to remove your score.';
    }
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  element<HTMLButtonElement>('rank-close').onclick = () => dialog.close();
  dialog.onclose = () => {
    pending?.abort();
    pending = undefined;
    join.disabled = withdraw.disabled = input.disabled = false;
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    void submit('join');
  };
  withdraw.onclick = () => void submit('remove');
}
