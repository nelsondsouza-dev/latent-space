import './theme';
import { json, loadNeighbourRows, type Model, type Models } from './data';
import type { Index } from './findings';
import { choices, distances, friendTarget, hint, invitation, query, restore, shortestPath } from './journey';
import { hideWords, mixedDistances } from './journey-mix';
import { postcard } from './journey-postcard';
import { modelWheel } from './journey-wheel';
import { loadLadder, type Round, roundFor } from './round';
import { leaderboard } from './scores/dialog';
import { track } from './track';
import { checkModels } from './validate';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = el<HTMLButtonElement>;
const link = el<HTMLAnchorElement>;
const dialog = el<HTMLDialogElement>;
const now = new Date();
// Shared puzzles stay in the fragment. Existing bookmarks use the query.
const puzzle = location.hash.startsWith('#from=') ? location.hash.slice(1) : location.search;
window.onhashchange = () => location.reload();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const easing = getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim();
button('help').onclick = () => {
  dialog('rules').showModal();
  dialog('rules').scrollTop = 0;
};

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

function play(round: Round, models: Model[], words: string[], graphs: Uint16Array[], load: (model: Model) => Promise<Uint16Array>) {
  const { game, other } = round;
  const start = words.indexOf(game.from),
    goal = words.indexOf(game.to);
  if (start === -1 || goal === -1) throw new Error('Missing endpoints');
  let dist = mixedDistances(graphs, goal);
  if (dist[start] < 1) throw new Error('No path');
  let target = friendTarget(puzzle, dist[start]);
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
  let started = path.length > 1;
  const active = () => progress.mix?.active ?? 0;
  const advance = link('advance');
  const today = link('today');
  link('next').href = query(round.another);
  advance.href = query(round.next);
  advance.textContent = round.action;
  advance.title = `${round.next.from} → ${round.next.to}`;
  const date = now.toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  // The heading is in the page from the start. The pair takes its place when the game opens.
  const heading = el('loading').querySelector('h1') as HTMLElement;
  heading.className = '';
  heading.replaceChildren(el<HTMLTemplateElement>('heading').content);
  el('instruction').before(heading);
  el('from').textContent = game.from;
  el('to').textContent = el('destination').textContent = el('target-word').textContent = game.to;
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
        all = await Promise.all(models.map(load));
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
      const nextRows = await load(second);
      if (progress.mix || path.at(-1) !== goal || distances(nextRows, goal)[start] < 1) return;
      const kept = path.slice(1).map((word, i) => {
        const match = choices(nextRows, path[i]).includes(word);
        if (!match) el('trace').children[i].className = 'split';
        return match;
      });
      const matches = kept.filter(Boolean).length;
      const missing = kept.indexOf(false);
      link('break').hidden = missing === -1;
      if (missing >= 0) {
        link('break').textContent = `Missing ${words[path[missing]]} → ${words[path[missing + 1]]} ↗`;
        link('break').href = `./explore?${new URLSearchParams({ m: game.m, vs: other.m, w: words[path[missing]] })}`;
      }
      el('contrast').textContent = `${second.name} keeps ${matches} of your ${path.length - 1} links.`;
      link('rematch').href = query(other);
      el('cross').hidden = false;
    } catch {
      /* A comparison failure must never hide a win. */
    }
  }

  let flight: Animation | undefined;
  function draw(moved = false, switched = false) {
    flight?.cancel();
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
      link('board-link').href = link('view-board').href = `./leaderboard${url(!!mix)}${target ? `&score=${target}` : ''}${unsavedMix ? '#continue' : ''}`;
    }
    el('edition').textContent = target ? `${mix ? 'Mixed · ' : ''}${target === dist[start] ? 'Match' : 'Beat'} ${target} hops` : mode;
    const race = el('race');
    race.hidden = !target;
    if (target) {
      race.style.setProperty('--pace', String(hops / target));
      el('mine').textContent = String(hops);
      el('theirs').textContent = String(target);
    }
    today.hidden = !mix && round.opener;
    if (mix) {
      today.textContent = 'Original';
      today.href = query(game);
    }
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
    link('explore').href = `./explore?${new URLSearchParams({ m: model.id })}`;
    el('board').hidden = won;
    // Keep a single next-pair link in the tab order, beside the level choice after a win.
    if (advance.hidden === won) {
      (won ? advance : today).after(link('next'));
      (won ? el('cross') : advance).after(button('share'));
    }
    advance.hidden = el('finish').hidden = !won;
    button('undo').disabled = !hops;
    button('undo').hidden = button('hint').hidden = won;
    button('reset').disabled = !hops && !hints.length;
    button('reset').textContent = won ? 'Replay' : 'Restart';
    el('count').textContent = `${hops} hop${hops === 1 ? '' : 's'}`;
    button('path').setAttribute('aria-label', `Show full route, ${el('count').textContent} to ${words[at]}`);
    if (won) {
      el('feedback').textContent = '';
      el('model-name').textContent = mix ? 'Mixed models' : `${model.name} · Layer ${model.layer}`;
      const left = path.map((word) => dist[word]);
      const trace = el('trace');
      trace.style.setProperty('--peak', String(left.reduce((a, b) => Math.max(a, b))));
      trace.replaceChildren();
      path.forEach((word, i) => {
        const point = document.createElement('li');
        const label = document.createElement('small');
        point.style.cssText = `--i:${i};--d:${left[i]};--next:${left[i + 1] ?? 0}`;
        label.textContent = left[i] ? `${left[i]} left` : 'Goal';
        point.append(words[word], label);
        trace.append(point);
      });
      const shortest = hops === dist[start];
      button('reveal').hidden = shortest;
      el('finish').classList.toggle('shortest', shortest);
      el('result').textContent = target
        ? hops === target
          ? 'You tied!'
          : `${hops < target ? 'You' : 'They'} won by ${Math.abs(target - hops)}`
        : shortest
          ? 'Shortest route!'
          : 'You made it!';
      const record = shortest
        ? mix
          ? 'Mixed personal best'
          : 'Personal best'
        : `${mix ? 'Mixed shortest' : 'Shortest'} ${dist[start]} · Your best ${progress.best}`;
      el('stats').textContent = `${hops} hops · ${hints.length} hint${hints.length === 1 ? '' : 's'} · ${record}`;
      el('result').focus();
      if (!mix) void compareRoute();
      else el('cross').hidden = true;
      return;
    }
    // Keep an extra orbit for a detour. Zoom in near the goal so the final steps stay legible.
    const left = dist[at];
    const away = left < 0 ? 'No route' : `${left} hop${left === 1 ? '' : 's'} away`;
    el('hub').style.cssText = `--steps:${Math.max(3, Math.min(left + 2, dist[start] + 1), left)};--left:${left}`;
    el('distance').textContent = away;
    el('current').textContent = el('near').textContent = words[at];
    el('current').style.setProperty('--word-fit', `${10 / Math.max(5, words[at].length)}rem`);
    const visible = choices(rows, at).filter((word) => word !== at);
    const closer = visible.filter((word) => dist[word] === left - 1);
    const count = closer.length;
    const clue = left < 0 ? 'Undo this hop' : count ? `${count} of ${visible.length} moves will get you closer` : 'None here · Switch models';
    el('clue').textContent = clue;
    const suggested = hints.includes(at) ? closer[0] : undefined;
    button('hint').disabled = left < 1 || suggested !== undefined || visible.includes(goal);
    const prev = dist[path[path.length - 2]];
    const warmer = left >= 0 && left < prev;
    el('feedback').classList.toggle('warm', warmer);
    if (moved && !reduced.matches && left !== prev) {
      edge.className = warmer ? 'warm' : 'cold';
      const scene = el(edge.className) as HTMLTemplateElement;
      edge.append(scene.content.cloneNode(true));
    }
    let message = hops === 0 ? `Reach “${game.to}” in the fewest hops` : left < prev ? 'Warmer ↑' : left > prev ? 'Colder ↓' : 'Same distance';
    if (suggested !== undefined) message = `Try “${words[suggested]}”`;
    if (left === 1) message = count ? 'The goal is in reach!' : 'One hop away on another model';
    if (left < 0) message = 'Dead end · Undo to get back on track';
    if (switched) message += ' · Model switched';
    if (unsavedMix && suggested === undefined) message = 'Next hop replaces saved mix';
    el('feedback').textContent = message;
    routeSummary();
    el('feedback').setAttribute('aria-label', `${words[at]}, ${el('count').textContent}. ${away}. ${message}. ${clue}`);
    options.replaceChildren();
    visible.forEach((word, i) => {
      const b = document.createElement('button');
      b.dataset.rank = String(i + 1).padStart(2, '0');
      b.textContent = words[word];
      if (words[word].length >= 12) b.dataset.long = '';
      b.setAttribute(
        'aria-label',
        `From ${words[at]}, rank ${b.dataset.rank}, ${words[word]}${word === goal ? ', goal' : suggested === word ? ', suggested' : ''}`,
      );
      b.className = word === goal ? 'goal' : suggested === word ? 'suggested' : path.includes(word) ? 'visited' : '';
      b.onclick = (e) => {
        const from = e.detail && !reduced.matches && b.getBoundingClientRect();
        unsavedMix = false;
        mix?.via.push(active());
        if (!started) track('journey_started');
        started = true;
        path.push(word);
        draw(!!e.detail);
        if (word === goal) {
          track('journey_finished');
          el('finish').classList.add('celebrate');
        } else if (!e.detail) options.querySelector('button')?.focus();
        else {
          el('hub').focus();
          if (from) {
            const current = el('current');
            const to = current.getBoundingClientRect();
            const x = from.x + (from.width - to.width) / 2 - to.x;
            const y = from.y + (from.height - to.height) / 2 - to.y;
            flight = current.animate([{ transform: `translate(${x}px, ${y}px) scale(.7)` }, { transform: 'none' }], { duration: 280, easing });
          }
        }
      };
      options.append(b);
    });
  }

  button('undo').onclick = () => {
    path.pop();
    switchTo(progress.mix?.via.pop() ?? -1);
    draw();
    el('hub').focus();
  };
  button('reset').onclick = () => {
    el('finish').classList.remove('celebrate');
    path.length = 1;
    started = false;
    hints.length = 0;
    if (progress.mix) progress.mix.via.length = 0;
    draw();
    window.scrollTo(0, 0);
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
  const invite = () => invitation(game, progress, path.at(-1) === goal, `${location.origin}${location.pathname}#${url(!!progress.mix).slice(1)}`, dist[start]);
  button('share').onclick = () => share(invite(), button('share').children[1]);
  button('score').onclick = () => {
    const text = invite();
    postcard(game, progress, models[0].name, dist, text, () => share(text, button('copy-link'), true));
  };
  draw();
}

