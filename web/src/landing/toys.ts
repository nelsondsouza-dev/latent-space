// The experiments people can play with. Each one exists once and moves between the front page and its own research note,
// so it keeps its state. The bridge is in bridge.ts.
import { $, all, calm, el, pixelRatio } from './core';

const TOYS = ['dots', 'report', 'bridge', 'records'];

/** Puts each experiment into the slot of the page being shown. */
export function placeToys(view: HTMLElement): void {
  for (const toy of TOYS) view.querySelector(`[data-slot=${toy}]`)?.append($(`#toy-${toy}`));
}

/** Takes every experiment out of the page, before a page is rebuilt. */
export function dockToys(): void {
  for (const toy of TOYS) $('#dock').append($(`#toy-${toy}`));
}

/* ---------- 530 shared mistakes ---------- */

const BINS = [
  ['318', 'both right', '#14161c'],
  ['207', 'partly right', '#b9bcc4'],
  ['13', 'still wrong or new', '#d6331a'],
];

interface Dot {
  /** Which bin it lands in. */
  bin: number;
  /** One of the new mistakes that drop in. */
  fresh: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  tx: number;
  ty: number;
  /** When it starts to move. */
  at: number;
}

function setupMistakes(): void {
  const canvas = $<HTMLCanvasElement>('#dc');
  const context = canvas.getContext('2d');
  if (!context) return;
  for (const [n, label] of BINS) $('#bins').append(el('div', {}, el('b', { textContent: n }), label));
  const dot = (bin: number, fresh: boolean, y: number): Dot => ({ bin, fresh, x: 0, y, vx: 0, vy: 0, r: 0, tx: 0, ty: 0, at: 0 });
  const dots: Dot[] = [];
  for (let i = 0; i < 530; i++) dots.push(dot(i < 318 ? 0 : i < 525 ? 1 : 2, false, 0));
  for (let i = 0; i < 8; i++) dots.push(dot(2, true, -20));
  const order = Array.from({ length: 530 }, (_, i) => i).sort((a, b) => ((a * 7919) % 530) - ((b * 7919) % 530));
  let visible = false;
  let fixed = false;
  let raf = 0;

  function aim(now: boolean): void {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!fixed) {
      // never negative: the canvas can be measured before it has a height
      const radius = Math.max(0, Math.min(w, h) / 2 - 6);
      order.forEach((i, n) => {
        const q = Math.sqrt((n + 0.5) / 530);
        const angle = n * 2.399963;
        dots[i].tx = w / 2 + radius * q * Math.cos(angle);
        dots[i].ty = h / 2 + radius * q * Math.sin(angle);
        dots[i].r = radius * (0.017 + 0.0125 * q);
      });
      dots.slice(530).forEach((p, i) => {
        p.tx = w * (0.72 + 0.03 * i);
        p.ty = -30;
        p.r = 6;
      });
    } else {
      const filled = [0, 0, 0];
      const binWidth = w / 3;
      const columns = Math.max(10, Math.floor((binWidth * 0.8) / 15));
      const cell = (binWidth * 0.8) / columns;
      const rowHeight = Math.min(cell, (h / Math.ceil(318 / columns)) * 0.97);
      for (const p of dots) {
        const j = filled[p.bin]++;
        p.tx = binWidth * (p.bin + 0.1) + ((j % columns) + 0.5) * cell;
        p.ty = h - 8 - ((j / columns) | 0) * rowHeight;
        p.r = Math.min(cell * 0.42, rowHeight * 0.44, 6.4);
      }
    }
    if (now)
      for (const p of dots) {
        p.x = p.tx;
        p.y = p.ty;
        p.vx = p.vy = 0;
      }
  }

  function paint(): void {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const ratio = pixelRatio();
    if (!w || !context) return;
    if (canvas.width !== ((w * ratio) | 0) || canvas.height !== ((h * ratio) | 0)) {
      canvas.width = w * ratio;
      canvas.height = h * ratio;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, w, h);
    let moving = false;
    const now = performance.now();
    for (const p of dots) {
      const go = !p.at || now > p.at;
      if (go) {
        p.vx = (p.vx + (p.tx - p.x) * 0.022) * 0.84;
        p.vy = (p.vy + (p.ty - p.y) * 0.022) * 0.84;
        p.x += p.vx;
        p.y += p.vy;
      }
      if (!go || Math.abs(p.tx - p.x) + Math.abs(p.ty - p.y) > 0.4) moving = true;
      context.beginPath();
      context.arc(p.x, p.y, p.r, 0, 7);
      context.fillStyle = fixed && go && !p.fresh ? BINS[p.bin][2] : '#d6331a';
      context.fill();
    }
    raf = 0;
    if (moving && visible) kick();
  }

  function kick(): void {
    if (!raf) raf = requestAnimationFrame(paint);
  }

  new ResizeObserver(() => {
    aim(true);
    kick();
    paint();
  }).observe(canvas);
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) kick();
  }).observe(canvas);
  const fix = $('#fix');
  fix.onclick = () => {
    fixed = !fixed;
    const now = performance.now();
    aim(calm.matches);
    dots.forEach((p, i) => {
      p.at = calm.matches ? 0 : now + (p.fresh && fixed ? 1900 + (i - 530) * 120 : p.bin * 420 + Math.random() * 700);
    });
    $('#bins').classList.toggle('on', fixed);
    fix.textContent = fixed ? 'Put the mistakes back' : 'Ask the four questions';
    $('#fixo').textContent = fixed
      ? '318 fully fixed. But 8 brand new shared mistakes dropped in, and 204 answers that had been reliably right became shaky.'
      : 'Who won? Who lost? Then both again, with every result reversed.';
    visible = true;
    kick();
    if (calm.matches) paint();
  };
}

