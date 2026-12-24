import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, relative, resolve } from 'node:path';

const WEB_DIR = resolve(import.meta.dirname, '..');
const notes = JSON.parse(readFileSync(join(WEB_DIR, 'research-notes/notes.json'), 'utf8'));

const SITE = 'https://adaptiveweights.com';
const SITE_ORIGIN = new URL(SITE).origin;
const GENERATED = /^(models|words|compare|questions)\//;
const DETAIL = /^(models|words|compare)\/[^/]+\/index\.html$/;
const CKA_GLOSS = 'a 0 to 100% score for how alike two maps are';
// The leaderboard is served beside the build, so it has no file here.
const LEADERBOARD = /^(\.\/|\/)?leaderboard(\.html)?([?#]|$)/;

const ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&rsquo;': "'",
  '&lsquo;': "'",
  '&rdquo;': '"',
  '&ldquo;': '"',
  '&hellip;': '...',
  '&middot;': '·',
  '&nbsp;': ' ',
  '&ge;': '>=',
};

function decodeEntities(text) {
  return text
    .replace(/&(?:amp|lt|gt|quot|#39|rsquo|lsquo|rdquo|ldquo|hellip|middot|nbsp|ge);/g, (m) => ENTITIES[m] ?? m)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');
}

function collectHtmlFiles(dir) {
  const out = [];
  const walk = (cur) => {
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      const full = join(cur, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.html')) out.push(full);
    }
  };
  walk(dir);
  return out.sort();
}

function isFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function resolveDistPath(distDir, urlPath, fromHtmlRel = '') {
  const cleanRaw = urlPath.split('#')[0].split('?')[0];
  if (!cleanRaw) return true;
  let clean;
  try {
    clean = decodeURIComponent(cleanRaw);
  } catch {
    return false;
  }
  let rel;
  if (clean.startsWith('/')) {
    rel = clean.slice(1);
  } else {
    const baseDir = posix.dirname(fromHtmlRel);
    rel = posix.normalize(baseDir === '.' ? clean : posix.join(baseDir, clean));
  }
  if (rel.startsWith('..')) return false;
  const target = resolve(distDir, rel);
  if (!target.startsWith(resolve(distDir))) return false;
  if (rel === '' || clean.endsWith('/')) return isFile(join(target, 'index.html'));
  return isFile(target) || isFile(`${target}.html`) || isFile(join(target, 'index.html'));
}

function extractScriptTags(source) {
  const lower = source.toLowerCase();
  const out = [];
  let pos = 0;
  while (pos < source.length) {
    const start = lower.indexOf('<script', pos);
    if (start < 0) break;
    const nextChar = lower[start + 7] ?? '';
    if (nextChar && !/[\s>]/.test(nextChar)) {
      pos = start + 7;
      continue;
    }
    const openEnd = source.indexOf('>', start + 7);
    if (openEnd < 0) break;
    const closeStart = lower.indexOf('</script', openEnd + 1);
    if (closeStart < 0) break;
    const closeEnd = source.indexOf('>', closeStart + 8);
    out.push({
      attrs: source.slice(start + 7, openEnd),
      body: source.slice(openEnd + 1, closeStart),
    });
    pos = closeEnd < 0 ? source.length : closeEnd + 1;
  }
  return out;
}

function stripHtmlBlock(source, tag) {
  const open = `<${tag}`;
  const close = `</${tag}`;
  const lower = source.toLowerCase();
  let out = '';
  let pos = 0;
  while (pos < source.length) {
    const start = lower.indexOf(open, pos);
    if (start < 0) {
      out += source.slice(pos);
      break;
    }
    const nextChar = lower[start + open.length] ?? '';
    if (nextChar && !/[\s>]/.test(nextChar)) {
      out += source.slice(pos, start + open.length);
      pos = start + open.length;
      continue;
    }
    out += source.slice(pos, start);
    const closeStart = lower.indexOf(close, start);
    if (closeStart < 0) break;
    const closeEnd = lower.indexOf('>', closeStart);
    pos = closeEnd < 0 ? source.length : closeEnd + 1;
    out += ' ';
  }
  return out;
}

function extractVisibleText(html) {
  const lower = html.toLowerCase();
  const bStart = lower.indexOf('<body');
  const bOpenEnd = bStart >= 0 ? html.indexOf('>', bStart) : -1;
  const bEnd = bOpenEnd >= 0 ? lower.indexOf('</body', bOpenEnd) : -1;
  let content = bOpenEnd >= 0 ? html.slice(bOpenEnd + 1, bEnd >= 0 ? bEnd : html.length) : html;
  for (const tag of ['template', 'script', 'style', 'svg']) {
    content = stripHtmlBlock(content, tag);
  }
  let stripped = '';
  let inTag = false;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === '<') {
      inTag = true;
      stripped += ' ';
    } else if (ch === '>') {
      inTag = false;
    } else if (!inTag) {
      stripped += ch;
    }
  }
  return decodeEntities(stripped).replace(/\s+/g, ' ').trim();
}

function countDataPoints(visibleText, extraEntities = []) {
  const found = new Set();
  for (const m of visibleText.match(/\b\d+(?:,\d{3})*(?:\.\d+)?%?\b/g) ?? []) {
    found.add(`num:${m}`);
  }
  const entities = [
    'Llama',
    'Qwen',
    'Gemma',
    'Mistral',
    'Mixtral',
    'DeepSeek',
    'Phi',
    'GPT-2',
    'SmolLM',
    'WordNet',
    'wordfreq',
    'AlignedUMAP',
    'CKA',
    'WebGL2',
    'Sicily',
    'Python',
    'Bank',
    ...extraEntities,
  ];
  const lower = visibleText.toLowerCase();
  for (const ent of entities) {
    if (ent && lower.includes(ent.toLowerCase())) found.add(`ent:${ent.toLowerCase()}`);
  }
  return found.size;
}

function collectJsonLdNodes(rawJson) {
  const parsed = JSON.parse(rawJson);
  assert.ok(parsed && typeof parsed === 'object', 'JSON-LD must be an object');
  assert.ok(parsed['@context'] === 'https://schema.org' || parsed['@context'] === 'http://schema.org', 'JSON-LD missing schema.org @context');
  return Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed];
}

