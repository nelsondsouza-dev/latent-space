import '../theme';
import type { Models } from '../data';
import { daily, query } from '../journey';
import { loadLadder, roundFor } from '../round';
import type { Standing } from './ranking';

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const message = element('message');
const now = new Date();
const day = now.toISOString().slice(0, 10);

function localKey(board: string) {
  try {
    const stored = JSON.parse(localStorage.getItem(`journey:score:${board}`) || 'null');
    if (stored?.day === day) return stored.key;
  } catch {
    // Public scores are readable even if the browser blocks storage.
  }
}

function render({ total, top, best, rank, tied }: Standing) {
  if (!total) {
    message.textContent = 'No scores yet. Be the first to post one.';
    return;
  }
  const summary = total === 1 ? '1 player' : `${total} players`;
  message.textContent =
    best === null
      ? total > top.length
        ? `Top ${top.length} of ${summary}`
        : summary
      : `You’re ${tied > 1 ? 'tied for ' : ''}#${rank} of ${total} · ${best} hops`;
  const table = document.querySelector('table') as HTMLTableElement;
  const body = table.tBodies[0];
  for (const score of top) {
    const row = body.insertRow();
    if (score.mine) row.className = 'mine';
    row.insertCell().textContent = `#${score.rank}`;
    row.insertCell().textContent = (score.name || 'Anonymous') + (score.mine ? ' (you)' : '');
    row.insertCell().textContent = String(score.hops);
  }
  table.hidden = false;
}

async function openBoard() {
  const { tiers } = await loadLadder();
  const round = roundFor(location.search, now, tiers);
  if (!round) {
    message.textContent = 'This word pair or model is unavailable.';
    const retry = element<HTMLAnchorElement>('retry');
    retry.textContent = 'Today’s leaderboard';
    retry.href = './leaderboard.html';
    retry.hidden = false;
    return;
  }
  const params = new URLSearchParams(location.search);
  const mixed = params.get('mix') === '1';
  const games = tiers.map((pool) => daily(now, pool));
  const labels = ['Easy', 'Medium', 'Hard'];
  const boards = games.map((game, i) => ({ game, label: labels[i], usingMix: false }));
  const custom = mixed || !games.includes(round.game);
  if (custom) boards.unshift({ game: round.game, label: mixed ? 'Mixed' : 'This pair', usingMix: mixed });
  const selected = boards.find((b) => b.label === params.get('daily')) ?? boards.find((b) => b.game === round.game) ?? boards[0];
  for (const board of boards) {
    const { label } = board;
    const tab = document.createElement('a');
    const search = new URLSearchParams(location.search);
    search.set('daily', label);
    tab.href = `?${search}`;
    tab.textContent = label;
    if (board === selected) tab.setAttribute('aria-current', 'page');
    element('games').append(tab);
  }
  const { game, usingMix } = selected;
  const board = usingMix ? `?${new URLSearchParams({ from: game.from, to: game.to, mix: '1' })}` : query(game);
  const play = element<HTMLAnchorElement>('play');
  play.href = `./journey.html${query(game)}${usingMix ? '&mix=1' : ''}`;
  play.textContent = 'Play this pair →';
  element('start').textContent = game.from;
  element('goal').textContent = game.to;
  element('puzzle').hidden = false;
  const models = (await fetch('./data/models.json').then((r) => r.json())) as Models;
  element('model').textContent = usingMix ? 'Four models · Mixed journey' : (models.models.find((m) => m.id === game.m)?.name ?? game.m);
  const response = await fetch('/api/score', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'view', day, board, key: localKey(board) }),
    signal: AbortSignal.timeout(6000),
  });
  if (response.status === 429) {
    message.textContent = 'Too many requests. Try again in a minute or keep playing.';
    element('retry').hidden = false;
    return;
  }
  if (!response.ok) throw Error('Scores unavailable');
  render(await response.json());
}

element('date').textContent = now.toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
if (import.meta.env.DEV && import.meta.env.MODE === 'leaderboard') {
  void openBoard().catch(() => {
    message.textContent = 'Scores are unavailable right now. You can still play.';
    element('retry').hidden = false;
  });
} else message.textContent = 'Scores are unavailable.';
