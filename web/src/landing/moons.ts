// Three moons: how much of each is lit is the share of models that chose that word.
import { $, all, calm, clamp, el, svg, weight } from './core';
import { data, howMany, nearOf } from './store';

const WORDS = ['java', 'milk', 'paris', 'king', 'money', 'butter'];

const SEAS =
  '<circle cx="-34" cy="-38" r="25"/><circle cx="4" cy="-46" r="17"/><circle cx="33" cy="-22" r="21"/><circle cx="-46" cy="4" r="27"/><circle cx="-18" cy="30" r="15"/><circle cx="46" cy="16" r="12"/><circle cx="18" cy="8" r="9"/><circle cx="8" cy="66" r="7"/><circle cx="-30" cy="62" r="5"/>';

// the outline of the lit part of a moon that is `share` full
function phase(share: number): string {
  const x = 100 * Math.abs(1 - 2 * share);
  return `M0-100A100 100 0 0 1 0 100A${x.toFixed(2)} 100 0 0 ${share < 0.5 ? 0 : 1} 0-100Z`;
}

function moon(n: number): { picture: SVGSVGElement; rise: (share: number) => void } {
  const id = `moon${n}`;
  const picture = svg('svg', { viewBox: '-124 -124 248 248', 'aria-hidden': 'true' });
  picture.innerHTML = `<defs><clipPath id="${id}"><path/></clipPath></defs><circle class="halo" r="122" fill="url(#moonglow)"/><circle r="100" fill="#131a31"/><g fill="#0c1226" opacity=".7">${SEAS}</g><g clip-path="url(#${id})"><circle r="100" fill="url(#moonlit)"/><g fill="#a08d78" opacity=".34">${SEAS}</g></g><circle r="100" fill="none" stroke="#5a6690" stroke-opacity=".5"/>`;
  const lit = $<SVGPathElement>('path', picture);
  const halo = $<SVGCircleElement>('.halo', picture);
  const set = (share: number) => {
    lit.setAttribute('d', phase(share));
    halo.style.opacity = String(share);
  };
  set(0.035);
  const rise = (share: number) => {
    if (calm.matches) {
      set(share);
      return;
    }
    const began = performance.now();
    const step = (time: number) => {
      const u = clamp((time - began) / 1500, 0, 1);
      set(0.035 + (share - 0.035) * (1 - (1 - u) ** 3));
      if (u < 1) requestAnimationFrame(step);
    };
    step(began);
  };
  return { picture, rise };
}

let words: string[] = [];
let turn = 0;

async function ask(): Promise<void> {
  const word = words[turn % words.length];
  const near = await nearOf(data.index.get(word) ?? 0);
  const votes = new Map<number, number>();
  for (const row of near) votes.set(row[0], (votes.get(row[0]) ?? 0) + 1);
  // most votes first; a tie goes to the more common word (the lower number)
  const top = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 3);
  const best = top[0][1];
  const total = data.models.length;
  const options = $('#d-opts');
  $('#d-q').textContent = `What goes with ${word}?`;
  $('#d-out').textContent = 'Pick the word you think most models put closest.';
  const choices = [...top]
    .sort((a, b) => (data.words[a[0]] < data.words[b[0]] ? -1 : 1))
    .map(([id, n], i) => {
      const { picture, rise } = moon(i);
      const label = el('span', { className: 'big-w', textContent: data.words[id] });
      const tally = el('small', { textContent: '\u00a0' });
      const button = el('button', { type: 'button' }, picture, label, tally);
      return { id, n, rise, label, tally, button };
    });
  for (const chosen of choices) {
    chosen.button.onclick = (event) => {
      for (const choice of choices) {
        choice.rise(choice.n / total);
        choice.label.style.fontWeight = weight(choice.n / total);
        choice.tally.textContent = howMany(choice.n);
        choice.button.disabled = true;
        choice.button.classList.toggle('yours', choice === chosen);
      }
      // the answers can't be pressed any more, so a key press moves on to the next question
      if (event.detail === 0) $('#d-next').focus({ preventScroll: true });
      const lead = top
        .filter(([, n]) => n === best)
        .map(([id]) => data.words[id])
        .join(' or ');
      const picked = data.words[chosen.id];
      $('#d-out').textContent =
        chosen.n === best
          ? `You think like the crowd. ${chosen.n} of ${total} models chose ${picked} too.`
          : `${chosen.n === 1 ? 'Only 1 model' : `${chosen.n} of ${total} models`} chose ${picked} with you. More went for ${lead}.`;
    };
  }
  options.replaceChildren(...choices.map((choice) => choice.button));
}

let started = false;

/** Asks the first question. A data set without any of the words has no moons. */
export function startMoons(): void {
  if (started) return;
  words = WORDS.filter((word) => data.index.has(word));
  if (!words.length) {
    for (const section of all('#moons')) section.hidden = true;
    return;
  }
  started = true;
  $('#d-next').onclick = () => {
    turn++;
    ask().catch(() => {
      $('#d-out').textContent = 'That word didn’t load. Check your connection and try again.';
    });
  };
  ask().catch(() => {
    started = false;
  });
}