async function start() {
  const loading = el('loading');
  try {
    // The research index preserves graph row order without the map's categories and senses.
    const [{ tiers, hidden }, catalog, index] = await Promise.all([loadLadder(), json<Models>('/data/models.json'), json<Index>('/research/index.json')]);
    if (!catalog || !index) throw Error('Missing index');
    const { words, version } = index;
    checkModels(catalog);
    if (!/^[a-f0-9]{16}$/.test(version) || !words.every((w) => typeof w === 'string' && /^[a-z]+$/.test(w)) || new Set(words).size !== words.length)
      throw Error('Invalid index');
    const round = roundFor(puzzle, now, tiers);
    if (!round) {
      loading.replaceChildren(el<HTMLTemplateElement>('unknown').content);
      return;
    }
    const { game } = round;
    const variants = [game, ...round.variants.filter((c) => c !== game)];
    const group = variants.map(({ m }) => {
      const model = catalog.models.find((item) => item.id === m);
      if (!model) throw new Error('Unavailable model');
      return model;
    });
    const needed = new URLSearchParams(puzzle).get('mix') === '1' ? group : [group[0]];
    const hide = new Set(hidden.map((w) => words.indexOf(w)).filter((i) => i >= 0));
    const load = async (model: Model) => hideWords(await loadNeighbourRows(model, words.length), hide);
    play(round, group, words, await Promise.all(needed.map(load)), load);
  } catch {
    loading.replaceChildren(el<HTMLTemplateElement>('unavailable').content);
    link('retry').onclick = (e) => {
      e.preventDefault();
      location.reload();
    };
  }
}
void start();
