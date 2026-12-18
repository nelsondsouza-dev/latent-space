import { describe, expect, test } from 'bun:test';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  type Canvas2D,
  cardFilename,
  computeCardLayout,
  drawShareCard,
  exportShareCard,
  fitText,
  type ShareCardInput,
} from '../src/share-card';

function mockCanvasContext() {
  const texts: { text: string; x: number; y: number }[] = [];
  const rects: { op: 'fill' | 'stroke'; x: number; y: number; w: number; h: number }[] = [];
  const ctx: Canvas2D = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '16px sans-serif',
    textAlign: 'left',
    globalAlpha: 1,
    createRadialGradient: () => ({ addColorStop: () => {} }) as unknown as CanvasGradient,
    fillRect: (x, y, w, h) => rects.push({ op: 'fill', x, y, w, h }),
    strokeRect: (x, y, w, h) => rects.push({ op: 'stroke', x, y, w, h }),
    beginPath: () => {},
    arc: () => {},
    fill: () => {},
    stroke: () => {},
    fillText: (text, x, y) => texts.push({ text, x, y }),
    // Approximate width from font size so fitText truncation behaves realistically in tests.
    measureText: (text) => {
      const m = ctx.font.match(/(\d+(?:\.\d+)?)px/);
      const px = m ? Number(m[1]) : 16;
      return { width: text.length * px * 0.56 };
    },
  };
  return { ctx, texts, rects };
}

const sampleSingle: ShareCardInput = {
  word: 'sicily',
  category: 'noun.location',
  lists: [
    {
      model: 'DeepSeek-R1-Distill-Llama-70B',
      words: ['sickly', 'sicilian', 'filly', 'merrily', 'handily', 'italy', 'tuscany', 'palermo', 'normandy', 'sardinia'],
    },
  ],
  marked: new Set(['sickly', 'filly', 'merrily', 'handily']),
  markKind: 'new',
  note: '4 new since Qwen2.5-72B',
  url: 'adaptiveweights.com/#m=deepseek-r1-distill-llama-70b&w=sicily',
};