function attrValue(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = tag.match(re);
  return m ? (m[1] ?? m[2] ?? '') : null;
}

function internalPath(href) {
  if (href.startsWith(SITE_ORIGIN)) return href.slice(SITE_ORIGIN.length).split(/[?#]/)[0] || '/';
  if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href)) return null;
  return href.split(/[?#]/)[0];
}

function anchorHrefs(html) {
  return [...html.matchAll(/<a\b([^>]*\bhref=[^>]*)>/gi)].map(([, tag]) => decodeEntities(attrValue(tag, 'href') ?? '')).filter(Boolean);
}

function textOf(fragment) {
  return extractVisibleText(fragment).replace(/ ([,.;:)])/g, '$1');
}

// The first paragraph of a detail page has to make sense when it is quoted alone.
function checkOpening(rel, html, visible) {
  const opening = html.match(/<div class="answer">\s*<p>([\s\S]*?)<\/p>/);
  assert.ok(opening, `${rel}: missing opening answer paragraph`);
  const text = textOf(opening[1]);
  const h1 = textOf(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '');
  const subjects = rel.startsWith('words/') ? [h1.match(/^"(.*)" across/)?.[1]] : h1.split(' vs ');
  for (const subject of subjects) assert.ok(subject && text.includes(subject), `${rel}: opening paragraph does not name "${subject}"`);
  assert.ok(text.includes('open-weight') && text.includes('English words'), `${rel}: opening paragraph does not say what was measured`);
  assert.ok(!/^\s*<strong>[^<]*:<\/strong>/.test(opening[1]), `${rel}: opening paragraph starts with a label`);
  if (visible.includes('CKA')) assert.ok(text.includes(CKA_GLOSS), `${rel}: CKA is not explained in the opening paragraph`);
  const rest = textOf(html.replace(opening[0], ''));
  for (const value of text.replace(CKA_GLOSS, '').match(/\d+\.\d%/g) ?? []) {
    assert.ok(rest.includes(value), `${rel}: opening paragraph gives ${value}, which the rest of the page does not show`);
  }
}

function canonicalMatchesFile(canonicalUrl, relHtml) {
  const u = new URL(canonicalUrl);
  assert.equal(u.origin, SITE_ORIGIN, `Canonical origin mismatch: ${canonicalUrl}`);
  const expectedPath =
    relHtml === 'index.html' ? '/' : relHtml.endsWith('/index.html') ? `/${relHtml.slice(0, -'index.html'.length)}` : `/${relHtml.replace(/\.html$/, '')}`;
  assert.equal(u.pathname, expectedPath, `Canonical ${canonicalUrl} does not match ${relHtml} (expected ${expectedPath})`);
}

/** The page shown for an address that does not exist. Search engines must not list it, and its links must lead somewhere. */
function checkNotFoundPage(distDir) {
  const html = readFileSync(join(distDir, '404.html'), 'utf8');
  assert.ok(/<meta\b[^>]*\bname="robots"[^>]*\bcontent="noindex"/i.test(html), '404.html: must be noindex');
  assert.ok(!/<link\b[^>]*\brel="canonical"/i.test(html), '404.html: must not have a canonical address');
  assert.equal((html.match(/<h1\b/gi) ?? []).length, 1, '404.html: expected single <h1>');
  const paths = anchorHrefs(html).map(internalPath).filter(Boolean);
  assert.ok(paths.includes('/'), '404.html: no link to the home page');
  for (const path of paths) {
    // It is shown at any address, so a relative link would point somewhere different each time.
    assert.ok(path.startsWith('/'), `404.html: link "${path}" is not absolute`);
    if (!LEADERBOARD.test(path)) assert.ok(resolveDistPath(distDir, path, '404.html'), `404.html: broken internal link "${path}"`);
  }
}

export function auditDist(distDir) {
  const required = [
    'index.html',
    '404.html',
    'explore.html',
    'journey.html',
    'compare.html',
    'learnings.html',
    'research-notes/index.html',
    ...notes.map(({ slug }) => `research-notes/${slug}.html`),
    'models/index.html',
    'words/index.html',
    'llms.txt',
    'sitemap.xml',
  ];
  for (const f of required) {
    assert.ok(isFile(join(distDir, f)), `Missing required output: ${f}`);
  }

  let extraEntities = [];
  const modelsPath = join(distDir, 'data', 'models.json');
  if (isFile(modelsPath)) {
    const { models } = JSON.parse(readFileSync(modelsPath, 'utf8'));
    extraEntities = models.flatMap((m) => [m.name, m.lab, m.family]);
  }

  checkNotFoundPage(distDir);
  const htmlFiles = collectHtmlFiles(distDir).filter((file) => relative(distDir, file) !== '404.html');
  assert.ok(htmlFiles.length >= 6, `Expected at least 6 HTML pages, found ${htmlFiles.length}`);

  const titles = new Map();
  const descriptions = new Map();
  const canonicals = new Map();
  const linkedFrom = new Map();

  for (const file of htmlFiles) {
    const rel = relative(distDir, file).replace(/\\/g, '/');
    const html = readFileSync(file, 'utf8');
    const noTemplate = html.replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, '');
    const leftover = html.match(/<!--\s*[A-Z_]+\s*-->/);
    assert.ok(!leftover, `${rel}: unreplaced template placeholder ${leftover?.[0]}`);

    const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
    assert.ok(titleMatch?.[1]?.trim(), `${rel}: missing <title>`);
    const title = decodeEntities(titleMatch[1].trim());
    assert.ok(!titles.has(title), `${rel}: duplicate <title> "${title}" (also in ${titles.get(title)})`);
    titles.set(title, rel);
    const titleMax = /^compare\/[^/]+\/index\.html$/.test(rel) ? 70 : 60;
    assert.ok(title.length <= titleMax, `${rel}: title is ${title.length} characters, over ${titleMax}: "${title}"`);

    const descTag = html.match(/<meta\b[^>]*\bname=["']description["'][^>]*>/i)?.[0];
    const desc = descTag ? attrValue(descTag, 'content')?.trim() : '';
    assert.ok(desc, `${rel}: missing <meta name="description">`);
    assert.ok(!descriptions.has(desc), `${rel}: duplicate meta description (also in ${descriptions.get(desc)})`);
    descriptions.set(desc, rel);
    const descLength = decodeEntities(desc).length;
    assert.ok(descLength >= 70 && descLength <= 160, `${rel}: description is ${descLength} characters, outside 70 to 160`);

    const canonTag = html.match(/<link\b[^>]*\brel=["']canonical["'][^>]*>/i)?.[0];
    const canonical = canonTag ? attrValue(canonTag, 'href')?.trim() : '';
    assert.ok(canonical, `${rel}: missing <link rel="canonical">`);
    canonicalMatchesFile(canonical, rel);
    assert.ok(!canonicals.has(canonical), `${rel}: duplicate canonical ${canonical}`);
    canonicals.set(canonical, rel);

    const h1Count = (noTemplate.match(/<h1\b/gi) ?? []).length;
    assert.equal(h1Count, 1, `${rel}: expected single <h1>, found ${h1Count}`);

    const scriptTags = extractScriptTags(html);

    if (GENERATED.test(rel)) {
      const nonLdScripts = scriptTags.filter(({ attrs, body }) => {
        if (/type=["']application\/ld\+json["']/i.test(attrs)) return false;
        if (/^\s*src=["']\/ga\.js["']\s*$/i.test(attrs) && body.trim() === '') return false;
        return true;
      });
      assert.equal(nonLdScripts.length, 0, `${rel}: static SEO page must contain zero executable <script> tags outside /ga.js`);
    }

    const visible = extractVisibleText(html);
    const visibleLower = visible.toLowerCase();
    const titleLower = title.toLowerCase();

    const ldScripts = scriptTags.filter(({ attrs }) => /type=["']application\/ld\+json["']/i.test(attrs));
    assert.ok(ldScripts.length >= 1, `${rel}: missing JSON-LD`);
    for (const { body: raw } of ldScripts) {
      let nodes;
      try {
        nodes = collectJsonLdNodes(raw);
      } catch (err) {
        throw new Error(`${rel}: invalid JSON-LD (${err.message})`);
      }
      for (const node of nodes) {
        if (typeof node.name === 'string' && node.name.trim()) {
          const needle = decodeEntities(node.name).toLowerCase();
          assert.ok(visibleLower.includes(needle) || titleLower.includes(needle), `${rel}: JSON-LD name "${node.name}" not found in visible content`);
        }
        assert.ok(node['@type'] !== 'SoftwareApplication' || node.offers, `${rel}: SoftwareApplication without offers is an invalid product`);
        if (typeof node.url === 'string' && node.url.startsWith(SITE_ORIGIN)) {
          assert.ok(resolveDistPath(distDir, new URL(node.url).pathname, rel), `${rel}: JSON-LD url ${node.url} does not resolve`);
        }
        if (node['@type'] === 'BreadcrumbList' && Array.isArray(node.itemListElement)) {
          for (const item of node.itemListElement) {
            if (typeof item.name === 'string') {
              assert.ok(visibleLower.includes(decodeEntities(item.name).toLowerCase()), `${rel}: BreadcrumbList item "${item.name}" not visible`);
            }
            if (typeof item.item === 'string' && item.item.startsWith(SITE_ORIGIN)) {
              assert.ok(resolveDistPath(distDir, new URL(item.item).pathname, rel), `${rel}: BreadcrumbList URL ${item.item} does not resolve`);
            }
          }
        }
      }
    }

    if (GENERATED.test(rel)) {
      const nodes = ldScripts.flatMap(({ body }) => collectJsonLdNodes(body));
      const pageNode = nodes.find((n) => n['@type'] === 'WebPage' || n['@type'] === 'CollectionPage');
      assert.ok(
        pageNode?.['@id'] && pageNode.url === canonical && pageNode.isPartOf?.['@id'] === `${SITE}/#website` && pageNode.author?.['@id'] === `${SITE}/#author`,
        `${rel}: missing or incomplete page node in JSON-LD`,
      );
      if (rel.startsWith('models/') && DETAIL.test(rel)) {
        const data = nodes.find((n) => n['@type'] === 'Dataset');
        assert.ok(
          data?.creator && data.license && data.isAccessibleForFree === true && data.isPartOf?.['@id'] === `${SITE}/#dataset`,
          `${rel}: incomplete Dataset node`,
        );
      }
      assert.ok(/<meta\b[^>]*\bproperty="og:image:alt"[^>]*\bcontent="[^"]+"/i.test(html), `${rel}: missing og:image:alt`);
    }
    if (DETAIL.test(rel)) checkOpening(rel, noTemplate, visible);

    for (const href of anchorHrefs(html)) {
      assert.ok(!internalPath(href)?.endsWith('.html'), `${rel}: internal link ends in .html: "${href}"`);
    }
    const self = new URL(canonical).pathname;
    for (const href of anchorHrefs(noTemplate)) {
      const path = internalPath(href);
      if (path === null || path === '') continue;
      const target = new URL(path, `${SITE}${self}`).pathname;
      if (target !== self) linkedFrom.set(target, rel);
    }

    const points = countDataPoints(visible, extraEntities);
    assert.ok(points >= 3, `${rel}: insufficient extractable data points (${points} < 3)`);

    for (const [, tag] of noTemplate.matchAll(/<a\b([^>]*\bhref=[^>]*)>/gi)) {
      const href = attrValue(tag, 'href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('https://') || href.startsWith('http://')) continue;
      if (href.startsWith('//')) continue;
      if (LEADERBOARD.test(href)) continue;
      assert.ok(resolveDistPath(distDir, href, rel), `${rel}: broken internal link "${href}"`);
    }

    const ogImageTag = html.match(/<meta\b[^>]*\bproperty=["']og:image["'][^>]*>/i)?.[0];
    const ogImage = ogImageTag ? attrValue(ogImageTag, 'content')?.trim() : '';
    assert.ok(!ogImage?.split('?')[0].endsWith('.svg'), `${rel}: og:image is an SVG, which social sites do not show`);
    if (ogImage?.startsWith(SITE_ORIGIN)) {
      assert.ok(resolveDistPath(distDir, new URL(ogImage).pathname, rel), `${rel}: missing og:image target ${ogImage}`);
    }
  }

  // Validate sitemap.xml
  const sitemap = readFileSync(join(distDir, 'sitemap.xml'), 'utf8');
  assert.ok(sitemap.includes('<urlset') && sitemap.includes('</urlset>'), 'sitemap.xml missing <urlset>');
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  assert.ok(locs.length >= htmlFiles.length, `sitemap.xml has ${locs.length} URLs for ${htmlFiles.length} HTML files`);
  const locSet = new Set(locs);
  assert.equal(locSet.size, locs.length, 'sitemap.xml contains duplicate <loc> entries');
  for (const loc of locs) {
    const u = new URL(loc);
    assert.equal(u.origin, SITE_ORIGIN, `sitemap.xml unexpected origin: ${loc}`);
    assert.ok(resolveDistPath(distDir, u.pathname), `sitemap.xml URL does not resolve in dist: ${loc}`);
  }
  for (const canon of canonicals.keys()) {
    assert.ok(locSet.has(canon), `sitemap.xml is missing canonical URL ${canon}`);
  }
  for (const loc of locs) {
    assert.ok(linkedFrom.has(new URL(loc).pathname), `orphan page: no other page links to ${loc}`);
  }
  const lastmods = [...sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1].trim());
  const today = new Date().toISOString().slice(0, 10);
  for (const date of lastmods) assert.ok(date.slice(0, 10) <= today, `sitemap.xml lastmod is in the future: ${date}`);
  assert.ok(lastmods.length < 2 || lastmods.length < locs.length || new Set(lastmods).size > 1, 'sitemap.xml gives every page the same lastmod');

  // Validate llms.txt
  const llms = readFileSync(join(distDir, 'llms.txt'), 'utf8');
  assert.ok(llms.trimStart().startsWith('# '), 'llms.txt must start with a markdown heading');
  const llmsUrls = [...llms.matchAll(/https:\/\/adaptiveweights\.com[^\s)>]*/g)].map((m) => m[0]);
  assert.ok(llmsUrls.length >= 4, `llms.txt should list at least 4 canonical URLs, found ${llmsUrls.length}`);
  for (const rawUrl of llmsUrls) {
    const u = new URL(rawUrl);
    assert.ok(resolveDistPath(distDir, u.pathname), `llms.txt URL does not resolve in dist: ${rawUrl}`);
    assert.ok(!u.pathname.endsWith('.html'), `llms.txt URL ends in .html: ${rawUrl}`);
  }

  return { pages: htmlFiles.length, sitemapUrls: locs.length, llmsUrls: llmsUrls.length };
}

function makeFixtureDist(root) {
  const write = (rel, content) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content, 'utf8');
  };
  const page = ({ title, desc, canon, h1, ld, body }) =>
    `<!doctype html><html><head><title>${title}</title>${
      desc ? `<meta name="description" content="${desc}">` : ''
    }${canon ? `<link rel="canonical" href="${canon}">` : ''}${ld ? `<script type="application/ld+json">${ld}</script>` : ''}<meta property="og:image:alt" content="Fixture"></head><body><h1>${h1}</h1>${body}</body></html>`;

  const validLd = (name, url) =>
    JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      name,
      url,
      isPartOf: { '@id': `${SITE}/#website` },
      author: { '@id': `${SITE}/#author` },
    });

  const pages = [
    ['index.html', `${SITE}/`, 'Index'],
    ['explore.html', `${SITE}/explore`, 'Explore'],
    ['journey.html', `${SITE}/journey`, 'Journey'],
    ['compare.html', `${SITE}/compare`, 'Compare'],
    ['learnings.html', `${SITE}/learnings`, 'Learnings'],
    ['research-notes/index.html', `${SITE}/research-notes/`, 'Research'],
    ...notes.map(({ slug, number }) => [`research-notes/${slug}.html`, `${SITE}/research-notes/${slug}`, `Research note ${number}`]),
    ['models/index.html', `${SITE}/models/`, 'Models'],
    ['words/index.html', `${SITE}/words/`, 'Words'],
  ];
  for (const [rel, canon, title] of pages) {
    const nav = pages.map(([, href]) => `<a href="${href.slice(SITE.length)}">link</a>`).join('');
    write(
      rel,
      page({
        title,
        desc: `Description for ${title}, long enough to pass the lower limit that the gate sets.`,
        canon,
        h1: title,
        ld: validLd(title, canon),
        body: `<p>${title} covers 28 models, 30,000 words, and Llama representations.</p>${nav}`,
      }),
    );
  }
  write(
    'sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map(([, canon]) => `<url><loc>${canon}</loc></url>`).join('')}</urlset>`,
  );
  write(
    '404.html',
    '<!doctype html><html><head><title>Lost</title><meta name="robots" content="noindex"></head><body><h1>Lost</h1><a href="/">Home</a></body></html>',
  );
  write('llms.txt', `# Test\n- ${SITE}/\n- ${SITE}/journey\n- ${SITE}/models/\n- ${SITE}/words/\n`);
}

function runWithFixture(mutate) {
  const tmp = mkdtempSync(join(tmpdir(), 'seo-gate-neg-'));
  try {
    mkdirSync(join(tmp, 'models'), { recursive: true });
    mkdirSync(join(tmp, 'words'), { recursive: true });
    makeFixtureDist(tmp);
    mutate(tmp);
    auditDist(tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export function verifyDetectors() {
  // Baseline fixture must pass cleanly before planting defects.
  runWithFixture(() => {});

  // 1. Planted duplicate <title>
  assert.throws(
    () =>
      runWithFixture((dir) => {
        const html = readFileSync(join(dir, 'journey.html'), 'utf8').replace('<title>Journey</title>', '<title>Index</title>');
        writeFileSync(join(dir, 'journey.html'), html);
      }),
    /duplicate <title>/i,
  );

  // 2. Missing <link rel="canonical">
  assert.throws(
    () =>
      runWithFixture((dir) => {
        const html = readFileSync(join(dir, 'compare.html'), 'utf8').replace(/<link rel="canonical"[^>]*>/, '');
        writeFileSync(join(dir, 'compare.html'), html);
      }),
    /missing <link rel="canonical">/i,
  );

  // 3a. Broken JSON-LD syntax
  assert.throws(
    () =>
      runWithFixture((dir) => {
        const html = readFileSync(join(dir, 'index.html'), 'utf8').replace(
          /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
          '<script type="application/ld+json">{broken json</script>',
        );
        writeFileSync(join(dir, 'index.html'), html);
      }),
    /invalid JSON-LD/i,
  );

  // 3b. JSON-LD mismatching visible content
  assert.throws(
    () =>
      runWithFixture((dir) => {
        const html = readFileSync(join(dir, 'index.html'), 'utf8').replace('"name":"Index"', '"name":"Fabricated Hidden Title"');
        writeFileSync(join(dir, 'index.html'), html);
      }),
    /not found in visible content/i,
  );

  // 4. Missing >= 3 data points
  assert.throws(
    () =>
      runWithFixture((dir) => {
        const html = readFileSync(join(dir, 'learnings.html'), 'utf8').replace(/<p>.*<\/p>/, '<p>Nothing specific here at all.</p>');
        writeFileSync(join(dir, 'learnings.html'), html);
      }),
    /insufficient extractable data points/i,
  );

  // 5. Missing llms.txt URL target
  assert.throws(
    () =>
      runWithFixture((dir) => {
        writeFileSync(join(dir, 'llms.txt'), `# Test\n- ${SITE}/\n- ${SITE}/journey\n- ${SITE}/models/\n- ${SITE}/models/nonexistent/\n`);
      }),
    /llms\.txt URL does not resolve/i,
  );

  // 6. Broken internal link
  assert.throws(
    () =>
      runWithFixture((dir) => {
        const html = readFileSync(join(dir, 'models/index.html'), 'utf8').replace('</body>', '<a href="/models/missing/">Missing</a></body>');
        writeFileSync(join(dir, 'models/index.html'), html);
      }),
    /broken internal link/i,
  );

  // 7. Unreplaced template placeholder
  assert.throws(
    () =>
      runWithFixture((dir) => {
        const html = readFileSync(join(dir, 'index.html'), 'utf8').replace('</body>', '<!--MODEL_COUNT--></body>');
        writeFileSync(join(dir, 'index.html'), html);
      }),
    /unreplaced template placeholder/i,
  );

  // 8. Rules on links, lengths, markup and dates, each broken once.
  const edit = (file, from, to) => (dir) => {
    const before = readFileSync(join(dir, file), 'utf8');
    const after = before.replace(from, to);
    assert.notEqual(after, before, `negative control did not change ${file}`);
    writeFileSync(join(dir, file), after);
  };
  const rejects = (mutate, message) => assert.throws(() => runWithFixture(mutate), message);
  rejects(edit('index.html', '</body>', '<a href="/journey.html#x">J</a></body>'), /ends in \.html/);
  rejects(edit('llms.txt', `${SITE}/journey`, `${SITE}/journey.html`), /llms\.txt URL ends in \.html/);
  rejects(edit('index.html', '<title>Index</title>', `<title>${'x'.repeat(61)}</title>`), /title is 61 characters/);
  rejects(edit('index.html', /content="Description[^"]*"/, 'content="Too short"'), /description is 9 characters/);
  rejects(edit('index.html', /content="Description[^"]*"/, `content="${'x'.repeat(161)}"`), /description is 161 characters/);
  rejects(edit('index.html', '"@type":"WebPage"', '"@type":"SoftwareApplication"'), /invalid product/);
  rejects(edit('index.html', '</head>', `<meta property="og:image" content="${SITE}/card.svg"></head>`), /og:image is an SVG/);
  rejects(edit('sitemap.xml', '</loc>', '</loc><lastmod>2999-01-01</lastmod>'), /lastmod is in the future/);
  rejects((dir) => {
    const xml = readFileSync(join(dir, 'sitemap.xml'), 'utf8').replaceAll('</loc>', '</loc><lastmod>2026-01-01</lastmod>');
    writeFileSync(join(dir, 'sitemap.xml'), xml);
  }, /same lastmod/);
  rejects((dir) => {
    for (const file of collectHtmlFiles(dir)) writeFileSync(file, readFileSync(file, 'utf8').replaceAll('<a href="/words/">link</a>', ''));
  }, /orphan page/);
  rejects((dir) => rmSync(join(dir, '404.html')), /Missing required output: 404/);
  rejects(edit('404.html', 'noindex', 'index'), /must be noindex/);
  rejects(edit('404.html', '</head>', `<link rel="canonical" href="${SITE}/"></head>`), /must not have a canonical/);
  rejects(edit('404.html', 'href="/"', 'href="/words/"'), /no link to the home page/);
  rejects(edit('404.html', '</body>', '<a href="words/">Words</a></body>'), /is not absolute/);
  rejects(edit('404.html', '</body>', '<a href="/gone">Gone</a></body>'), /404\.html: broken internal link/);

  // 9. Real build-seo.ts escaping (HTML + JSON-LD </script> breakout) and percent-encoding
  {
    const tmp = mkdtempSync(join(tmpdir(), 'seo-gate-hostile-'));
    try {
      const dataDir = join(tmp, 'data');
      const outDir = join(tmp, 'out');
      mkdirSync(join(dataDir, 'fake'), { recursive: true });
      mkdirSync(join(outDir, 'models'), { recursive: true });
      mkdirSync(join(outDir, 'words'), { recursive: true });
      makeFixtureDist(outDir);
      writeFileSync(join(outDir, 'og.png'), 'png');
      writeFileSync(join(outDir, 'favicon.svg'), '<svg/>');

      const hostileModelName = 'Evil</script><b>"&Model';
      const hostileWords = ['rock&roll#1%2+3', 'evil</script><b>"&word', ...Array.from({ length: 10 }, (_, i) => `word${i}`)];
      writeFileSync(
        join(dataDir, 'words.json'),
        JSON.stringify({
          words: hostileWords,
          categories: ['noun.artifact'],
          category: Array(hostileWords.length).fill(0),
          senses: Array.from({ length: hostileWords.length }, () => []),
        }),
      );
      const nn = new Uint16Array(hostileWords.length * 10);
      for (let w = 0; w < hostileWords.length; w++) {
        for (let k = 0; k < 10; k++) nn[w * 10 + k] = (w + k + 1) % hostileWords.length;
      }
      writeFileSync(join(dataDir, 'fake/m0.nn.bin'), Buffer.from(nn.buffer));
      writeFileSync(join(dataDir, 'fake/m1.nn.bin'), Buffer.from(nn.buffer));
      writeFileSync(
        join(dataDir, 'models.json'),
        JSON.stringify({
          models: [
            {
              id: 'm0',
              name: hostileModelName,
              lab: 'TestLab',
              family: 'TestFam',
              kind: 'base',
              params: 7_000_000_000,
              layer: 12,
              pos: [0, 0],
              file: 'fake/m0.bin',
              nn: 'fake/m0.nn.bin',
            },
            {
              id: 'm1',
              name: 'PeerModel',
              lab: 'PeerLab',
              family: 'PeerFam',
              kind: 'code',
              params: 3_000_000_000,
              layer: 8,
              pos: [1, 0],
              file: 'fake/m1.bin',
              nn: 'fake/m1.nn.bin',
            },
          ],
          similarity: [
            [1, 0.75],
            [0.75, 1],
          ],
          shared_neighbours: [
            [1, 0.5],
            [0.5, 1],
          ],
        }),
      );

      execFileSync('bun', ['scripts/build-seo.ts', '--data-dir', dataDir, '--out-dir', outDir], {
        cwd: WEB_DIR,
        stdio: 'pipe',
      });

      auditDist(outDir);
      const modelHtml = readFileSync(join(outDir, 'models/m0/index.html'), 'utf8');
      const wordsHtml = readFileSync(join(outDir, 'words/index.html'), 'utf8');
      assert.ok(!/<b>/i.test(modelHtml), 'hostile HTML payload rendered unescaped <b> element on model page');
      assert.ok(!/<b>/i.test(wordsHtml), 'hostile HTML payload rendered unescaped <b> element on words page');
      assert.ok(modelHtml.includes('href="/explore?m=m0&amp;w=rock%26roll%231%252%2B3"'), 'model page failed to percent-encode special characters in Map URL');
      assert.ok(
        modelHtml.includes('href="/compare#w=rock%26roll%231%252%2B3&amp;m=m0&amp;vs=m1"'),
        'model page failed to percent-encode special characters in Compare hash URL',
      );
      assert.ok(wordsHtml.includes('href="/explore?w=rock%26roll%231%252%2B3"'), 'words page failed to percent-encode special characters in Map URL');
      const ldMatch = modelHtml.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
      assert.ok(ldMatch, 'generated model page missing JSON-LD');
      const ldParsed = JSON.parse(ldMatch[1]);
      const dataNode = ldParsed['@graph'].find((n) => n['@type'] === 'Dataset');
      assert.ok(dataNode?.name.startsWith(hostileModelName), 'JSON-LD did not preserve hostile model name safely');

      // Rules that only generated pages carry.
      const breaks = [
        ['models/m0/index.html', '"@type":"WebPage"', '"@type":"Thing"', /incomplete page node/],
        ['models/m0/index.html', '"isAccessibleForFree":true', '"isAccessibleForFree":false', /incomplete Dataset node/],
        ['models/m0/index.html', 'property="og:image:alt"', 'property="og:image:other"', /missing og:image:alt/],
        ['models/m0/index.html', '<div class="answer">\n      <p>', '<div class="answer">\n      <p><strong>Overview:</strong> ', /starts with a label/],
        ['models/m0/index.html', 'open-weight', 'open', /does not say what was measured/],
        ['models/m0/index.html', CKA_GLOSS, 'a score', /CKA is not explained/],
        ['models/m0/index.html', '<strong>75.0%</strong>', '<strong>76.0%</strong>', /does not show/],
      ];
      for (const [file, from, to, message] of breaks) {
        const original = readFileSync(join(outDir, file), 'utf8');
        const broken = original.replace(from, to);
        assert.notEqual(broken, original, `negative control did not change ${file}: ${from}`);
        writeFileSync(join(outDir, file), broken);
        assert.throws(() => auditDist(outDir), message);
        writeFileSync(join(outDir, file), original);
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
}

verifyDetectors();
if (process.argv.includes('--verify-detectors')) {
  console.log('SEO detectors verified (all negative controls rejected)');
} else {
  const stats = auditDist('dist');
  console.log(`SEO gate passed: ${stats.pages} HTML pages, ${stats.sitemapUrls} sitemap URLs, ${stats.llmsUrls} llms.txt URLs, negative controls verified`);
}
