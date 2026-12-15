import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { track } from '../src/track';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const ID = 'G-R48SCN885F';
const EUROPE = 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH'.split(' ');

// Runs the same-origin init file against a page whose address carries visitor words.
const scripts: Record<string, unknown>[] = [];
function run(hostname: string, referrer = 'https://adaptiveweights.com/compare.html?w=zebra#note') {
  scripts.length = 0;
  const sandbox: Record<string, unknown> = {
    URL,
    location: { hostname, href: 'https://adaptiveweights.com/compare.html?w=secret&track=words#note=private' },
    document: {
      referrer,
      title: 'Compare · Latent Space · adaptiveweights.com',
      createElement: () => ({}),
      head: { appendChild: (el: Record<string, unknown>) => scripts.push(el) },
    },
  };
  sandbox.window = sandbox;
  runInNewContext(read('../public/ga.js'), sandbox);
  return sandbox;
}
const init = (referrer?: string, hostname = 'adaptiveweights.com') =>
  ((run(hostname, referrer).dataLayer as ArrayLike<unknown>[]) ?? []).map((entry) => [...entry]);

describe('init file on other hosts', () => {
  test.each(['localhost', '127.0.0.1', 'adaptiveweights-preview.dsouzanelson9797.workers.dev', 'adaptiveweights.com.example.net'])(
    '%s defines nothing and queues nothing',
    (host) => {
      const sandbox = run(host);
      expect(sandbox.dataLayer).toBeUndefined();
      expect(sandbox.gtag).toBeUndefined();
      expect(scripts).toHaveLength(0);
    },
  );
  test('both production hostnames report and add the async Google tag once, after config is queued', () => {
    for (const host of ['adaptiveweights.com', 'www.adaptiveweights.com']) {
      expect(init(undefined, host).some((e) => e[0] === 'config')).toBe(true);
      expect(scripts).toEqual([{ async: true, src: `https://www.googletagmanager.com/gtag/js?id=${ID}` }]);
    }
  });
});

describe('init file', () => {
  const layer = init();
  test('consent defaults come first: ads denied everywhere, analytics denied only in Europe', () => {
    expect(layer[0]).toEqual([
      'consent',
      'default',
      { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' },
    ]);
    expect(layer[1]).toEqual(['consent', 'default', { analytics_storage: 'denied', region: EUROPE }]);
    expect(EUROPE).toHaveLength(32);
    expect(layer.findIndex((e) => e[0] === 'config')).toBeGreaterThan(1);
  });
  test('an external referrer is cut to origin and path, and an empty one stays empty', () => {
    const referrer = (r: string) => (init(r).find((e) => e[0] === 'set') as unknown[])[1].page_referrer;
    expect(referrer('https://example.com/search?q=private#x')).toBe('https://example.com/search');
    expect(referrer('')).toBe('');
  });
  test('the page address sent with every event is origin and path only, with Google signals off', () => {
    const set = layer.find((e) => e[0] === 'set');
    expect(set).toEqual([
      'set',
      {
        page_location: 'https://adaptiveweights.com/compare.html',
        page_referrer: 'https://adaptiveweights.com/compare.html',
        page_title: 'Compare · Latent Space · adaptiveweights.com',
      },
    ]);
    expect(layer.findIndex((e) => e[0] === 'js')).toBeGreaterThan(layer.indexOf(set as unknown[]));
    expect(layer.find((e) => e[0] === 'config')).toEqual(['config', ID, { allow_google_signals: false, allow_ad_personalization_signals: false }]);
  });
});

describe('track helper', () => {
  test('does nothing when the tag is blocked or throws', () => {
    Object.assign(globalThis, { window: {} });
    expect(() => track('journey_started')).not.toThrow();
    Object.assign(globalThis, {
      window: {
        gtag: () => {
          throw new Error('blocked');
        },
      },
    });
    expect(() => track('journey_started')).not.toThrow();
  });
  test('sends the event name and its fixed parameters to gtag', () => {
    const calls: unknown[][] = [];
    Object.assign(globalThis, { window: { gtag: (...args: unknown[]) => calls.push(args) } });
    track('model_changed', { model: 'gpt2' });
    expect(calls).toEqual([['event', 'model_changed', { model: 'gpt2' }]]);
  });
});

describe('content security policy', () => {
  const policy = read('../public/_headers').match(/Content-Security-Policy: (.*)/)?.[1] ?? '';
  const directive = (name: string) => policy.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';
  test('allows Google Analytics scripts, beacons and nothing else new', () => {
    expect(directive('script-src')).toContain(' https://www.googletagmanager.com');
    expect(directive('img-src')).toBe("img-src 'self' https://www.googletagmanager.com https://*.google-analytics.com");
    expect(directive('connect-src')).toBe("connect-src 'self' https://www.googletagmanager.com https://*.google-analytics.com https://*.google.com");
    expect(directive('script-src')).not.toContain('unsafe');
  });
});
