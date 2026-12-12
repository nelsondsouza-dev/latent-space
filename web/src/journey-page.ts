import { loadIndex, loadNeighbourRows, type Model } from './data';
import { type Challenge, challenges, choices, daily, distances, friendTarget, hint, invitation, query, resolveGame, restore, shortestPath } from './journey';

const el = (id: string) => document.getElementById(id) as HTMLElement;
const button = (id: string) => el(id) as HTMLButtonElement;
const link = (id: string) => el(id) as HTMLAnchorElement;
const dialog = (id: string) => el(id) as HTMLDialogElement;
const today = daily(new Date());
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const easing = getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim();
button('help').onclick = () => dialog('rules').showModal();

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

async function share(text: string) {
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
    notify('Challenge copied · Your route stays secret');
  } catch {
    const area = document.querySelector('textarea') as HTMLTextAreaElement;
    area.value = text;
    dialog('copy').showModal();
    area.select();
  }
}

function play(game: Challenge, model: Model, models: Model[], words: string[], rows: Uint16Array) {
  const start = words.indexOf(game.from),
    goal = words.indexOf(game.to);
  if (start === -1 || goal === -1) throw new Error('Missing endpoints');
  const dist = distances(rows, goal);
  if (dist[start] < 1) throw new Error('No path');
  const target = friendTarget(location.search, dist[start]);
  const key = `journey:v1${query(game)}`;
  let saved = null;
  try {
    saved = localStorage.getItem(key);
  } catch {
    /* Storage may be turned off. */
  }
  const progress = restore(saved, rows, dist, start);
  const { path, hints } = progress;
  const alternatives = challenges.filter((c) => c.from !== game.from);
  link('next').href = query(alternatives[Math.floor(Math.random() * alternatives.length)]);
  link('today').hidden = game === today;
  const date = new Date().toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  el('edition').textContent = target ? `Friend’s target · ${target} hops` : game === today ? `Daily journey  ·  ${date} UTC` : 'Open journey';
  el('from').textContent = game.from;
  el('to').textContent = game.to;
  el('model').textContent = `${model.name} · Layer ${model.layer}`;
  document.title = `${game.from} → ${game.to} · Semantic Journey`;
  el('loading').hidden = true;
  const main = document.querySelector('main') as HTMLElement;
  main.hidden = false;
  const options = el('options');
  let pulse: Animation | undefined;
  button('reveal').onclick = () => {
    el('optimal').textContent = shortestPath(rows, dist, start)
      .map((i) => words[i])
      .join(' → ');
    dialog('solution').showModal();
  };

  // Only fetch a second model once the route is complete.
  async function compareRoute() {
    const variants = challenges.filter((c) => c.from === game.from && c.to === game.to);
    const other = variants[(variants.indexOf(game) + 1) % variants.length];
    const second = models.find((m) => m.id === other.m);
    el('cross').hidden = true;
    if (!second) return;
    try {
      const nextRows = await loadNeighbourRows(second, words.length);
      if (path.at(-1) !== goal || distances(nextRows, goal)[start] < 1) return;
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

  function draw(moved = false) {
    pulse?.cancel();
    const at = path[path.length - 1],
      hops = path.length - 1;
    const won = at === goal;
    if (won) progress.best = Math.min(progress.best ?? hops, hops);
    try {
      localStorage.setItem(key, JSON.stringify(progress));
    } catch {
      notify('Progress cannot be saved in this browser');
    }
    link('explore').href = `./?${new URLSearchParams({ m: model.id, w: words[at] })}`;
    el('board').hidden = won;
    el('finish').hidden = !won;
    button('undo').disabled = !hops;
    button('undo').hidden = button('hint').hidden = button('share').hidden = won;
    button('reset').disabled = !hops && !hints.length;
    button('reset').textContent = won ? 'Play again' : 'Restart';
    el('count').textContent = `${hops} hop${hops === 1 ? '' : 's'}`;
    el('path').textContent = path.map((i) => words[i]).join('  →  ');
    el('path').scrollLeft = el('path').scrollWidth;
    el('instruction').textContent = won ? '' : 'Pick a neighbour. Find the shortest route.';
    if (won) {
      el('feedback').textContent = '';
      el('result').textContent =
        hops === dist[start] ? 'Shortest route!' : target && hops <= target ? (hops === target ? 'Target matched!' : 'Target beaten!') : 'You made it!';
      el('stats').textContent = `${hops} hops · ${hints.length} hint${hints.length === 1 ? '' : 's'} · Shortest ${dist[start]} · Your best ${progress.best}`;
      el('result').focus({ preventScroll: true });
      void compareRoute();
      return;
    }
    el('current').textContent = words[at];
    el('current').style.setProperty('--word-fit', `${10 / Math.max(5, words[at].length)}rem`);
    const suggested = hints.includes(at) ? hint(rows, dist, at) : undefined;
    button('hint').disabled = dist[at] <= 1 || suggested !== undefined;
    const prev = dist[path[path.length - 2]];
    const warmer = dist[at] >= 0 && dist[at] < prev;
    el('feedback').classList.toggle('warm', warmer);
    if (moved && !reduced.matches && dist[at] !== prev) {
      const edge = el('pulse');
      edge.classList.toggle('warm', warmer);
      pulse = edge.animate([{ opacity: 0 }, { opacity: 0.36, offset: 0.2 }, { opacity: 0 }], { duration: 290 });
    }
    let message = hops === 0 ? 'Ten neighbours, ranked by closeness' : dist[at] < prev ? 'Warmer ↑' : dist[at] > prev ? 'Colder ↓' : 'Same distance';
    if (suggested !== undefined) message = `Try “${words[suggested]}”`;
    if (dist[at] === 1) message = 'One hop away!';
    if (dist[at] < 0) message = 'Dead end · Undo to get back on track';
    el('feedback').textContent = message;
    el('feedback').setAttribute('aria-label', `${words[at]}, ${hops} hops. ${message}`);
    options.replaceChildren();
    choices(rows, at).forEach((word, i) => {
      const b = document.createElement('button');
      const rank = document.createElement('small');
      rank.textContent = String(i + 1).padStart(2, '0');
      b.append(rank, words[word]);
      b.setAttribute('aria-label', `${words[word]}, rank ${i + 1}${word === goal ? ', goal' : suggested === word ? ', suggested' : ''}`);
      b.className = word === goal ? 'goal' : suggested === word ? 'suggested' : path.includes(word) ? 'visited' : '';
      b.onmouseenter = b.onfocus = () => lines.children[i]?.classList.add('active');
      b.onmouseleave = b.onblur = () => lines.children[i]?.classList.remove('active');
      b.onclick = (e) => {
        path.push(word);
        draw(true);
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
    if (path.length > 1) path.pop();
    draw();
  };
  button('reset').onclick = () => {
    path.length = 1;
    hints.length = 0;
    draw();
    options.querySelector('button')?.focus();
  };
  button('hint').onclick = () => {
    hints.push(path[path.length - 1]);
    draw();
    options.querySelector<HTMLButtonElement>('.suggested, .goal')?.focus();
  };
  button('score').onclick = button('share').onclick = () => share(invitation(game, progress, path.at(-1) === goal, new URL(query(game), location.href).href));
  draw();
}

async function start() {
  const game = resolveGame(location.search, today);
  try {
    if (!game) throw new Error('Unknown challenge');
    const { words, models } = await loadIndex();
    const model = models.models.find((m) => m.id === game.m);
    if (!model) throw new Error('Unavailable model');
    play(game, model, models.models, words.words, await loadNeighbourRows(model, words.words.length));
  } catch {
    const retry = document.createElement('a');
    retry.href = game ? location.href : 'journey.html';
    retry.textContent = game ? 'Try again' : 'Play today’s pair';
    el('loading').replaceChildren(game ? 'Neighbours unavailable for this route. ' : 'Unknown challenge. ', retry);
  }
}
void start();
