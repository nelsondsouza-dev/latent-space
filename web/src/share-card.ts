export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

export interface ShareCardList {
  model: string;
  words: string[];
}

export interface ShareCardInput {
  word: string;
  category: string;
  lists: ShareCardList[];
  marked: Set<string>;
  markKind: 'new' | 'shared';
  note: string;
  layer?: string | null;
  url: string;
}

export interface Canvas2D {
  fillStyle: string | CanvasGradient;
  strokeStyle: string | CanvasGradient;
  lineWidth: number;
  font: string;
  textAlign: CanvasTextAlign;
  globalAlpha: number;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): CanvasGradient;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  fill(): void;
  stroke(): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  measureText(text: string): { width: number };
}

export interface CardRowPlacement {
  rank: number;
  word: string;
  marked: boolean;
  x: number;
  y: number;
  maxTextWidth: number;
}

export interface CardLayout {
  headerY: number;
  wordY: number;
  subY: number;
  columns: { header?: string; x: number; y: number; rows: CardRowPlacement[] }[];
  footerY: number;
  maxWordWidth: number;
  maxUrlWidth: number;
}

const PAD_X = 64;
const COL_GAP = 48;
const COL_W = (CARD_WIDTH - PAD_X * 2 - COL_GAP) / 2;

/** Truncate text with an ellipsis so it never overflows `maxWidth`. */
export function fitText(ctx: Pick<Canvas2D, 'measureText'>, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? `${text.slice(0, lo)}…` : '…';
}

/** Deterministic safe filename for a PNG download. */
export function cardFilename(word: string, models: string[]): string {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'map';
  return `${slug(word)}-${slug(models[0] ?? 'model')}.png`;
}

/** Compute deterministic positions for single-model (2x5) or comparison (2x10) cards. */
export function computeCardLayout(input: ShareCardInput): CardLayout {
  const dual = input.lists.length > 1;
  const badgeReserve = 76;
  const rankReserve = 42;
  const columns: CardLayout['columns'] = [];

  if (!dual) {
    const words = input.lists[0]?.words.slice(0, 10) ?? [];
    const topY = 258;
    const stepY = 52;
    for (let c = 0; c < 2; c++) {
      const x = PAD_X + c * (COL_W + COL_GAP);
      const rows: CardRowPlacement[] = [];
      for (let r = 0; r < 5; r++) {
        const idx = c * 5 + r;
        if (idx >= words.length) break;
        const w = words[idx];
        const isMarked = input.marked.has(w);
        rows.push({
          rank: idx + 1,
          word: w,
          marked: isMarked,
          x,
          y: topY + r * stepY,
          maxTextWidth: COL_W - rankReserve - (isMarked ? badgeReserve : 12),
        });
      }
      columns.push({ x, y: topY, rows });
    }
  } else {
    const headY = 248;
    const topY = 282;
    const stepY = 26;
    input.lists.slice(0, 2).forEach((list, c) => {
      const x = PAD_X + c * (COL_W + COL_GAP);
      const rows: CardRowPlacement[] = list.words.slice(0, 10).map((w, r) => {
        const isMarked = input.marked.has(w);
        return {
          rank: r + 1,
          word: w,
          marked: isMarked,
          x,
          y: topY + r * stepY,
          maxTextWidth: COL_W - 36 - (isMarked ? badgeReserve : 12),
        };
      });
      columns.push({ header: list.model, x, y: headY, rows });
    });
  }

  return {
    headerY: 74,
    wordY: 158,
    subY: 196,
    columns,
    footerY: 576,
    maxWordWidth: CARD_WIDTH - PAD_X * 2 - 40,
    maxUrlWidth: 560,
  };
}

function hashSeed(input: ShareCardInput): number {
  const key = `${input.word}:${input.lists.map((l) => l.model).join('|')}`;
  let s = 2166136261;
  for (let i = 0; i < key.length; i++) s = Math.imul(s ^ key.charCodeAt(i), 16777619) >>> 0;
  return s || 1;
}

function roundedPill(ctx: Canvas2D, x: number, y: number, w: number, h: number, fill: string, stroke: string) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
}

