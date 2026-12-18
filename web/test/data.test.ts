import { afterEach, describe, expect, test } from 'bun:test';
import { loadNeighbourRows, loadNeighbours, loadPositions, type Model, releaseDepth } from '../src/data';
import { NN } from '../src/validate';

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

function makeModel(id: string, layers = [0, 4, 8], layer = 4): Model {
  return {
    id,
    name: id,
    lab: 'lab',
    family: 'f',
    kind: 'base',
    params: 1e9,
    layer,
    pos: [0, 0],
    file: `${id}.bin`,
    nn: `${id}.nn.bin`,
    depth: {
      layers,
      file: `${id}.depth.bin`,
      nn: `${id}.depth.nn.bin`,
    },
  };
}

function packPositions(layers: number[][]): ArrayBuffer {
  const flat = layers.flat();
  return Int16Array.from(flat).buffer;
}

function packNeighbours(layers: number[][]): ArrayBuffer {
  const flat = layers.flat();
  return Uint16Array.from(flat).buffer;
}

function rangeFromInit(init?: RequestInit): string | null {
  if (!init?.headers) return null;
  if (init.headers instanceof Headers) return init.headers.get('Range');
  if (Array.isArray(init.headers)) return init.headers.find(([k]) => k.toLowerCase() === 'range')?.[1] ?? null;
  const rec = init.headers as Record<string, string>;
  return rec.Range ?? rec.range ?? null;
}

describe('loadPositions', () => {
  test('206 Partial Content fetches only the requested layer and caches subsequent calls', async () => {
    const model = makeModel('pos-206', [0, 4, 8], 4);
    const words = 2;
    const layer0 = [100, -200, 300, 400, -500, 600];
    const layer2 = [1000, 2000, 3000, -1000, -2000, -3000];
    const full = packPositions([layer0, [0, 0, 0, 0, 0, 0], layer2]);
    const calls: { url: string; range: string | null }[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const range = rangeFromInit(init);
      calls.push({ url, range });
      const match = /^bytes=(\d+)-(\d+)$/.exec(range ?? '');
      if (!match) return new Response(null, { status: 400 });
      const start = Number(match[1]);
      const end = Number(match[2]);
      return new Response(full.slice(start, end + 1), { status: 206 });
    }) as typeof fetch;

    const first = await loadPositions(model, words, 2);
    expect(calls).toEqual([{ url: '/data/pos-206.depth.bin', range: 'bytes=24-35' }]);
    expect(first.length).toBe(words * 3);
    for (let i = 0; i < layer2.length; i++) expect(first[i]).toBeCloseTo(layer2[i] / 32767, 6);

    const second = await loadPositions(model, words, 2);
    expect(calls).toHaveLength(1);
    expect(second).toBe(first);

    releaseDepth(model);
    await loadPositions(model, words, 0);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({ url: '/data/pos-206.depth.bin', range: 'bytes=0-11' });
  });

  test('published step reuses model.file without fetching depth.file', async () => {
    const model = makeModel('pos-pub', [0, 4, 8], 4);
    const words = 2;
    const published = packPositions([[123, -456, 789, 10, 20, 30]]);
    const urls: string[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.endsWith('pos-pub.bin')) return new Response(published, { status: 200 });
      return new Response(null, { status: 404 });
    }) as typeof fetch;

    const viaStep = await loadPositions(model, words, 1);
    expect(urls).toEqual(['/data/pos-pub.bin']);
    expect(viaStep[0]).toBeCloseTo(123 / 32767, 6);

    const viaDefault = await loadPositions(model, words, -1);
    expect(urls).toEqual(['/data/pos-pub.bin']);
    expect(viaDefault).toBe(viaStep);
  });

  test('200 OK fallback slices the requested layer and caches full buffer across steps', async () => {
    const model = makeModel('pos-200', [0, 4, 8], 4);
    const words = 2;
    const layer0 = [11, 22, 33, 44, 55, 66];
    const layer2 = [-111, -222, -333, 444, 555, 666];
    const full = packPositions([layer0, [0, 0, 0, 0, 0, 0], layer2]);
    let fetches = 0;

    globalThis.fetch = (async () => {
      fetches++;
      return new Response(full, { status: 200 });
    }) as typeof fetch;

    const s0 = await loadPositions(model, words, 0);
    expect(fetches).toBe(1);
    for (let i = 0; i < layer0.length; i++) expect(s0[i]).toBeCloseTo(layer0[i] / 32767, 6);

    const s2 = await loadPositions(model, words, 2);
    expect(fetches).toBe(1);
    for (let i = 0; i < layer2.length; i++) expect(s2[i]).toBeCloseTo(layer2[i] / 32767, 6);

    releaseDepth(model);
    await loadPositions(model, words, 0);
    expect(fetches).toBe(2);
  });
});

