import { loadIndex, loadNeighbourRows, type Model } from './data';
import { choices, distances, friendTarget, hint, invitation, query, restore, shortestPath } from './journey';
import { mixedDistances } from './journey-mix';
import { modelWheel } from './journey-wheel';
import { loadLadder, type Round, roundFor } from './round';

const el = (id: string) => document.getElementById(id) as HTMLElement;
const button = (id: string) => el(id) as HTMLButtonElement;
const link = (id: string) => el(id) as HTMLAnchorElement;
const dialog = (id: string) => el(id) as HTMLDialogElement;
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

// A small burst at the goal. Only a fresh pointer win gets the celebration.
function celebrate() {
  const badge = document.querySelector('.badge');
  if (!badge?.clientWidth) return;
  for (let i = 0; i < 12; i++) {
    const star = document.createElement('span');
    star.textContent = '✦';
    badge.append(star);
    const ray = `rotate(${i * 30}deg)`;
    const burst = star.animate(
      [
        { transform: `${ray} translateY(-36px)`, opacity: 1 },
        { transform: `${ray} translateY(-${i % 2 ? 70 : 95}px)`, opacity: 0 },
      ],
      { duration: 540, easing },
    );
    burst.onfinish = () => star.remove();
  }
}

async function share(text: string, status: Element) {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = 'Copied ✓';
    setTimeout(() => {
      status.textContent = '';
    }, 2000);
  } catch {
    const area = document.querySelector('textarea') as HTMLTextAreaElement;
    area.value = text;
    dialog('copy').showModal();
    area.select();
  }
}

