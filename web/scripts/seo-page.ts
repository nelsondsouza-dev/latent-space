// The HTML shell shared by the generated pages. No side effects on import.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const SITE = 'https://adaptiveweights.com';
export const AUTHOR = {
  '@type': 'Person',
  '@id': `${SITE}/#author`,
  name: 'Nelson Dsouza',
  url: 'https://www.nelsondsouza.dev',
  sameAs: 'https://www.nelsondsouza.dev',
};

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const CSS = `
:root{color-scheme:light dark;--ease-out:cubic-bezier(0.23,1,0.32,1);--bg:#f5efdf;--paper:#fff9e9;--card:#fbf5e6;--ink:#20201d;--sub:#4e4b43;--line:#2522192e;--ice:#09537e;--gold:#813806;--hot:#ad4026;--sea:#007262;--tint:#d6e5e6}
@media (prefers-color-scheme:dark){:root{--bg:#050609;--paper:#14171f;--card:#101218;--ink:#f4f3ee;--sub:#b4becd;--line:#e6edff30;--ice:#93d9ff;--gold:#ffd18d;--hot:#ff9476;--sea:#49cab1;--tint:#19344b}}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--bg);color:var(--ink);font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.58;font-variant-numeric:tabular-nums}
a{color:var(--ice);text-decoration-thickness:1px;text-underline-offset:3px}
:focus-visible{outline:2px solid var(--ice);outline-offset:2px}
.bar{border-bottom:1px solid var(--line);background:var(--paper)}
.bar-inner,.wrap{max-width:1040px;margin:0 auto;padding:12px 18px}
.bar-inner{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.brand{display:inline-flex;align-items:center;gap:8px;font-weight:600;color:var(--ink);text-decoration:none;min-height:44px}
.brand small{color:var(--sub);font-weight:400}
nav.top-nav{display:flex;flex-wrap:wrap;gap:6px}
nav.top-nav a{display:inline-flex;align-items:center;padding:0 10px;min-height:44px;border-radius:8px;text-decoration:none;color:var(--sub);font-weight:500;transition:transform 150ms var(--ease-out),background-color 150ms ease,color 150ms ease}
nav.top-nav a[aria-current="page"]{background:var(--tint);color:var(--ink)}
nav.top-nav a:active,.btn:active,ul.chips li a:active{transform:scale(0.97)}
.wrap{padding-top:22px;padding-bottom:48px}
.crumbs{line-height:1.6;font-size:.875rem;color:var(--sub);margin-bottom:10px}
.crumbs a{color:var(--sub);display:inline-flex;align-items:center;min-height:44px}
h1{font-size:clamp(1.65rem,3.5vw,2.45rem);line-height:1.15;letter-spacing:-.02em;margin:4px 0 12px}
h2{font-size:1.25rem;line-height:1.25;margin:28px 0 10px;letter-spacing:-.01em}
h3{font-size:1.02rem;margin:18px 0 8px}
p{margin:0 0 12px;color:var(--sub);max-width:72ch}
p strong,.answer strong{color:var(--ink)}
.answer{background:var(--paper);border:1px solid var(--line);border-left:4px solid var(--ice);border-radius:12px;padding:14px 16px;margin:14px 0 20px}
.answer p:last-child{margin-bottom:0}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px;margin:16px 0 22px}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.kpi small{display:block;font-size:.78rem;color:var(--sub);text-transform:uppercase;letter-spacing:.05em}
.kpi strong{display:block;font-size:1.25rem;margin-top:2px;color:var(--ink)}
.actions{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0 24px}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border-radius:999px;border:1px solid var(--line);background:var(--paper);color:var(--ink);text-decoration:none;font-weight:600;font-size:.92rem;transition:transform 150ms var(--ease-out),background-color 150ms ease,border-color 150ms ease}
.btn.primary{background:var(--ice);color:#fff;border-color:var(--ice)}
@media (prefers-color-scheme:dark){.btn.primary{color:#050609}}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin:12px 0 22px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.card h3{margin:0 0 6px;font-size:1.05rem}
.card p{font-size:.9rem;margin:0 0 8px}
.meta{font-size:.84rem;color:var(--sub)}
.pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:.76rem;border:1px solid var(--line);background:var(--paper);color:var(--ink);margin-right:4px}
.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:12px;background:var(--paper);margin:10px 0 22px}
table{width:100%;border-collapse:collapse;font-size:.9rem;min-width:520px}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:.8rem;text-transform:uppercase;letter-spacing:.04em;color:var(--sub);background:var(--card)}
tr:last-child td{border-bottom:0}
td.num,th.num{text-align:right;white-space:nowrap}
.match{color:var(--sea);font-weight:600}
.diff{color:var(--hot);font-weight:600}
ul.chips{list-style:none;padding:0;margin:8px 0 18px;display:flex;flex-wrap:wrap;gap:8px}
ul.chips li a{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;border-radius:999px;border:1px solid var(--line);background:var(--card);text-decoration:none;color:var(--ink);transition:transform 150ms var(--ease-out),border-color 150ms ease}
@media (hover:hover) and (pointer:fine){a:hover{text-decoration-thickness:2px}nav.top-nav a:hover{color:var(--ink);background:var(--card)}.btn:hover,ul.chips li a:hover{border-color:var(--ice)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important}}
footer.site-foot{border-top:1px solid var(--line);padding:18px;margin-top:36px;color:var(--sub);font-size:.86rem}
.foot-inner{max-width:1040px;margin:0 auto;display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:center}
.foot-inner span a{white-space:nowrap}
.foot-links{display:flex;flex-wrap:wrap;gap:14px}
.foot-links a{display:inline-flex;align-items:center;min-height:44px;color:var(--sub)}
`;

