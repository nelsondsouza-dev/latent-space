import { get } from './research-ui';

// A link carries a deck, then optionally an invitation and a reply. Picks stay out of requests.
export function duet() {
  const match = /^#duet=([01])(?:\.([01]{5})(?:\.([01]{5}))?)?$/.exec(location.hash);
  const board = get('#duet');
  board.hidden = !match;
  if (!match) return false;
  const [, deck, friend, reply] = match;
  const cards = [...board.querySelectorAll<HTMLElement>('section')].slice(+deck * 5, +deck * 5 + 5);
  const finish = get('#pairing');
  let picks = reply || '';
  let current = finish;
  function draw() {
    current.hidden = true;
    const n = picks.length;
    current = cards[n] || finish;
    current.hidden = false;
    get('#round').textContent = n < 5 ? `${n + 1} / 5` : '';
    get('#previous').hidden = !n || (n === 5 && !!friend);
    board.querySelectorAll('#duet-line polyline').forEach((line, i) => {
      const bits = i ? (n === 5 && friend) || '' : picks;
      const points = Array.from(bits, (bit, j) => `${30 + 60 * j},${+bit ? 37 : 11}`).join(' ');
      line.setAttribute('points', bits ? `2,24 ${points} ${60 * bits.length - 2},24` : '');
    });
    if (n === 5) result();
    get('h2', current).focus();
    scrollTo(0, 0);
  }
  function result() {
    get('#line-words').innerHTML = cards.map((card) => `<span>${get('h2', card).textContent}</span>`).join('');
    const matches = cards.filter((_, i) => friend?.[i] === picks[i]).length;
    const title = friend ? `${matches} of 5 in common` : 'Your five words';
    get('h2', finish).textContent = title;
    finish.classList.toggle('friends', !!friend);
    get('#thread').innerHTML = cards
      .map((card, i) => {
        const choices = card.querySelectorAll('button');
        const mine = choices[+picks[i]];
        const other = friend && choices[+friend[i]];
        return `<div class="${other === mine ? 'together' : ''}"><b>${get('h2', card).textContent}</b><span>${mine.textContent}</span><i aria-hidden="true"></i><span>${other ? other.textContent : mine.dataset.count}</span></div>`;
      })
      .join('');
    get('#mine').textContent = reply ? 'Reply' : 'You';
    get('.columns .friend').textContent = reply ? 'Invite' : 'Friend';
    const next = get('#forward');
    next.hidden = !friend || !!reply;
    next.textContent = 'Invite another friend';
    const native = get('#send-duet');
    native.hidden = !!reply || !navigator.share;
    const share = get('#invite');
    share.hidden = !!reply;
    get('#includes').hidden = !!reply;
    native.textContent = friend ? 'Share result' : 'Share invitation';
    share.textContent = native.hidden ? (friend ? 'Copy our result' : 'Copy invitation') : 'Copy link';
    function copy(button: HTMLElement, both: boolean) {
      const text = both
        ? `Word Duet · We matched on ${matches} out of five. See our words.`
        : 'Word Duet · Do we think alike? Pick five words and see where we match.';
      const link = `${location.origin}${location.pathname}#duet=${deck}.${both ? `${friend}.` : ''}${picks}`;
      if (button === share)
        native.onclick = async () => {
          try {
            await navigator.share({ text, url: link });
          } catch (error) {
            if (!(error instanceof DOMException && error.name === 'AbortError')) native.hidden = true;
          }
        };
      button.onclick = async function send() {
        try {
          await navigator.clipboard.writeText(`${text}\n${link}`);
          if (button.onclick === send) button.textContent = 'Copied ✓';
        } catch {
          window.prompt('Copy link', link);
        }
      };
    }
    copy(share, !!friend);
    copy(next, false);
    get<HTMLAnchorElement>('#again').href = `#duet=${1 - Number(deck)}`;
  }
  board.querySelectorAll<HTMLButtonElement>('section button').forEach((b, i) => {
    b.onclick = () => {
      picks += i % 2;
      draw();
    };
  });
  get('#previous').onclick = () => {
    picks = picks.slice(0, -1);
    draw();
  };
  board.querySelectorAll('section').forEach((card) => {
    card.hidden = true;
  });
  board.classList.toggle('invited', !!friend);
  draw();
  return true;
}
