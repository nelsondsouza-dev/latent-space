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
export interface Note {
  slug: string;
  number: string;
  topic: string;
  date: string;
  updated?: string;
  title: string;
  seoTitle?: string;
  description: string;
  seoDescription?: string;
  lead: string;
  summary: string;
  image: string;
  imageAlt: string;
  imageCaption: string;
  citations?: { title: string; url: string }[];
}

/** The title and description a search result shows. */
export const noteHead = (note: Note) => ({ title: note.seoTitle ?? note.title, description: note.seoDescription ?? note.description });

/** Throws when a search result would cut the title or description short, or the description says too little. */
export function checkNoteHead(note: Note) {
  const { title, description } = noteHead(note);
  if (title.length > 60) throw new Error(`${note.slug}: title has ${title.length} characters, at most 60`);
  if (description.length < 70 || description.length > 160) throw new Error(`${note.slug}: description has ${description.length} characters, 70 to 160`);
}

/** Gives every second-level heading an id made from its text, so a link can open that section. An id written by hand stays. */
export function headingIds(body: string) {
  const used = new Set([...body.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  return body.replace(/<h2>([\s\S]*?)<\/h2>/g, (_, inner: string) => {
    // Tags and entities are matched whole, then left out, so only words outside them name the section.
    const pieces = inner.toLowerCase().match(/<[^>]*>|&#?\w+;|[a-z0-9]+/g) ?? [];
    const base = pieces.filter((piece) => /^[a-z0-9]/.test(piece)).join('-') || 'section';
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return `<h2 id="${id}">${inner}</h2>`;
  });
}

const allNotes: Note[] = notes;
const noteLinks = () => allNotes.map((n) => `<a href="${notePath(n.slug)}">${escapeHtml(n.title)}</a>`).join('');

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
  const at = allNotes.findIndex((entry) => entry.slug === slug);
  const note = allNotes[at];
  if (!note) throw new Error(`Unknown research note ${slug}`);
  const head = noteHead(note);
  checkNoteHead(note);
  const url = `${SITE}${notePath(slug)}`;
  const citations = note.citations ?? [];
  const crumbs = [
    ['Home', `${SITE}/`],
    ['Research notes', `${SITE}/research-notes/`],
    [`Note ${note.number}`, url],
  ];
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        headline: note.title,
        name: note.title,
        description: head.description,
        url,
        mainEntityOfPage: url,
        image: SITE + note.image,
        datePublished: note.date,
        dateModified: note.updated ?? note.date,
        inLanguage: 'en',
        author: {
          '@type': 'Person',
          '@id': `${SITE}/#author`,
          name: 'Nelson Dsouza',
          url: 'https://www.nelsondsouza.dev',
          sameAs: ['https://www.nelsondsouza.dev', 'https://orcid.org/0009-0008-5328-2722', 'https://github.com/nelsondsouza-dev'],
        },
        isPartOf: { '@id': `${SITE}/#website` },
        ...(citations.length ? { citation: citations.map((c) => ({ '@type': 'CreativeWork', name: c.title, url: c.url })) } : {}),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: crumbs.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
      },
    ],
  };
  const references = citations.length
    ? `<h2 id="cited-work">Cited work</h2><ul>${citations.map((c) => `<li><a href="${escapeHtml(c.url)}">${escapeHtml(c.title)}</a></li>`).join('')}</ul>`
    : '';
  const step = (other: Note | undefined, label: string) =>
    other ? `<a href="${notePath(other.slug)}"><small>${label}</small> ${escapeHtml(other.title)}</a>` : '';
  const more = [
    step(allNotes[at - 1], 'Previous note'),
    step(allNotes[at + 1], 'Next note'),
    // The home page tells each note in brief, with its figure to play with, in the order of notes.json.
    `<a href="/#note-${at + 1}"><small>Try it</small> The short version of this note, with a figure to play with</a>`,
  ].join('');
  const fields = {
    NOTE_TITLE: escapeHtml(note.title),
    NOTE_SEO_TITLE: escapeHtml(head.title),
    NOTE_SEO_DESCRIPTION: escapeHtml(head.description),
    NOTE_NUMBER: escapeHtml(note.number),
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
    NOTE_BODY: headingIds(marked.parse(readFileSync(new URL(`${slug}.md`, dir), 'utf8'), { async: false })),
    NOTE_REFERENCES: references,
    NOTE_MORE: more,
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
        return html.replace('<!--NOTE_LINKS-->', noteLinks).replace('<!--STUDY_CARDS-->', studyCards).replace('<!--NOTE_ARCHIVE-->', archive);
      },
    },
  };
}