export interface PageShell {
  title: string;
  description: string;
  canonical: string;
  /** Which navigation entry to mark, such as 'models'. Leave out for none. */
  current?: string;
  /** Schema.org type of the page node. */
  pageType?: 'WebPage' | 'CollectionPage';
  ogType?: string;
  ogImage?: string;
  ogImageAlt?: string;
  breadcrumbs: Array<{ name: string; href: string }>;
  jsonLd: unknown[];
  body: string;
}

export function renderPage(spec: PageShell): string {
  const ogImg = spec.ogImage ?? `${SITE}/og.png`;
  const ogAlt = spec.ogImageAlt ?? 'A cloud of 30,000 words drawn as points in three dimensions';
  const crumbHtml = spec.breadcrumbs
    .map((c, idx) =>
      idx === spec.breadcrumbs.length - 1
        ? `<span aria-current="page">${esc(c.name)}</span>`
        : `<a href="${esc(c.href)}">${esc(c.name)}</a> <span aria-hidden="true">/</span> `,
    )
    .join('');

  const breadcrumbLd = {
    '@type': 'BreadcrumbList',
    itemListElement: spec.breadcrumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: c.href.startsWith('http') ? c.href : `${SITE}${c.href}`,
    })),
  };

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE}/#website`,
        url: `${SITE}/`,
        name: 'Adaptive Weights',
        alternateName: 'adaptiveweights.com',
        inLanguage: 'en',
      },
      {
        '@type': spec.pageType ?? 'WebPage',
        '@id': `${spec.canonical}#webpage`,
        url: spec.canonical,
        name: spec.title,
        description: spec.description,
        inLanguage: 'en',
        isPartOf: { '@id': `${SITE}/#website` },
        author: AUTHOR,
      },
      ...spec.jsonLd,
      breadcrumbLd,
    ],
  };

  const navLink = (href: string, label: string) => `<a href="${href}"${spec.current === label.toLowerCase() ? ' aria-current="page"' : ''}>${label}</a>`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="referrer" content="no-referrer" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>${esc(spec.title)}</title>
    <meta name="description" content="${esc(spec.description)}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="canonical" href="${esc(spec.canonical)}" />
    <meta property="og:type" content="${esc(spec.ogType ?? 'website')}" />
    <meta property="og:site_name" content="adaptiveweights.com" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:title" content="${esc(spec.title)}" />
    <meta property="og:description" content="${esc(spec.description)}" />
    <meta property="og:url" content="${esc(spec.canonical)}" />
    <meta property="og:image" content="${esc(ogImg)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(ogAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(spec.title)}" />
    <meta name="twitter:description" content="${esc(spec.description)}" />
    <meta name="twitter:image" content="${esc(ogImg)}" />
    <meta name="twitter:image:alt" content="${esc(ogAlt)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <style>${CSS.trim()}</style>
    <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
    <script src="/ga.js"></script>
  </head>
  <body>
    <header class="bar">
      <div class="bar-inner">
        <a class="brand" href="/">Adaptive Weights <small>Latent Space</small></a>
        <nav class="top-nav" aria-label="Primary">
          ${navLink('/explore', 'Map')}
          ${navLink('/journey', 'Journey')}
          ${navLink('/compare', 'Compare')}
          ${navLink('/learnings', 'Learnings')}
          ${navLink('/research-notes/', 'Research')}
          ${navLink('/models/', 'Models')}
          ${navLink('/words/', 'Words')}
        </nav>
      </div>
    </header>
    <main class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">${crumbHtml}</nav>
      ${spec.body}
    </main>
    <footer class="site-foot">
      <div class="foot-inner">
        <span>Adaptive Weights · Latent Space · Built by <a href="${AUTHOR.url}">${AUTHOR.name}</a></span>
        <div class="foot-links">
          <a href="/explore">3D Map</a>
          <a href="/models/">Models</a>
          <a href="/words/">Words</a>
          <a href="/compare">Interactive Compare</a>
          <a href="/journey">Journey</a>
          <a href="/learnings">Learnings</a>
          <a href="/research-notes/">Research</a>
          <a href="/questions/">Questions</a>
          <a href="/llms.txt">llms.txt</a>
          <a href="mailto:nelson@adaptiveweights.com">nelson@adaptiveweights.com</a>
          <a href="https://github.com/nelsondsouza-dev/latent-space" rel="noopener noreferrer">GitHub</a>
        </div>
      </div>
    </footer>
  </body>
</html>`;
}

export function writeOut(outDir: string, relPath: string, content: string): void {
  const full = join(outDir, relPath);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content, 'utf8');
}