describe('loadNeighbours', () => {
  const row = (start: number, words: number) => Array.from({ length: NN }, (_, i) => (start + i) % words);

  test('206 Partial Content fetches exact 20-byte ranges for published and depth layers', async () => {
    const model = makeModel('nn-206', [0, 4, 8], 4);
    const words = 12;
    const pubRows = Array.from({ length: words }, (_, w) => row(w + 1, words));
    const depthRows = [
      // layer 0
      ...Array.from({ length: words }, (_, w) => row(w + 3, words)),
      // layer 1 (published)
      ...pubRows,
      // layer 2
      ...Array.from({ length: words }, (_, w) => row(w + 5, words)),
    ];
    const files: Record<string, ArrayBuffer> = {
      '/data/nn-206.nn.bin': packNeighbours(pubRows),
      '/data/nn-206.depth.nn.bin': packNeighbours(depthRows),
    };
    const calls: { url: string; range: string | null }[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const range = rangeFromInit(init);
      calls.push({ url, range });
      const buf = files[url];
      if (!buf) return new Response(null, { status: 404 });
      const match = /^bytes=(\d+)-(\d+)$/.exec(range ?? '');
      if (!match) return new Response(null, { status: 400 });
      return new Response(buf.slice(Number(match[1]), Number(match[2]) + 1), { status: 206 });
    }) as typeof fetch;

    const pub = await loadNeighbours(model, words, 1);
    expect(pub).toEqual({ ids: row(2, words) });
    expect(calls).toEqual([{ url: '/data/nn-206.nn.bin', range: 'bytes=20-39' }]);

    // Depth step 2 word 1: fetches depth.nn row (step=2, word=1 => (2*12+1)*20 = 500..519)
    // and reuses cached baseline row from nnWordCache without re-fetching nn-206.nn.bin.
    const depth2 = await loadNeighbours(model, words, 1, 2);
    expect(depth2).toEqual({ ids: row(6, words), baseline: row(2, words) });
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({ url: '/data/nn-206.depth.nn.bin', range: 'bytes=500-519' });

    // Depth step 0 word 0: fetches both depth.nn (0..19) and model.nn (0..19) in parallel.
    const depth0 = await loadNeighbours(model, words, 0, 0);
    expect(depth0).toEqual({ ids: row(3, words), baseline: row(1, words) });
    expect(calls).toHaveLength(4);
    expect(calls.slice(2)).toEqual([
      { url: '/data/nn-206.depth.nn.bin', range: 'bytes=0-19' },
      { url: '/data/nn-206.nn.bin', range: 'bytes=0-19' },
    ]);

    // Depth published step (step=1, layer=4) for word 2: fetches only model.nn (40..59), not depth.nn.
    const depthPub = await loadNeighbours(model, words, 2, 1);
    expect(depthPub).toEqual({ ids: row(3, words), baseline: row(3, words) });
    expect(calls).toHaveLength(5);
    expect(calls[4]).toEqual({ url: '/data/nn-206.nn.bin', range: 'bytes=40-59' });
  });

  test('rejects out-of-range neighbour word index and malformed byte length', async () => {
    const model = makeModel('nn-bad', [0, 4], 4);
    const words = 10;

    globalThis.fetch = (async () => {
      const bad = row(0, words);
      bad[4] = words;
      return new Response(Uint16Array.from(bad).buffer, { status: 206 });
    }) as typeof fetch;

    await expect(loadNeighbours(model, words, 0)).rejects.toThrow(/entry 4 is word 10/);

    globalThis.fetch = (async () => new Response(new ArrayBuffer(12), { status: 206 })) as typeof fetch;
    await expect(loadNeighbours(model, words, 1)).rejects.toThrow(/12 bytes, expected 20/);
  });

  test('200 OK fallback works identically and caches full buffer', async () => {
    const model = makeModel('nn-200', [0, 4], 4);
    const words = 12;
    const pubFull = packNeighbours(Array.from({ length: words }, (_, w) => row(w, words)));
    const depthFull = packNeighbours([
      ...Array.from({ length: words }, (_, w) => row(w + 1, words)),
      ...Array.from({ length: words }, (_, w) => row(w, words)),
    ]);
    const fetchedUrls: string[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      fetchedUrls.push(url);
      if (url.endsWith('nn-200.nn.bin')) return new Response(pubFull, { status: 200 });
      if (url.endsWith('nn-200.depth.nn.bin')) return new Response(depthFull, { status: 200 });
      return new Response(null, { status: 404 });
    }) as typeof fetch;

    expect(await loadNeighbours(model, words, 2)).toEqual({ ids: row(2, words) });
    expect(await loadNeighbours(model, words, 5)).toEqual({ ids: row(5, words) });
    expect(fetchedUrls).toEqual(['/data/nn-200.nn.bin']);

    expect(await loadNeighbours(model, words, 3, 0)).toEqual({ ids: row(4, words), baseline: row(3, words) });
    expect(await loadNeighbours(model, words, 4, 0)).toEqual({ ids: row(5, words), baseline: row(4, words) });
    expect(fetchedUrls).toEqual(['/data/nn-200.nn.bin', '/data/nn-200.depth.nn.bin']);
  });

  test('reuses full nn buffer when loadNeighbourRows already loaded it', async () => {
    const model = makeModel('nn-full', [0, 4], 4);
    const words = 11;
    const pubFull = packNeighbours(Array.from({ length: words }, (_, w) => row(w, words)));
    let fetches = 0;

    globalThis.fetch = (async () => {
      fetches++;
      return new Response(pubFull, { status: 200 });
    }) as typeof fetch;

    await loadNeighbourRows(model, words);
    expect(fetches).toBe(1);
    expect(await loadNeighbours(model, words, 3)).toEqual({ ids: row(3, words) });
    expect(fetches).toBe(1);
  });

  test('404 failure is not permanently cached and retry succeeds', async () => {
    const model = makeModel('nn-retry', [0, 4], 4);
    const words = 12;
    const validRow = Uint16Array.from(row(2, words)).buffer;
    let attempt = 0;

    globalThis.fetch = (async () => {
      attempt++;
      if (attempt === 1) return new Response(null, { status: 404 });
      return new Response(validRow, { status: 206 });
    }) as typeof fetch;

    await expect(loadNeighbours(model, words, 0)).rejects.toThrow(/404/);
    await expect(loadNeighbours(model, words, 0)).resolves.toEqual({ ids: row(2, words) });
    expect(attempt).toBe(2);
  });
});