/** Draw the 1200x630 share card onto a 2D canvas context. */
export function drawShareCard(ctx: Canvas2D, input: ShareCardInput, fontFamily = 'ui-sans-serif, system-ui, sans-serif'): CardLayout {
  const layout = computeCardLayout(input);
  const ice = '#93d9ff';
  const gold = '#ffd18d';
  const ink = '#f2f8ff';
  const muted = '#b4becd';
  const dual = input.lists.length > 1;

  const sky = ctx.createRadialGradient(900, 315, 0, 740, 260, 760);
  sky.addColorStop(0, dual ? '#2b2442' : '#193959');
  sky.addColorStop(0.6, '#0e1d36');
  sky.addColorStop(1, '#07080c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  let seed = hashSeed(input);
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  for (let i = 0; i < 420; i++) {
    ctx.globalAlpha = 0.08 + rand() ** 3 * 0.55;
    ctx.fillStyle = i % 5 ? ice : gold;
    ctx.beginPath();
    ctx.arc(rand() * CARD_WIDTH, rand() * CARD_HEIGHT, 0.7 + rand() ** 3 * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = '#a6dcff33';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 24, CARD_WIDTH - 48, CARD_HEIGHT - 48);

  // Header
  ctx.textAlign = 'left';
  ctx.font = `600 18px ${fontFamily}`;
  ctx.fillStyle = ice;
  ctx.fillText('LATENT SPACE · ADAPTIVEWEIGHTS.COM', PAD_X, layout.headerY);

  ctx.textAlign = 'right';
  ctx.fillStyle = gold;
  const badgeText = dual ? 'MODEL COMPARISON' : (input.layer ?? input.lists[0]?.model ?? '');
  ctx.fillText(fitText(ctx, badgeText, 440), CARD_WIDTH - PAD_X, layout.headerY);

  // Hero word + category/note
  ctx.textAlign = 'left';
  ctx.font = `700 68px ${fontFamily}`;
  ctx.fillStyle = ink;
  ctx.fillText(fitText(ctx, input.word, layout.maxWordWidth), PAD_X, layout.wordY);

  const subParts = [input.category, input.note].filter(Boolean);
  if (subParts.length) {
    ctx.font = `500 22px ${fontFamily}`;
    ctx.fillStyle = input.note ? gold : muted;
    ctx.fillText(fitText(ctx, subParts.join('  ·  '), CARD_WIDTH - PAD_X * 2), PAD_X, layout.subY);
  }

  // Neighbours
  const badgeLabel = input.markKind === 'shared' ? 'SHARED' : 'NEW';
  for (const col of layout.columns) {
    if (col.header) {
      ctx.font = `600 18px ${fontFamily}`;
      ctx.fillStyle = ice;
      ctx.fillText(fitText(ctx, col.header, COL_W), col.x, col.y);
    }
    for (const row of col.rows) {
      const rankSize = dual ? 14 : 18;
      const wordSize = dual ? 20 : 28;
      ctx.font = `600 ${rankSize}px ${fontFamily}`;
      ctx.fillStyle = muted;
      ctx.fillText(`#${row.rank}`, row.x, row.y);

      const textX = row.x + (dual ? 36 : 44);
      ctx.font = `${row.marked ? 600 : 500} ${wordSize}px ${fontFamily}`;
      ctx.fillStyle = row.marked ? ink : '#d6e1ee';
      const label = fitText(ctx, row.word, row.maxTextWidth);
      ctx.fillText(label, textX, row.y);

      if (row.marked) {
        const w = ctx.measureText(label).width;
        const bx = textX + w + 10;
        const bh = dual ? 18 : 22;
        const bw = dual ? 58 : 54;
        const by = row.y - (dual ? 14 : 18);
        roundedPill(ctx, bx, by, bw, bh, '#19344b', ice);
        ctx.font = `700 ${dual ? 10 : 11}px ${fontFamily}`;
        ctx.fillStyle = ice;
        ctx.textAlign = 'center';
        ctx.fillText(badgeLabel, bx + bw / 2, row.y - (dual ? 2 : 3));
        ctx.textAlign = 'left';
      }
    }
  }

  // Footer
  ctx.font = `500 20px ${fontFamily}`;
  ctx.fillStyle = muted;
  const modelSummary = dual ? `${input.lists[0].model} vs ${input.lists[1].model}` : (input.lists[0]?.model ?? '');
  ctx.fillText(fitText(ctx, modelSummary, 500), PAD_X, layout.footerY);

  ctx.textAlign = 'right';
  ctx.fillStyle = ice;
  ctx.fillText(fitText(ctx, input.url, layout.maxUrlWidth), CARD_WIDTH - PAD_X, layout.footerY);
  ctx.textAlign = 'left';

  return layout;
}

export interface ShareCardDeps {
  createCanvas?: () => {
    width: number;
    height: number;
    getContext: (id: '2d', opts?: { alpha?: boolean }) => Canvas2D | null;
    toBlob: (cb: (blob: Blob | null) => void, type?: string) => void;
    toDataURL: (type?: string) => string;
  };
  writeImage?: (blob: Blob) => Promise<void>;
  writeText?: (text: string) => Promise<void>;
  download?: (blob: Blob, filename: string) => void;
  fontFamily?: string;
}

function defaultDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Render the share card to a 1200x630 PNG and copy to clipboard, falling back to download + link copy. */
export async function exportShareCard(input: ShareCardInput, deps: ShareCardDeps = {}): Promise<'copied' | 'saved'> {
  const canvas = deps.createCanvas ? deps.createCanvas() : document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d', { alpha: false }) as Canvas2D | null;
  if (!ctx) throw new Error('2D canvas unavailable');
  const fontFamily = deps.fontFamily ?? getComputedStyle(document.documentElement).fontFamily;
  drawShareCard(ctx, input, fontFamily);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png');
  });
  if (!blob) throw new Error('PNG encoding failed');

  const writeImage =
    deps.writeImage ??
    (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write
      ? (b: Blob) => navigator.clipboard.write([new ClipboardItem({ 'image/png': b })])
      : null);

  if (writeImage) {
    try {
      await writeImage(blob);
      return 'copied';
    } catch {
      // Clipboard image permission denied or unsupported; fall through to download.
    }
  }

  const download = deps.download ?? defaultDownload;
  download(
    blob,
    cardFilename(
      input.word,
      input.lists.map((l) => l.model),
    ),
  );
  const fullUrl = input.url.startsWith('http') ? input.url : `https://${input.url}`;
  const writeText = deps.writeText ?? (navigator.clipboard?.writeText ? (t: string) => navigator.clipboard.writeText(t) : null);
  await writeText?.(fullUrl).catch(() => {});
  return 'saved';
}
