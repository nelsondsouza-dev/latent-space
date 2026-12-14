import './theme';
import { loadIndex, loadNeighbourRows, type Model } from './data';
import { choices, distances, friendTarget, hint, invitation, query, restore, shortestPath } from './journey';
import { hideWords, mixedDistances } from './journey-mix';
import { postcard } from './journey-postcard';
import { modelWheel } from './journey-wheel';
import { loadLadder, type Round, roundFor } from './round';
import { leaderboard } from './scores/dialog';
import { track } from './track';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = el<HTMLButtonElement>;
const link = el<HTMLAnchorElement>;
const dialog = el<HTMLDialogElement>;
const now = new Date();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const easing = getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim();
button('help').onclick = () => {
  dialog('rules').showModal();
  dialog('rules').scrollTop = 0;
};

// A quiet sky behind the graph. Painted only on resize, never an animation loop.
function sky() {
  const canvas = el('stars') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  for (let i = 0; i < (innerWidth * innerHeight) / 550; i++) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    const radius = (0.25 + Math.random() ** 5) * devicePixelRatio;
    ctx.fillStyle = i % 7 ? '#b8daff' : '#ffdda3';
    ctx.globalAlpha = 0.12 + Math.random() ** 3 * 0.65;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}
sky();
window.addEventListener('resize', sky);

// Anchor each curve to the rendered label so the graph also fits long words and zoomed text.
const lines = document.querySelector<SVGSVGElement>('#links') as SVGSVGElement;
function connect() {
  const board = el('board').getBoundingClientRect();
  if (!board.width) return;
  const hub = el('hub').getBoundingClientRect();
  const x = hub.left + hub.width / 2 - board.left;
  const y = hub.top + hub.height / 2 - board.top;
  lines.replaceChildren();
  for (const option of el('options').children) {
    const rect = option.getBoundingClientRect();
    const end = rect.left + rect.width / 2 - board.left;
    const row = rect.top + rect.height / 2 - board.top;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', `M${x} ${y} C${(end + x) / 2} ${y},${(end + x) / 2} ${row},${end} ${row}`);
    path.setAttribute('class', option.className);
    lines.append(path);
  }
}
new ResizeObserver(connect).observe(el('board'));

let toastTimer: number;
function notify(text: string) {
  el('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el('toast').textContent = '';
  }, 3000);
}

async function share(text: string, status: Element, copy = false) {
  track('share_used');
  if (!copy && navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    const label = copy ? 'Copy challenge' : '';
    status.textContent = 'Copied ✓';
    setTimeout(() => {
      status.textContent = label;
    }, 2000);
  } catch {
    const area = document.querySelector('textarea') as HTMLTextAreaElement;
    area.value = text;
    dialog('copy').showModal();
    area.select();
  }
}