describe('share card layout and truncation', () => {
  test('fitText preserves fitting strings and truncates long strings with ellipsis', () => {
    const { ctx } = mockCanvasContext();
    ctx.font = '600 20px sans-serif';
    expect(fitText(ctx, 'sicily', 300)).toBe('sicily');
    const long = 'telecommunications-and-international-relations-department';
    const fitted = fitText(ctx, long, 180);
    expect(fitted.endsWith('…')).toBe(true);
    expect(ctx.measureText(fitted).width).toBeLessThanOrEqual(180);
    expect(fitText(ctx, long, 0)).toBe('');
  });

  test('cardFilename produces clean lowercase PNG names', () => {
    expect(cardFilename('Sicily', ['DeepSeek-R1-Distill-Llama-70B'])).toBe('sicily-deepseek-r1-distill-llama-70b.png');
    expect(cardFilename('!!!', [])).toBe('map-model.png');
  });

  test('single-model layout splits 10 neighbours into 2x5 non-overlapping columns inside 1200x630', () => {
    const layout = computeCardLayout(sampleSingle);
    expect(layout.columns).toHaveLength(2);
    expect(layout.columns[0].rows).toHaveLength(5);
    expect(layout.columns[1].rows).toHaveLength(5);
    expect(layout.columns[0].rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(layout.columns[1].rows.map((r) => r.rank)).toEqual([6, 7, 8, 9, 10]);
    for (const col of layout.columns) {
      expect(col.x).toBeGreaterThanOrEqual(32);
      expect(col.x).toBeLessThan(CARD_WIDTH - 64);
      for (let i = 0; i < col.rows.length; i++) {
        const row = col.rows[i];
        expect(row.y).toBeGreaterThan(layout.subY);
        expect(row.y).toBeLessThan(layout.footerY - 24);
        expect(row.maxTextWidth).toBeGreaterThan(150);
        if (i > 0) expect(row.y).toBeGreaterThan(col.rows[i - 1].y);
      }
    }
  });

  test('dual-model comparison layout fits all 20 rows cleanly above footer', () => {
    const dual: ShareCardInput = {
      word: 'sicily',
      category: 'noun.location',
      lists: [
        { model: 'Qwen2.5-72B', words: Array.from({ length: 10 }, (_, i) => `qword${i}`) },
        { model: 'DeepSeek-R1-Distill-Llama-70B', words: Array.from({ length: 10 }, (_, i) => `dword${i}`) },
      ],
      marked: new Set(['qword0', 'dword0']),
      markKind: 'shared',
      note: '1 of its 10 nearest in common',
      url: 'adaptiveweights.com/#vs=deepseek-r1-distill-llama-70b&w=sicily',
    };
    const layout = computeCardLayout(dual);
    expect(layout.columns).toHaveLength(2);
    expect(layout.columns[0].header).toBe('Qwen2.5-72B');
    expect(layout.columns[1].header).toBe('DeepSeek-R1-Distill-Llama-70B');
    expect(layout.columns[0].rows).toHaveLength(10);
    expect(layout.columns[1].rows).toHaveLength(10);
    const lastRow = layout.columns[1].rows[9];
    expect(lastRow.y).toBeLessThan(layout.footerY - 24);
  });
});

describe('share card rendering and PNG export', () => {
  test('drawShareCard renders word, ranks, NEW/SHARED badges, and URL within 1200x630', () => {
    const { ctx, texts, rects } = mockCanvasContext();
    const layout = drawShareCard(ctx, sampleSingle);
    expect(rects[0]).toEqual({ op: 'fill', x: 0, y: 0, w: CARD_WIDTH, h: CARD_HEIGHT });
    expect(texts.some((t) => t.text === 'sicily')).toBe(true);
    expect(texts.some((t) => t.text === '#1')).toBe(true);
    expect(texts.some((t) => t.text === '#10')).toBe(true);
    expect(texts.filter((t) => t.text === 'NEW')).toHaveLength(4);
    expect(texts.some((t) => t.text === fitText(ctx, sampleSingle.url, layout.maxUrlWidth))).toBe(true);
    for (const t of texts) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.x).toBeLessThanOrEqual(CARD_WIDTH);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeLessThanOrEqual(CARD_HEIGHT);
    }

    const shared = mockCanvasContext();
    drawShareCard(shared.ctx, { ...sampleSingle, markKind: 'shared', lists: [...sampleSingle.lists, { model: 'Qwen2.5-72B', words: ['sicilian'] }] });
    expect(shared.texts.some((t) => t.text === 'SHARED')).toBe(true);
  });

  test('exportShareCard writes PNG to clipboard when available', async () => {
    const { ctx } = mockCanvasContext();
    const fakeBlob = new Blob(['png-bytes'], { type: 'image/png' });
    let wroteBlob: Blob | null = null;
    let downloaded = false;
    const outcome = await exportShareCard(sampleSingle, {
      fontFamily: 'sans-serif',
      createCanvas: () => ({
        width: 0,
        height: 0,
        getContext: () => ctx,
        toBlob: (cb) => cb(fakeBlob),
        toDataURL: () => 'data:image/png;base64,AA==',
      }),
      writeImage: async (blob) => {
        wroteBlob = blob;
      },
      download: () => {
        downloaded = true;
      },
    });
    expect(outcome).toBe('copied');
    expect(wroteBlob).toBe(fakeBlob);
    expect(downloaded).toBe(false);
  });

  test('exportShareCard falls back to PNG download + link copy when image clipboard fails', async () => {
    const { ctx } = mockCanvasContext();
    const fakeBlob = new Blob(['png-bytes'], { type: 'image/png' });
    let savedFile = '';
    let copiedUrl = '';
    const outcome = await exportShareCard(sampleSingle, {
      fontFamily: 'sans-serif',
      createCanvas: () => ({
        width: 0,
        height: 0,
        getContext: () => ctx,
        toBlob: (cb) => cb(fakeBlob),
        toDataURL: () => 'data:image/png;base64,AA==',
      }),
      writeImage: async () => {
        throw new Error('Clipboard write blocked');
      },
      writeText: async (text) => {
        copiedUrl = text;
      },
      download: (_blob, filename) => {
        savedFile = filename;
      },
    });
    expect(outcome).toBe('saved');
    expect(savedFile).toBe('sicily-deepseek-r1-distill-llama-70b.png');
    expect(copiedUrl).toBe('https://adaptiveweights.com/#m=deepseek-r1-distill-llama-70b&w=sicily');
  });
});
