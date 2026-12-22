import { readFileSync } from 'node:fs';
import { marked } from 'marked';
import type { Plugin } from 'vite';
import notes from '../research-notes/notes.json';
import studies from '../research-notes/studies.json';

const SITE = 'https://adaptiveweights.com';
const dir = new URL('../research-notes/', import.meta.url);
const template = new URL('../src/research-note.html', import.meta.url);
const escapeHtml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const displayDate = (date: string) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date));
export const notePath = (slug: string) => `/research-notes/${slug}`;
export const notePages = ['research-notes/index.html', ...notes.map(({ slug }) => `research-notes/${slug}.html`)];
export const noteUrls = [`${SITE}/research-notes/`, ...notes.map(({ slug }) => `${SITE}${notePath(slug)}`)];

function studyCards() {
  return studies
    .map(
      (study) => `<article class="study">
    <div class="study-heading">
      <span class="study-status">${escapeHtml(study.status)}</span>
      <h3>${escapeHtml(study.title)}</h3>
      <p>${escapeHtml(study.question)}</p>
    </div>
    <dl class="study-progress">
      ${study.progress.map(({ label, description }) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(description)}</dd></div>`).join('\n')}
    </dl>
  </article>`,
    )
    .join('\n');
}

function archive() {
  return [...notes]
    .sort((a, b) => b.date.localeCompare(a.date) || Number(b.number) - Number(a.number))
    .map(
      (note) => `<article class="archive-entry">
        <div class="archive-image"><img src="${escapeHtml(note.image)}" width="1600" height="1000" alt="" /></div>
        <div class="archive-copy">
          <p class="notes-label"><time datetime="${note.date}">${displayDate(note.date)}</time> · Exploratory study</p>
          <h3><a href="${notePath(note.slug)}">${escapeHtml(note.title)}</a></h3>
          <p>${escapeHtml(note.summary)}</p>
          <a class="archive-link" href="${notePath(note.slug)}">Read research note ${escapeHtml(note.number)} <span aria-hidden="true">→</span></a>
        </div>
      </article>`,
    )
    .join('\n');
}

function renderNote(slug: string) {
  const note = notes.find((entry) => entry.slug === slug);
  if (!note) throw new Error(`Unknown research note ${slug}`);
  const url = `${SITE}${notePath(slug)}`;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: note.title,
    name: note.title,
    url,
    image: SITE + note.image,
    datePublished: note.date,
    inLanguage: 'en',
    author: { '@type': 'Person', name: 'Nelson D’Souza' },
    isPartOf: { '@id': `${SITE}/#website` },
  };
  const fields = {
    NOTE_TITLE: escapeHtml(note.title),
    NOTE_DESCRIPTION: escapeHtml(note.description),
    NOTE_URL: url,
    NOTE_IMAGE_URL: SITE + note.image,
    NOTE_IMAGE: note.image,
    NOTE_IMAGE_ALT: escapeHtml(note.imageAlt),
    NOTE_IMAGE_CAPTION: escapeHtml(note.imageCaption),
    NOTE_LABEL: `Research note ${escapeHtml(note.number)} · ${escapeHtml(note.topic)}`,
    NOTE_LEAD: escapeHtml(note.lead),
    NOTE_DATE: note.date,
    NOTE_DISPLAY_DATE: displayDate(note.date),
    NOTE_LD: JSON.stringify(ld).replaceAll('<', '\\u003c'),
    NOTE_BODY: marked.parse(readFileSync(new URL(`${slug}.md`, dir), 'utf8'), { async: false }),
  };
  return readFileSync(template, 'utf8').replace(/\{\{(NOTE_[A-Z_]+)\}\}/g, (_, field: keyof typeof fields) => fields[field]);
}

export function researchNotes(): Plugin {
  return {
    name: 'research-notes',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (html.includes('<!--RESEARCH_NOTE-->')) {
          return renderNote(
            ctx.filename
              .split('/')
              .pop()
              ?.replace(/\.html$/, '') ?? '',
          );
        }
        return html.replace('<!--STUDY_CARDS-->', studyCards).replace('<!--NOTE_ARCHIVE-->', archive);
      },
    },
  };
}