// An uncommitted mixed run must not overwrite a previous one while viewing scores.
// History restores browser Back. The tab's copy covers the explicit Back to game link.
function readDraft(key: string): string | null {
  if (typeof history.state?.mixDraft === 'string') return history.state.mixDraft;
  try {
    return location.hash === '#continue' ? sessionStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function play(round: Round, models: Model[], words: string[], graphs: Uint16Array[], hidden: Set<number>) {
  const { game, other } = round;
  const start = words.indexOf(game.from),
    goal = words.indexOf(game.to);
  if (start === -1 || goal === -1) throw new Error('Missing endpoints');
  let dist = graphs.length > 1 ? mixedDistances(graphs, goal) : distances(graphs[0], goal);
  if (dist[start] < 1) throw new Error('No path');
  let target = friendTarget(location.search, dist[start]);
  const url = (mix: boolean) => query(game) + (mix ? '&mix=1' : '');
  const key = (mix: boolean) => `journey:v1${url(mix)}`;
  function saved(mixed: boolean) {
    try {
      return localStorage.getItem(key(mixed));
    } catch {
      return null;
    }
  }
  const draft = import.meta.env.DEV && import.meta.env.MODE === 'leaderboard' && graphs.length > 1 ? readDraft(key(true)) : null;
  const progress = restore(draft ?? saved(graphs.length > 1), graphs.length > 1 ? graphs : graphs[0], dist, start);
  const { path, hints } = progress;
  const active = () => progress.mix?.active ?? 0;
  const advance = link('advance');
  const today = link('today');
  link('next').href = query(round.another);
  advance.href = query(round.next);
  advance.textContent = round.action;
  advance.title = `${round.next.from} → ${round.next.to}`;
  const date = now.toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  el('from').textContent = game.from;
  el('to').textContent = game.to;
  document.title = `${game.from} → ${game.to} · Semantic Journey`;
  el('loading').hidden = true;
  el('game').hidden = false;
  const options = el('options');
  const edge = el('pulse');
  function switchTo(index: number) {
    const mix = progress.mix;
    if (!mix || index < 0 || index === mix.active) return;
    mix.previous = mix.active;
    mix.active = index;
  }
  let unsavedMix = !!draft;
  const syncWheel = modelWheel(models, async (i, current) => {
    if (!progress.mix) {
      // Keep the original game intact. A mixed run has its own URL, saved state and optimum.
      let all: Uint16Array[];
      try {
        all = await Promise.all(models.map((m) => loadNeighbourRows(m, words.length).then((rows) => hideWords(rows, hidden))));
      } catch {
        return false;
      }
      if (!current()) return false;
      graphs = all;
      dist = mixedDistances(graphs, goal);
      const previous = restore(saved(true), graphs, dist, start);
      unsavedMix = previous.path.length > 1;
      progress.best = previous.best;
      progress.mix = { active: 0, previous: -1, via: Array(path.length - 1).fill(0) };
      target = null;
      history.replaceState(null, '', url(true));
    }
    switchTo(i);
    draw();
    return true;
  });
  link('resume').href = url(true);
  button('previous').onclick = () => {
    switchTo(progress.mix?.previous ?? -1);
    draw();
  };
  function bestStep(at: number) {
    const index = graphs.findIndex((g) => hint(g, dist, at) !== undefined);
    return { index, next: index < 0 ? undefined : hint(graphs[index], dist, at) };
  }
  function showRoute(reveal: boolean) {
    el('solution-title').textContent = reveal ? 'A shortest path' : 'Your path';
    el('optimal').hidden = !reveal;
    el('taken').hidden = reveal && !progress.mix;
    el('taken').textContent = path.map((i) => words[i]).join(' → ');
    if (progress.mix) {
      const moves = progress.mix.via.map((i, k) => `${models[i].name} → ${words[path[k + 1]]}`);
      el('taken').textContent = [reveal ? 'Your path' : '', words[start], ...moves].filter(Boolean).join('\n');
    }
    if (reveal && progress.mix) {
      const steps = [words[start]];
      let at = start;
      while (at !== goal) {
        const { index, next } = bestStep(at);
        if (next === undefined) break;
        steps.push(`${models[index].name} → ${words[next]}`);
        at = next;
      }
      el('optimal').textContent = steps.join('\n');
    } else if (reveal) {
      el('optimal').textContent = shortestPath(graphs[0], dist, start)
        .map((i) => words[i])
        .join(' → ');
    }
    dialog('solution').showModal();
    dialog('solution').scrollTop = 0;
    el('route-body').scrollTop = 0;
  }
  if (import.meta.env.DEV && import.meta.env.MODE === 'leaderboard') {
    leaderboard(() => ({
      board: progress.mix ? `?${new URLSearchParams({ from: game.from, to: game.to, mix: '1' })}` : url(false),
      path: [...path],
      label: progress.mix ? 'Mixed' : models[0].name,
    }));
  }
  button('reveal').onclick = () => showRoute(true);
  button('path').onclick = () => showRoute(false);
  function routeSummary() {
    const tail = el('path-tail');
    const route = el('path');
    const recent = path
      .slice(-3)
      .map((i) => words[i])
      .join(' → ');
    tail.textContent = path.length > 3 ? `… → ${recent}` : recent;
    if (route.scrollWidth > route.clientWidth) tail.textContent = 'Full path';
  }
  window.addEventListener('resize', routeSummary);

  // Single-model games fetch a second model only after a win.
  async function compareRoute() {
    const second = models.find((m) => m.id === other.m);
    el('cross').hidden = true;
    if (!second) return;
    try {
      const nextRows = hideWords(await loadNeighbourRows(second, words.length), hidden);
      if (progress.mix || path.at(-1) !== goal || distances(nextRows, goal)[start] < 1) return;
      const kept = path.slice(1).map((word, i) => choices(nextRows, path[i]).includes(word));
      const matches = kept.filter(Boolean).length;
      const missing = kept.indexOf(false);
      link('break').hidden = missing === -1;
      if (missing >= 0) {
        link('break').textContent = `Inspect the first split · ${words[path[missing]]} → ${words[path[missing + 1]]} ↗`;
        link('break').href = `./?${new URLSearchParams({ m: game.m, vs: other.m, w: words[path[missing]] })}`;
      }
      el('contrast').textContent = `${second.name} keeps ${matches} of your ${path.length - 1} connections.`;
      link('rematch').textContent = 'Try the same pair there →';
      link('rematch').href = query(other);
      el('cross').hidden = false;
    } catch {
      /* A comparison failure must never hide a win. */
    }
  }

  function draw(moved = false, switched = false) {
    // Cross-fade an interrupted effect without ever delaying the next hop.
    const last = edge.lastElementChild;
    if (last && edge.className && moved && !reduced.matches) {
      const fade = last.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 });
      fade.onfinish = () => last.remove();
    } else edge.replaceChildren();
    edge.className = '';
    const at = path[path.length - 1],
      hops = path.length - 1;
    const won = at === goal;
    const { mix } = progress;
    const model = models[active()];
    const rows = graphs[active()];
    const mode = mix ? 'Mixed journey' : round.daily ? `Daily · ${round.level} · ${date} UTC` : round.level || 'Open journey';
    if (import.meta.env.DEV && import.meta.env.MODE === 'leaderboard') {
      link('board-link').hidden = false;
      link('resume').href = unsavedMix ? `${url(true)}&resume=1` : url(true);
      if (mix && (unsavedMix || history.state?.mixDraft || location.hash === '#continue')) {
        const mixDraft = unsavedMix ? JSON.stringify(progress) : null;
        history.replaceState({ mixDraft }, '', url(true));
        try {
          if (mixDraft) sessionStorage.setItem(key(true), mixDraft);
          else sessionStorage.removeItem(key(true));
        } catch {
          // Browser Back can still restore the state of the history entry.
        }
      }
      link('board-link').href = link('view-board').href = `./leaderboard.html${url(!!mix)}${target ? `&score=${target}` : ''}${unsavedMix ? '#continue' : ''}`;
    }
    el('edition').textContent = target ? `${mix ? 'Mixed · ' : ''}Friend’s target · ${target} hops` : mode;
    today.hidden = !mix && round.opener;
    if (mix) {
      today.textContent = 'Original';
      today.href = query(game);
    }
    el('model-name').textContent = `${model.name} · Layer ${model.layer}`;
    el('model-name').hidden = !won;
    el('model-controls').hidden = won;
    el('layer').textContent = `Layer ${model.layer}`;
    link('resume').hidden = mix ? !unsavedMix : !saved(true);
    syncWheel(active());
    button('previous').hidden = won || !mix || mix.previous < 0;
    if (mix && mix.previous >= 0) {
      const label = `Back to ${models[mix.previous].name}`;
      button('previous').title = label;
      button('previous').setAttribute('aria-label', label);
    }
    if (won) progress.best = Math.min(progress.best ?? hops, hops);
    try {
      if (!unsavedMix) localStorage.setItem(key(!!mix), JSON.stringify(progress));
    } catch {
      notify('Progress cannot be saved in this browser');
    }
    link('explore').href = `./?${new URLSearchParams({ m: model.id, w: words[at] })}`;
    el('board').hidden = won;
    // Keep a single next-pair link in the tab order, beside the level choice after a win.
    if (advance.hidden === won) (won ? advance : today).after(link('next'));
    advance.hidden = el('finish').hidden = !won;
    button('undo').disabled = !hops;
    button('undo').hidden = button('hint').hidden = button('share').hidden = won;
    button('reset').disabled = !hops && !hints.length;
    button('reset').textContent = won ? 'Replay' : 'Restart';
    el('count').textContent = `${hops} hop${hops === 1 ? '' : 's'}`;
    button('path').setAttribute('aria-label', `Show full route, ${hops} hops to ${words[at]}`);
    if (won) {
      el('feedback').textContent = '';
      routeSummary();
      const shortest = hops === dist[start];
      button('reveal').hidden = shortest;
      el('finish').classList.toggle('shortest', shortest);
      el('result').textContent = shortest
        ? 'Shortest route!'
        : target && hops <= target
          ? hops === target
            ? 'Target matched!'
            : 'Target beaten!'
          : 'You made it!';
      const goalText = target ? ` · Target ${target}` : '';
      const record = shortest
        ? mix
          ? 'Mixed personal best'
          : 'Personal best'
        : `${mix ? 'Mixed shortest' : 'Shortest'} ${dist[start]} · Your best ${progress.best}`;
      el('stats').textContent = `${hops} hops · ${hints.length} hint${hints.length === 1 ? '' : 's'}${goalText} · ${record}`;
      el('result').focus({ preventScroll: true });
      if (!mix) void compareRoute();
      else el('cross').hidden = true;
      return;
    }
    el('current').textContent = words[at];
    el('current').style.setProperty('--word-fit', `${10 / Math.max(5, words[at].length)}rem`);
    const suggested = hints.includes(at) ? hint(rows, dist, at) : undefined;
    button('hint').disabled = dist[at] < 1 || suggested !== undefined || choices(rows, at).includes(goal);
    const prev = dist[path[path.length - 2]];
    const warmer = dist[at] >= 0 && dist[at] < prev;
    el('feedback').classList.toggle('warm', warmer);
    if (moved && !reduced.matches && dist[at] !== prev) {
      edge.className = warmer ? 'warm' : 'cold';
      const scene = el(edge.className) as HTMLTemplateElement;
      edge.append(scene.content.cloneNode(true));
    }
    let message = hops === 0 ? 'Nearest neighbours, ranked by closeness' : dist[at] < prev ? 'Warmer ↑' : dist[at] > prev ? 'Colder ↓' : 'Same distance';
    if (suggested !== undefined) message = `Try “${words[suggested]}”`;
    if (dist[at] === 1) message = choices(rows, at).includes(goal) ? 'One hop away!' : 'One hop away on another model';
    if (dist[at] < 0) message = 'Dead end · Undo to get back on track';
    if (switched) message += ' · Model switched';
    if (unsavedMix && suggested === undefined) message = 'Next hop replaces saved mix';
    el('feedback').textContent = message;
    routeSummary();
    el('feedback').setAttribute('aria-label', `${words[at]}, ${hops} hops. ${message}`);
    options.replaceChildren();
    choices(rows, at)
      .filter((word) => word !== at)
      .forEach((word, i) => {
        const b = document.createElement('button');
        const rank = document.createElement('small');
        rank.textContent = String(i + 1).padStart(2, '0');
        b.append(rank, ` ${words[word]}`);
        if (words[word].length >= 12) b.dataset.long = '';
        b.setAttribute('aria-label', `Rank ${rank.textContent} ${words[word]}${word === goal ? ', goal' : suggested === word ? ', suggested' : ''}`);
        b.className = word === goal ? 'goal' : suggested === word ? 'suggested' : path.includes(word) ? 'visited' : '';
        b.onmouseenter = b.onfocus = () => lines.children[i]?.classList.add('active');
        b.onmouseleave = b.onblur = () => lines.children[i]?.classList.remove('active');
        b.onclick = (e) => {
          unsavedMix = false;
          mix?.via.push(active());
          if (path.length === 1) track('journey_started');
          path.push(word);
          draw(e.detail !== 0);
          if (word === goal) {
            track('journey_finished');
            el('finish').classList.add('celebrate');
          } else if (e.detail === 0) options.querySelector('button')?.focus();
          else if (!reduced.matches) {
            el('current').animate(
              [
                { opacity: 0.45, transform: 'scale(.94)' },
                { opacity: 1, transform: 'scale(1)' },
              ],
              { duration: 200, easing },
            );
          }
        };
        options.append(b);
      });
    connect();
  }

  button('undo').onclick = () => {
    if (path.length > 1) {
      path.pop();
      switchTo(progress.mix?.via.pop() ?? -1);
    }
    draw();
  };
  button('reset').onclick = () => {
    el('finish').classList.remove('celebrate');
    path.length = 1;
    hints.length = 0;
    if (progress.mix) progress.mix.via.length = 0;
    draw();
    options.querySelector('button')?.focus();
  };
  button('hint').onclick = () => {
    const at = path[path.length - 1];
    const switched = hint(graphs[active()], dist, at) === undefined;
    if (switched) switchTo(bestStep(at).index);
    if (!hints.includes(at)) hints.push(at);
    draw(false, switched);
    options.querySelector<HTMLButtonElement>('.suggested, .goal')?.focus();
  };
  const invite = (won: boolean) => invitation(game, progress, won, new URL(url(!!progress.mix), location.href).href);
  button('share').onclick = () => share(invite(false), button('share').children[1]);
  button('score').onclick = () => {
    const text = invite(true);
    postcard(game, progress, models[0].name, path.length - 1 === dist[start], text, () => share(text, button('copy-link'), true));
  };
  draw();
}

