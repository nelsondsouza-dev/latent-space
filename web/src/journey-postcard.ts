import { requireEl } from './dom';
import type { Challenge, Progress } from './journey';
import { track } from './track';

/** A reproducible sky for each route. Never draw or send the intermediate words. */
export function postcard(game: Challenge, progress: Progress, model: string, dist: Int32Array, text: string, copy: () => void) {
  const dialog = requireEl<HTMLDialogElement>('#postcard');
  const canvas = requireEl<HTMLCanvasElement>('canvas', dialog);
  const send = requireEl<HTMLButtonElement>('#send');
  const save = requireEl<HTMLAnchorElement>('#save');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return copy();
  const { path, hints, mix } = progress;
  const hops = path.length - 1;
  const shortest = hops === dist[path[0]];
  const title = `${game.from} → ${game.to}`;
  const result = shortest ? 'SHORTEST ROUTE' : 'ROUTE FOUND';
  const score = `${hops} hops  ·  ${hints.length} hint${hints.length === 1 ? '' : 's'}`;
  canvas.setAttribute('aria-label', `${title}, ${result}, ${score}`);
  const style = getComputedStyle(document.documentElement);
  // The exported sky stays dark in both page themes.
  const ice = '#93d9ff';
  const gold = '#ffd18d';
  const accent = shortest ? gold : ice;
  const sky = ctx.createRadialGradient(840, 480, 0, 660, 380, 720);
  sky.addColorStop(0, shortest ? '#403049' : '#193959');
  sky.addColorStop(0.6, '#0e1d36');
  sky.addColorStop(1, '#07080c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1200, 900);
  let seed = path.reduce((s, id, i) => (Math.imul(s, 31) + id + (mix?.via[i] ?? 0)) >>> 0, 1);
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  const dot = (x: number, y: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (let i = 0; i < 1300; i++) {
    ctx.globalAlpha = 0.12 + random() ** 3 * 0.74;
    dot(random() * 1200, random() * 900, 0.6 + random() ** 4 * 2, i % 5 ? ice : gold);
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#a6dcff33';
  for (const radius of [90, 130, 240, 440, 460, 720]) {
    ctx.beginPath();
    ctx.arc(1060, 328, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeRect(32, 32, 1136, 836);
  const label = (value: string, x: number, y: number, size: number, color: string) => {
    ctx.fillStyle = color;
    ctx.font = `600 ${size}px ${style.fontFamily}`;
    ctx.fillText(value, x, y, 1032);
  };
  label('✦   SEMANTIC JOURNEY', 84, 119, 30, ice);
  ctx.textAlign = 'right';
  label(result, 1116, 119, 30, accent);
  ctx.textAlign = 'left';
  label(title, 80, 249, 98, '#f2f8ff');
  const line = ctx.createLinearGradient(140, 0, 1060, 0);
  line.addColorStop(0, ice);
  line.addColorStop(1, gold);
  ctx.strokeStyle = line;
  ctx.lineWidth = 4;
  // Sample only when the marks would overlap. The full path still seeds the sky.
  const steps = Math.min(hops, Math.floor(920 / 24));
  const peak = path.reduce((a, word) => Math.max(a, dist[word]), 0);
  let last = 0;
  for (let i = 0; i <= steps; i++) {
    const x = 140 + (920 * i) / steps;
    const y = 328 + (204 * dist[path[Math.round((i * hops) / steps)]]) / peak;
    if (i) {
      ctx.beginPath();
      ctx.moveTo(x - 920 / steps, last);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    last = y;
    ctx.shadowColor = i === steps ? gold : ice;
    ctx.shadowBlur = 32;
    if (i === steps) label('✦', x - 41, y + 33, 96, gold);
    else {
      dot(x, y, i ? 11 : 21, i ? '#fff' : ice);
      if (!i) dot(x, y, 13, '#102038');
    }
    ctx.shadowBlur = 0;
  }
  label(score, 84, 660, 58, accent);
  label(mix ? 'Mixed models' : model, 84, 717, 34, '#c2cede');
  label(shortest ? 'Can you match it?' : 'Can you beat it?', 84, 817, 38, '#f2f8ff');
  ctx.textAlign = 'right';
  label('adaptiveweights.com/journey', 1116, 817, 30, ice);
  ctx.textAlign = 'left';

  requireEl('#copy-link').onclick = copy;
  send.hidden = save.hidden = true;
  const caption = requireEl('p', dialog);
  // Chromium can defer toBlob for several seconds after rotation. Encode the fixed-size
  // card once so Save and Share are ready together and retain the next tap's activation.
  const base64 = canvas.toDataURL().split(',')[1];
  if (!base64) {
    caption.textContent = 'Image unavailable. You can still copy the challenge.';
    dialog.showModal();
    return;
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  const file = new File([bytes], `journey-${game.from}-${game.to}.png`, { type: 'image/png' });
  const url = URL.createObjectURL(file);
  save.href = url;
  save.download = file.name;
  save.hidden = false;
  dialog.onclose = () => {
    URL.revokeObjectURL(url);
    send.onclick = null;
  };
  const data = { text, files: [file] };
  send.hidden = !navigator.canShare?.(data);
  caption.textContent = send.hidden
    ? 'Send the PNG with the challenge link. Your route stays secret.'
    : 'Share your constellation and a link to the same puzzle.';
  send.onclick = async () => {
    track('share_used');
    try {
      await navigator.share(data);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      caption.textContent = 'Save the PNG and copy the challenge to share them together.';
    }
  };
  dialog.showModal();
}
