import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';

// The served address of a page has no .html. A link to the file name is answered with a redirect first.
const root = new URL('../', import.meta.url);
const sources = [
  ...readdirSync(root).filter((f) => f.endsWith('.html')),
  ...readdirSync(new URL('src/', root), { recursive: true }).map((f) => `src/${f}`),
  'public/moved.js',
  'scripts/field-studies.ts',
].filter((f) => /\.(html|ts|js)$/.test(f));

test('internal links name pages by their canonical address', () => {
  const found = sources.flatMap((f) =>
    [...readFileSync(new URL(f, root), 'utf8').matchAll(/\b(explore|compare|journey|learnings|leaderboard)\.html\b/g)].map((m) => `${f}: ${m[0]}`),
  );
  expect(found).toEqual([]);
});

test('each tool page names itself in one heading and explains itself in the page', () => {
  for (const page of ['journey', 'compare', 'learnings']) {
    const html = readFileSync(new URL(`${page}.html`, root), 'utf8').replace(/<template\b[\s\S]*?<\/template>/g, '');
    const headings = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1].replace(/<[^>]*>/g, '').trim());
    expect([page, headings.length, Boolean(headings[0])]).toEqual([page, 1, true]);
    expect([page, html.includes('class="about-tool"')]).toEqual([page, true]);
  }
});

test('the unknown-address page stays out of search results', () => {
  expect(readFileSync(new URL('404.html', root), 'utf8')).toContain('<meta name="robots" content="noindex" />');
});

const read = (f: string) => readFileSync(new URL(f, root), 'utf8');
const jsonLd = (html: string) =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => {
    const data = JSON.parse(m[1]);
    return data['@graph'] ?? [data];
  });

test('titles and descriptions fit a search result', () => {
  for (const page of ['index', 'explore', 'compare', 'journey', 'learnings']) {
    const html = read(`${page}.html`).replaceAll('<!--MODEL_COUNT-->', '28');
    const title = html.match(/<title>(.*?)<\/title>/)?.[1] ?? '';
    const description = html.match(/name="description" content="([^"]*)"/)?.[1] ?? '';
    expect([page, title.length > 0 && title.length <= 60]).toEqual([page, true]);
    expect([page, description.length >= 70 && description.length <= 160]).toEqual([page, true]);
  }
});

test('structured data describes the film, the data files and who made each tool', () => {
  const home = read('index.html');
  const film = jsonLd(home).find((n) => n['@type'] === 'VideoObject');
  expect(film.duration).toBe('PT4M7S');
  expect(home.replace(/<script\b[\s\S]*?<\/script>/g, '')).toContain(film.name);
  const explore = read('explore.html');
  const data = jsonLd(explore).find((n) => n['@type'] === 'Dataset');
  expect(data.isAccessibleForFree).toBe(true);
  expect(data.distribution.length).toBeGreaterThan(0);
  for (const { contentUrl } of data.distribution) expect(explore).toContain(`href="${new URL(contentUrl).pathname}"`);
  for (const page of ['compare', 'journey', 'learnings']) {
    expect([page, jsonLd(read(`${page}.html`))[0].author?.['@id']]).toEqual([page, 'https://adaptiveweights.com/#author']);
  }
});
