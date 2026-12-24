// The home page: sets every part up, shows the page in the address bar, then loads the data and brings it to life.
import { setupBridge } from './bridge';
import { setupBubble } from './bubble';
import { starCloud } from './cloud-maps';
import { $, drawSuns, onView } from './core';
import { setupDrift } from './drift';
import { setupFilm } from './film';
import { setupJourney } from './journey';
import { setupNotes } from './notes';
import { pruneChips, setupPicker } from './picker';
import { askToReload, route, routeWithData, setupSite } from './site';
import { loadData, selection, setWord, startWord } from './store';
import { setupStory } from './story';
import { setupToys } from './toys';
import { setupWall } from './wall';

drawSuns();
setupPicker();
setupStory();
setupToys();
setupBridge();
setupFilm();
setupWall();
setupNotes();
setupJourney();
setupSite();
route();

async function start(): Promise<void> {
  // the wall and the piles measure words, so the display face should be there first
  const font = document.fonts?.load('500 40px "Noto Serif Display"').catch(() => undefined);
  await Promise.all([loadData(), font]);
  pruneChips();
  setupBubble();
  setupDrift();
  onView(
    $('#ending'),
    () => {
      // without the map the ending is its words alone
      starCloud().catch(() => undefined);
    },
    0.01,
  );
  selection.word = startWord();
  await setWord(selection.word);
  routeWithData();
}

start().catch(() => {
  // the opening is a long scroll through the cloud; without the words it is one plain screen
  $('#story').classList.add('plain');
  $('#j-lead').textContent = '';
  askToReload('The words didn’t load.');
});