function play(round: Round, models: Model[], words: string[], graphs: Uint16Array[]) {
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
  const progress = restore(saved(graphs.length > 1), graphs.length > 1 ? graphs : graphs[0], dist, start);
  const { path, hints } = progress;
  const active = () => progress.mix?.active ?? 0;
  link('next').href = query(round.another);
  link('advance').href = query(round.next);
  link('advance').textContent = `${round.action} →`;
  link('advance').title = `${round.next.from} → ${round.next.to}`;
  const date = now.toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  el('from').textContent = game.from;
  el('to').textContent = game.to;
  document.title = `${game.from} → ${game.to} · Semantic Journey`;
  el('loading').hidden = true;
  const main = document.querySelector('main') as HTMLElement;
  main.hidden = false;
  const options = el('options');
  let pulse: Animation | undefined;
  function switchTo(index: number) {
    const mix = progress.mix;
    if (!mix || index < 0 || index === mix.active) return;
    mix.previous = mix.active;
    mix.active = index;
  }
  const openWheel = modelWheel(models, async (i, current) => {
    if (!progress.mix) {
      // Keep the original game intact. A mixed run has its own URL, saved state and optimum.
      let all: Uint16Array[];
      try {
        all = await Promise.all(models.map((m) => loadNeighbourRows(m, words.length)));
      } catch {
        return false;
      }
      if (!current()) return false;
      graphs = all;
      dist = mixedDistances(graphs, goal);
      progress.best = restore(saved(true), graphs, dist, start).best;
      progress.mix = { active: 0, previous: -1, via: Array(path.length - 1).fill(0) };
      target = null;
      history.replaceState(null, '', url(true));
    }
    switchTo(i);
    draw();
    return true;
  });
  button('model').onclick = () => {
    link('resume').hidden = !!progress.mix || !saved(true);
    link('resume').href = url(true);
    openWheel(active(), !!progress.mix);
  };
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
      const nextRows = await loadNeighbourRows(second, words.length);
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
    pulse?.cancel();
    const at = path[path.length - 1],
      hops = path.length - 1;
    const won = at === goal;
    const { mix } = progress;
    const model = models[active()];
    const rows = graphs[active()];
    const mode = mix ? 'Mixed journey' : round.daily ? `Daily · ${round.level} · ${date} UTC` : round.level || 'Open journey';
    el('edition').textContent = target ? `${mix ? 'Mixed · ' : ''}Friend’s target · ${target} hops` : mode;
    link('today').hidden = !mix && round.opener;
    if (mix) {
      link('today').textContent = 'Original';
      link('today').href = query(game);
    }
    el('model-name').textContent = `${model.name} · Layer ${model.layer}`;
    button('model').setAttribute('aria-label', `${won ? '' : 'Switch model, '}${model.name}, layer ${model.layer}`);
    button('model').disabled = won;
    button('previous').hidden = won || !mix || mix.previous < 0;
    if (mix && mix.previous >= 0) {
      const label = `Back to ${models[mix.previous].name}`;
      button('previous').title = label;
      button('previous').setAttribute('aria-label', label);
    }
    if (won) progress.best = Math.min(progress.best ?? hops, hops);
    try {
      localStorage.setItem(key(!!mix), JSON.stringify(progress));
    } catch {
      notify('Progress cannot be saved in this browser');
    }
    link('explore').href = `./?${new URLSearchParams({ m: model.id, w: words[at] })}`;
    el('board').hidden = won;
    el('finish').hidden = !won;
    link('advance').hidden = !won;
    button('undo').disabled = !hops;
    button('undo').hidden = button('hint').hidden = button('share').hidden = won;
    button('reset').disabled = !hops && !hints.length;
    button('reset').textContent = won ? 'Play again' : 'Restart';
    el('count').textContent = `${hops} hop${hops === 1 ? '' : 's'}`;
    routeSummary();
    button('path').setAttribute('aria-label', `Show full route, ${hops} hops to ${words[at]}`);
    el('instruction').textContent = won ? '' : 'Pick a neighbour. Find the shortest route.';
    if (won) {
      el('feedback').textContent = '';
      el('result').textContent =
        hops === dist[start] ? 'Shortest route!' : target && hops <= target ? (hops === target ? 'Target matched!' : 'Target beaten!') : 'You made it!';
      const goalText = target ? ` · Target ${target}` : '';
      el('stats').textContent =
        `${hops} hops · ${hints.length} hint${hints.length === 1 ? '' : 's'}${goalText} · ${mix ? 'Mixed shortest' : 'Shortest'} ${dist[start]} · Your best ${progress.best}`;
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
      const edge = el('pulse');
      edge.classList.toggle('warm', warmer);
      pulse = edge.animate([{ opacity: 0 }, { opacity: 0.36, offset: 0.2 }, { opacity: 0 }], { duration: 260, easing });
    }
    let message = hops === 0 ? 'Ten neighbours, ranked by closeness' : dist[at] < prev ? 'Warmer ↑' : dist[at] > prev ? 'Colder ↓' : 'Same distance';
    if (suggested !== undefined) message = `Try “${words[suggested]}”`;
    if (dist[at] === 1) message = choices(rows, at).includes(goal) ? 'One hop away!' : 'One hop away on another model';
    if (dist[at] < 0) message = 'Dead end · Undo to get back on track';
    if (switched) message += ' · Model switched';
    el('feedback').textContent = message;
    el('feedback').setAttribute('aria-label', `${words[at]}, ${hops} hops. ${message}`);
    options.replaceChildren();
    choices(rows, at).forEach((word, i) => {
      const b = document.createElement('button');
      const rank = document.createElement('small');
      rank.textContent = String(i + 1).padStart(2, '0');
      b.append(rank, words[word]);
      if (words[word].length >= 12) b.dataset.long = '';
      b.setAttribute('aria-label', `${words[word]}, rank ${i + 1}${word === goal ? ', goal' : suggested === word ? ', suggested' : ''}`);
      b.className = word === goal ? 'goal' : suggested === word ? 'suggested' : path.includes(word) ? 'visited' : '';
      b.onmouseenter = b.onfocus = () => lines.children[i]?.classList.add('active');
      b.onmouseleave = b.onblur = () => lines.children[i]?.classList.remove('active');
      b.onclick = (e) => {
        mix?.via.push(active());
        path.push(word);
        draw(e.detail !== 0);
        if (e.detail === 0) options.querySelector('button')?.focus();
        else if (!reduced.matches) {
          if (word === goal) celebrate();
          el(word === goal ? 'finish' : 'current').animate(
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
  for (const action of [button('score'), button('share')]) {
    action.onclick = () => share(invitation(game, progress, path.at(-1) === goal, new URL(url(!!progress.mix), location.href).href), action.children[1]);
  }
  draw();
}

async function start() {
  const [tiers, index] = await Promise.all([loadLadder(), loadIndex().catch(() => null)]);
  const round = roundFor(location.search, now, tiers);
  try {
    if (!round || !index) throw new Error('Unavailable challenge');
    const { game } = round;
    const { words, models } = index;
    const variants = [game, ...round.variants.filter((c) => c !== game)];
    const group = variants.map(({ m }) => {
      const model = models.models.find((item) => item.id === m);
      if (!model) throw new Error('Unavailable model');
      return model;
    });
    const needed = new URLSearchParams(location.search).get('mix') === '1' ? group : [group[0]];
    play(round, group, words.words, await Promise.all(needed.map((m) => loadNeighbourRows(m, words.words.length))));
    if (!tiers.length) notify('Daily list unavailable · Playing a classic pair');
  } catch {
    const retry = document.createElement('a');
    const unknown = !round && tiers.length > 0;
    retry.href = unknown ? 'journey.html' : location.href;
    retry.textContent = unknown ? 'Play today’s pair' : 'Try again';
    el('loading').replaceChildren(unknown ? 'Unknown challenge. ' : 'Journey data unavailable for this route. ', retry);
  }
}
void start();