/* ---------- the match report ---------- */

function showReport(covered: boolean): void {
  $('#duo').replaceChildren(
    ...['OLMo 2 1B', 'Qwen3 1.7B'].map((name) =>
      el(
        'div',
        { className: covered ? 'yes' : 'no' },
        el('b', { textContent: covered ? 'Mark Noble' : 'Enner Valencia' }),
        el('span', { textContent: name + (covered ? ', right' : ', wrong') }),
      ),
    ),
  );
  if (!calm.matches)
    all('#duo b').forEach((answer, i) => {
      answer.animate(
        [
          { opacity: 0, transform: 'translateY(14px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 480, delay: i * 110, fill: 'backwards', easing: 'cubic-bezier(.2,.7,.2,1)' },
      );
    });
  $('#g85').classList.toggle('hid', covered);
  $('#g85').ariaHidden = String(covered);
  $('#cover').textContent = covered ? 'Uncover the other goal' : 'Cover the other goal';
  $('#cover').setAttribute('aria-pressed', String(covered));
  $('#covero').textContent = covered
    ? 'Now both are right. Across 416 questions like this, both models got 371 right instead of 306. It also cost 20 answers that had been right.'
    : 'Both models name the wrong player, even though the answer is on the page.';
}

function setupReport(): void {
  let covered = false;
  showReport(covered);
  $('#cover').onclick = () => {
    covered = !covered;
    showReport(covered);
  };
}

/* ---------- 257 songs, title or no title ---------- */

function setupRecords(): void {
  const records = $('#rec');
  for (let i = 0; i < 257; i++) records.append(el('i'));
  let hidden = false;
  const button = $('#untitle');
  button.onclick = () => {
    hidden = !hidden;
    records.classList.toggle('blank', hidden);
    button.textContent = hidden ? 'Put the titles back' : 'Hide every song title';
    $('#untitleo').textContent = hidden
      ? 'Nothing changed. The model gave the same artist for all 257 songs, and was wrong every time. It never needed the title.'
      : '';
  };
}

export function setupToys(): void {
  setupMistakes();
  setupReport();
  setupRecords();
}
