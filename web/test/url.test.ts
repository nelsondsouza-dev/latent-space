import { beforeEach, describe, expect, test } from 'bun:test';
import { readView, writeView } from '../src/url';

// url.ts reads location and writes history; stand in for both with a plain object, since bun test has no DOM.
const page = { pathname: '/', search: '', hash: '' };
beforeEach(() => {
  Object.assign(page, { pathname: '/', search: '', hash: '' });
  Object.assign(globalThis, {
    location: page,
    history: {
      replaceState: (_state: unknown, _title: string, url: string) => {
        const q = url.indexOf('?');
        const h = url.indexOf('#');
        page.search = q < 0 ? '' : url.slice(q, h < 0 ? undefined : h);
        page.hash = h < 0 ? '' : url.slice(h);
      },
    },
  });
});

const EMPTY = { m: null, vs: null, layer: null, w: null, v: null };

describe('shareable view', () => {
  test('a view written to the URL reads back the same', () => {
    const view = { m: 'gpt2', vs: 'llama-3.2-1b', layer: null, w: 'river', v: [0.5, -0.25, 1.75] as [number, number, number] };
    writeView(view);
    expect(readView()).toEqual(view);
  });

  test('camera numbers are kept to two decimals', () => {
    writeView({ ...EMPTY, v: [0.123456, 1, 2.999] });
    expect(page.search).toBe('');
    expect(page.hash).toBe('#v=0.12,1.00,3.00');
    expect(readView().v).toEqual([0.12, 1, 3]);
  });

  test('an empty view leaves no query', () => {
    writeView({ ...EMPTY, m: 'gpt2', w: 'river', layer: '0' });
    expect(readView().layer).toBe('0');
    writeView(EMPTY);
    expect(page.search).toBe('');
  });

  test('params the view does not own, and the path and hash, are left alone', () => {
    Object.assign(page, { pathname: '/app', search: '?webgl&utm=1', hash: '#top' });
    writeView({ ...EMPTY, w: 'river' });
    expect(page.search).toBe('?webgl&utm=1');
    expect(page.hash).toBe('#top#w=river');
    expect(readView().w).toBe('river');
    expect(page.pathname).toBe('/app');
    writeView(EMPTY);
    expect(page.hash).toBe('#top');
    expect(page.search).toBe('?webgl&utm=1');
  });

  test('old query links move every view choice out of the request', () => {
    page.search = '?w=river&m=one&vs=two&v=0,1,2&layer=0&webgl';
    const view = { m: 'one', vs: 'two', w: 'river', v: [0, 1, 2], layer: '0' };
    expect(readView()).toEqual(view);
    writeView(readView());
    expect(page.search).toBe('?webgl');
    expect(readView()).toEqual(view);
    writeView(EMPTY);
    expect(page.hash).toBe('');
  });

  test('words with spaces and symbols survive the round trip', () => {
    writeView({ ...EMPTY, w: 'ice cream & more' });
    expect(readView().w).toBe('ice cream & more');
  });

  test('a camera that is not three finite numbers is ignored', () => {
    for (const v of ['1,2', '1,2,3,4', 'a,b,c', '1,2,NaN', '1,2,Infinity', '']) {
      page.search = `?v=${v}`;
      expect(readView().v).toBeNull();
    }
    page.search = '?v=1,2,3';
    expect(readView().v).toEqual([1, 2, 3]);
  });

  test('missing params read as null', () => {
    page.search = '?webgl';
    expect(readView()).toEqual(EMPTY);
  });
});
