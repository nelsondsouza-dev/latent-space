// The film plays inside the page, from YouTube. Nothing is asked of YouTube until Play is pressed.
import { track } from '../track';
import { $, all, el } from './core';

// The regular player, not youtube-nocookie.com: when YouTube asks a viewer to prove they are a person,
// only the regular one can use their sign-in. The privacy one shows an error instead of the film.
const PLAYER = 'https://www.youtube.com/embed/PQtjtt-FNEM?autoplay=1&playsinline=1&rel=0&cc_load_policy=1';

let poster: HTMLImageElement | null = null;

function play(): void {
  const player = el('iframe', {
    id: 'player',
    title: 'The Geometry of Meaning, a four-minute film',
    allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
    allowFullscreen: true,
    width: '1280',
    height: '720',
  });
  // YouTube refuses the player without a referrer, and the page otherwise sends none
  player.referrerPolicy = 'strict-origin-when-cross-origin';
  player.src = PLAYER;
  poster = $<HTMLImageElement>('#poster');
  poster.replaceWith(player);
  $('#film').classList.add('playing');
  player.focus({ preventScroll: true });
  track('film_played');
}

/** Removes the player and puts the poster back, so the sound stops. */
export function stopFilm(): void {
  const player = document.getElementById('player');
  if (!player || !poster) return;
  player.replaceWith(poster);
  $('#film').classList.remove('playing');
}

export function setupFilm(): void {
  $('#roll').onclick = play;
  for (const link of all('a[href^="https://youtu.be/"]')) link.addEventListener('click', () => track('film_link_followed'));
}