async function start() {
  let unknown = false;
  try {
    const [{ tiers, hidden }, index] = await Promise.all([loadLadder(), loadIndex()]);
    const round = roundFor(location.search, now, tiers);
    if (!round) {
      unknown = true;
      throw new Error('Unavailable challenge');
    }
    const { game } = round;
    const { words, models } = index;
    const variants = [game, ...round.variants.filter((c) => c !== game)];
    const group = variants.map(({ m }) => {
      const model = models.models.find((item) => item.id === m);
      if (!model) throw new Error('Unavailable model');
      return model;
    });
    const needed = new URLSearchParams(location.search).get('mix') === '1' ? group : [group[0]];
    const hide = new Set(hidden.map((w) => words.words.indexOf(w)).filter((i) => i >= 0));
    const rows = await Promise.all(needed.map((m) => loadNeighbourRows(m, words.words.length).then((r) => hideWords(r, hide))));
    play(round, group, words.words, rows, hide);
  } catch {
    const retry = document.createElement('a');
    retry.href = unknown ? 'journey.html' : location.href;
    retry.textContent = unknown ? 'Play today’s pair' : 'Try again';
    el('loading').replaceChildren(unknown ? 'Unknown challenge. ' : 'Journey data unavailable for this route. ', retry);
  }
}
void start();
