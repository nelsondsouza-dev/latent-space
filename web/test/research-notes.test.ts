import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import notes from '../research-notes/notes.json';
import { checkNoteHead, headingIds, type Note, noteHead, researchNotes } from '../scripts/research-notes';

const note = { slug: 'a-note', title: 'A title', description: 'd'.repeat(100) } as Note;

test('a note without its own search title and description uses the article ones', () => {
  expect(noteHead(note)).toEqual({ title: 'A title', description: note.description });
  expect(noteHead({ ...note, seoTitle: 'Short', seoDescription: 'Plain' })).toEqual({ title: 'Short', description: 'Plain' });
});

test('a title or description a search result would cut fails', () => {
  expect(() => checkNoteHead(note)).not.toThrow();
  expect(() => checkNoteHead({ ...note, seoTitle: 't'.repeat(61) })).toThrow('at most 60');
  expect(() => checkNoteHead({ ...note, seoDescription: 'd'.repeat(161) })).toThrow('70 to 160');
  expect(() => checkNoteHead({ ...note, seoDescription: 'd'.repeat(69) })).toThrow('70 to 160');
});

test('headings get stable, distinct ids and keep the ones written by hand', () => {
  const html = headingIds('<h2>What the numbers show: <em>decoders</em></h2><h2>Glossary</h2><h2 id="glossary">Glossary</h2>');
  expect(html).toBe(
    '<h2 id="what-the-numbers-show-decoders">What the numbers show: <em>decoders</em></h2><h2 id="glossary-2">Glossary</h2><h2 id="glossary">Glossary</h2>',
  );
});

test('a note page names its author, its place in the site and its neighbours', () => {
  const hook = researchNotes().transformIndexHtml as { handler: (html: string, ctx: { filename: string }) => string };
  const slug = notes[1].slug;
  const html = hook.handler('<!--RESEARCH_NOTE-->', { filename: `/research-notes/${slug}.html` });
  const [article, crumbs] = JSON.parse(html.match(/ld\+json">([\s\S]*?)<\/script>/)?.[1] ?? '')['@graph'];
  expect(article.author['@id']).toBe('https://adaptiveweights.com/#author');
  expect(article.dateModified).toBeString();
  expect(article.mainEntityOfPage).toBe(article.url);
  for (const { name } of crumbs.itemListElement) expect(html).toContain(`>${name}<`);
  expect(html).toContain(`href="/research-notes/${notes[0].slug}"`);
  expect(html).toContain(`href="/research-notes/${notes[2].slug}"`);
  expect(html).toContain('<p id="author">');
  expect(html.match(/<h2>/g)).toBeNull();
});

test('the home page links every full note without a script', () => {
  const hook = researchNotes().transformIndexHtml as { handler: (html: string, ctx: { filename: string }) => string };
  const home = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const html = hook.handler(home, { filename: '/index.html' });
  for (const { slug } of notes) expect(html).toContain(`<a href="/research-notes/${slug}">`);
});
