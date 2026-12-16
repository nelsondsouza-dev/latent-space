import { readFileSync } from 'node:fs';
import type { Model } from '../src/data';

// Links use positions in these sets. Keep published sets and the order of each pair stable.
const pairs = [
  ['home', 'family', 'house'],
  ['light', 'heavy', 'dark'],
  ['dream', 'sleep', 'vision'],
  ['fire', 'smoke', 'water'],
  ['heart', 'brain', 'soul'],
  ['moon', 'star', 'sun'],
  ['ring', 'bell', 'circle'],
  ['space', 'room', 'time'],
  ['coffee', 'chocolate', 'tea'],
  ['music', 'art', 'melody'],
  ['rain', 'snow', 'storm'],
  ['wave', 'tide', 'ripple'],
  ['mountain', 'hill', 'valley'],
  ['forest', 'tree', 'jungle'],
  ['snow', 'winter', 'ice'],
  ['night', 'day', 'darkness'],
  ['shadow', 'ghost', 'shade'],
  ['star', 'sun', 'moon'],
  ['silence', 'quiet', 'solitude'],
  ['clock', 'watch', 'time'],
];

export function duetCards(dir: string, models: Model[]) {
  const { words }: { words: string[] } = JSON.parse(readFileSync(`${dir}/words.json`, 'utf8'));
  const tables = models.map((m) => readFileSync(`${dir}/${m.nn}`));
  return pairs
    .map(([cue, ...choices]) => {
      const from = words.indexOf(cue);
      const buttons = choices.map((choice) => {
        const to = words.indexOf(choice);
        const count = tables.filter((table) => {
          if (from < 0 || to < 0) return false;
          for (let i = 0; i < 10; i++) if (table.readUInt16LE(20 * from + 2 * i) === to) return true;
          return false;
        }).length;
        return `<button data-count="${count}/${models.length}">${choice}</button>`;
      });
      const art = readFileSync(new URL(`../src/duet/${cue}.svg`, import.meta.url), 'utf8').replace('<svg ', `<svg id="art-${cue}" `);
      return `<section hidden>${art}<h2 tabindex="-1">${cue}</h2><p>Which word comes to mind first?</p><div>${buttons.join('')}</div></section>`;
    })
    .join('');
}
