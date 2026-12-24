import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.bin', 'application/octet-stream'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.xml', 'application/xml; charset=utf-8'],
  ['.woff2', 'font/woff2'],
]);

const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.bin', '.txt', '.xml']);

export async function startDistServer(distDir) {
  const root = path.resolve(distDir);
  if (!existsSync(root)) throw new Error(`dist directory not found: ${root} (run bun run build first)`);
  const rawCache = new Map();
  const compressedCache = new Map();

  const getFile = (filePath) => {
    let entry = rawCache.get(filePath);
    if (!entry) {
      entry = readFileSync(filePath);
      rawCache.set(filePath, entry);
    }
    return entry;
  };

  const getCompressed = (filePath, raw, enc) => {
    const key = `${filePath}:${enc}`;
    let buf = compressedCache.get(key);
    if (!buf) {
      buf = enc === 'br' ? brotliCompressSync(raw) : gzipSync(raw);
      compressedCache.set(key, buf);
    }
    return buf;
  };

  const server = createServer((req, res) => {
    try {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      let rel = decodeURIComponent(reqUrl.pathname);
      if (rel === '/') rel = '/index.html';
      let resolved = path.resolve(root, `.${rel}`);
      if (!resolved.startsWith(root + path.sep) && resolved !== root) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      // Links name pages without .html, as the live site serves them.
      if (!existsSync(resolved) && existsSync(`${resolved}.html`)) resolved += '.html';
      if (!existsSync(resolved) || statSync(resolved).isDirectory()) {
        res.writeHead(404).end('Not found');
        return;
      }

      const ext = path.extname(resolved).toLowerCase();
      const contentType = MIME.get(ext) ?? 'application/octet-stream';
      const raw = getFile(resolved);
      const total = raw.length;
      const rangeHeader = req.headers.range;

      if (rangeHeader) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (!m) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` }).end();
          return;
        }
        const start = m[1] === '' ? total - Number(m[2]) : Number(m[1]);
        const end = m[2] === '' ? total - 1 : Math.min(total - 1, Number(m[2]));
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= total) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` }).end();
          return;
        }
        const slice = raw.subarray(start, end + 1);
        res.writeHead(206, {
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': String(slice.length),
        });
        if (req.method === 'HEAD') res.end();
        else res.end(slice);
        return;
      }

      const accept = String(req.headers['accept-encoding'] ?? '');
      let enc = null;
      if (COMPRESSIBLE.has(ext)) {
        if (/\bbr\b/.test(accept)) enc = 'br';
        else if (/\bgzip\b/.test(accept)) enc = 'gzip';
      }

      const body = enc ? getCompressed(resolved, raw, enc) : raw;
      const headers = {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(body.length),
      };
      if (enc) {
        headers['Content-Encoding'] = enc;
        headers.Vary = 'Accept-Encoding';
      }
      res.writeHead(200, headers);
      if (req.method === 'HEAD') res.end();
      else res.end(body);
    } catch (err) {
      res.writeHead(500).end(String(err));
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseURL = `http://127.0.0.1:${addr.port}`;
  return {
    baseURL,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseArgs(argv) {
  let seed = 1337;
  let steps = 150;
  let verifyDetectorsFlag = true;
  for (const arg of argv) {
    if (arg.startsWith('--seed=')) seed = Number.parseInt(arg.slice('--seed='.length), 10);
    else if (arg.startsWith('--steps=')) steps = Number.parseInt(arg.slice('--steps='.length), 10);
    else if (arg === '--no-verify-detectors' || arg === '--verify-detectors=false') verifyDetectorsFlag = false;
    else if (arg === '--verify-detectors' || arg === '--verify-detectors=true') verifyDetectorsFlag = true;
  }
  if (!Number.isFinite(seed)) throw new Error(`Invalid --seed: ${seed}`);
  if (!Number.isFinite(steps) || steps < 1) throw new Error(`Invalid --steps: ${steps}`);
  return { seed, steps, verifyDetectorsFlag };
}

function attachMonitors(page) {
  const state = {
    pageErrors: [],
    consoleErrors: [],
    externalRequests: [],
    allowConsoleErrors: false,
  };

  page.on('pageerror', (err) => {
    state.pageErrors.push(err?.message ?? String(err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !state.allowConsoleErrors) {
      state.consoleErrors.push(msg.text());
    }
  });
  return state;
}

async function installNetworkGuard(context, baseURL, onExternal) {
  await context.route('**/*', (route) => {
    const reqUrl = route.request().url();
    let parsed;
    try {
      parsed = new URL(reqUrl);
    } catch {
      onExternal(reqUrl);
      return route.abort();
    }
    if (parsed.origin === baseURL || parsed.protocol === 'data:' || parsed.protocol === 'blob:') {
      return route.continue();
    }
    onExternal(reqUrl);
    return route.abort();
  });
}

async function checkHorizontalOverflow(page) {
  return page.evaluate(() => ({
    scrollWidth: Math.max(document.body?.scrollWidth ?? 0, document.documentElement.scrollWidth),
    innerWidth: window.innerWidth,
  }));
}

async function hasPaintedCanvas(page, timeoutMs = 4000) {
  try {
    await page.waitForFunction(
      () => {
        const glCanvas = document.querySelector('#gl');
        if (!glCanvas?.width || !glCanvas.height) return false;
        const probe = document.createElement('canvas').getContext('2d');
        if (!probe) return false;
        probe.drawImage(glCanvas, 0, 0, 300, 150);
        const data = probe.getImageData(0, 0, 300, 150).data;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] > 0) return true;
        }
        return false;
      },
      { timeout: timeoutMs },
    );
    return true;
  } catch {
    return false;
  }
}

async function collectInvariantViolations(page, state, opts = { checkMapCanvas: false }) {
  const violations = [];
  if (state.pageErrors.length > 0) violations.push(`pageerror: ${state.pageErrors.join(' | ')}`);
  if (state.consoleErrors.length > 0) violations.push(`console.error: ${state.consoleErrors.join(' | ')}`);
  if (state.externalRequests.length > 0) violations.push(`external network request: ${state.externalRequests.join(', ')}`);

  const overflow = await checkHorizontalOverflow(page);
  if (overflow.scrollWidth > overflow.innerWidth + 1) {
    violations.push(`horizontal overflow: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`);
  }

  if (opts.checkMapCanvas) {
    const ok = await hasPaintedCanvas(page, 4000);
    if (!ok) violations.push('blank #gl canvas (zero non-transparent pixels)');
  }
  return violations;
}

// Negative control: plant a pageerror, 120vw horizontal overflow, and external fetch;
// assert that the invariant checker catches and fails on ALL THREE.
async function verifyDetectors(browser, baseURL) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const state = attachMonitors(page, baseURL);
  await installNetworkGuard(context, baseURL, (url) => state.externalRequests.push(url));

  await page.setContent(`<!doctype html>
    <html>
      <body style="margin:0">
        <div style="width:120vw;height:20px;background:#000">planted overflow</div>
        <script>
          setTimeout(() => { throw new Error('planted agony pageerror'); }, 10);
          fetch('https://example.com/leak').catch(() => {});
        </script>
      </body>
    </html>`);
  await page.waitForTimeout(150);

  const violations = await collectInvariantViolations(page, state, { checkMapCanvas: false });
  assert.ok(
    violations.some((v) => v.includes('pageerror')),
    `Detector failed to catch planted pageerror: ${JSON.stringify(violations)}`,
  );
  assert.ok(
    violations.some((v) => v.includes('horizontal overflow')),
    `Detector failed to catch planted 120vw overflow: ${JSON.stringify(violations)}`,
  );
  assert.ok(
    violations.some((v) => v.includes('external network request') && v.includes('example.com/leak')),
    `Detector failed to catch planted external fetch: ${JSON.stringify(violations)}`,
  );

  await context.close();
}

const ROUTES = [
  { name: 'Map', path: '/explore.html', ready: 'body.ready' },
  { name: 'Journey', path: '/journey.html', ready: '#options button, #advance' },
  { name: 'Compare', path: '/compare.html', ready: '#chart button, #question' },
  { name: 'Learnings', path: '/learnings.html', ready: '#pair .tokens, #puzzle' },
];

const VIEWPORTS = [
  [320, 568],
  [390, 844],
  [768, 1024],
  [1440, 900],
];

const SEARCH_INPUTS = ['river', 'bank', 'queen', 'python', 'zzqqzz', 'café', '東京', ''];

function pick(rand, list) {
  return list[Math.floor(rand() * list.length)];
}

async function waitRouteReady(page, route) {
  await page.locator(route.ready).first().waitFor({ timeout: 15000 });
}

async function runFuzz() {
  const { seed, steps, verifyDetectorsFlag } = parseArgs(process.argv.slice(2));
  const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
  const server = await startDistServer(distDir);
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });

  const actionLog = [];
  const counts = new Map();
  const bump = (k) => counts.set(k, (counts.get(k) ?? 0) + 1);

  try {
    if (verifyDetectorsFlag) {
      await verifyDetectors(browser, server.baseURL);
      console.log('Negative controls passed: caught planted pageerror, 120vw overflow, and external fetch');
    }

    const rand = mulberry32(seed);
    const context = await browser.newContext({
      baseURL: server.baseURL,
      viewport: { width: 1440, height: 900 },
      colorScheme: 'light',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);

    const state = attachMonitors(page);
    await installNetworkGuard(context, server.baseURL, (url) => state.externalRequests.push(url));

    let currentRoute = ROUTES[0];
    let contextLossesOnMap = 0;
    let historyDepth = 0;

    await page.goto(currentRoute.path, { waitUntil: 'domcontentloaded' });
    await waitRouteReady(page, currentRoute);

    for (let step = 1; step <= steps; step++) {
      let actionName = 'noop';
      let detail = '';

      // Choose action weighted by current page and global transitions
      const r = rand();
      const pathname = new URL(page.url()).pathname;
      const onMap = pathname === '/explore' || pathname === '/explore.html';
      const onJourney = pathname.includes('journey');
      const onCompare = pathname.includes('compare');
      const onLearnings = pathname.includes('learnings');

      if (r < 0.1) {
        const nextRoute = pick(rand, ROUTES);
        actionName = 'navigate';
        detail = nextRoute.path;
        currentRoute = nextRoute;
        contextLossesOnMap = 0;
        await page.goto(nextRoute.path, { waitUntil: 'domcontentloaded' });
        await waitRouteReady(page, nextRoute);
        historyDepth++;
      } else if (r < 0.16 && historyDepth > 0) {
        const forward = rand() < 0.35;
        actionName = forward ? 'goForward' : 'goBack';
        try {
          const resp = forward
            ? await page.goForward({ waitUntil: 'domcontentloaded', timeout: 5000 })
            : await page.goBack({ waitUntil: 'domcontentloaded', timeout: 5000 });
          if (resp) {
            const p = new URL(page.url()).pathname;
            currentRoute = ROUTES.find((rt) => p === rt.path) ?? ROUTES[0];
            contextLossesOnMap = 0;
            await waitRouteReady(page, currentRoute);
          }
        } catch {
          // Hash-only history pop or no forward entry
        }
      } else if (r < 0.22) {
        const [width, height] = pick(rand, VIEWPORTS);
        actionName = 'resize';
        detail = `${width}x${height}`;
        await page.setViewportSize({ width, height });
      } else if (r < 0.27) {
        const pct = pick(rand, ['100%', '150%', '200%']);
        actionName = 'fontScale';
        detail = pct;
        await page.evaluate((p) => {
          document.documentElement.style.fontSize = p;
        }, pct);
      } else if (r < 0.32) {
        actionName = 'themeToggle';
        await page.locator('#theme').click({ force: true });
      } else if (onMap) {
        const mr = rand();
        if (mr < 0.18) {
          actionName = 'canvasClick';
          const vp = page.viewportSize();
          const x = Math.round(vp.width * (0.25 + rand() * 0.5));
          const y = Math.round(vp.height * (0.28 + rand() * 0.45));
          detail = `${x},${y}`;
          await page.mouse.click(x, y);
        } else if (mr < 0.34) {
          actionName = 'orbitDrag';
          const vp = page.viewportSize();
          const x0 = Math.round(vp.width * 0.5);
          const y0 = Math.round(vp.height * 0.5);
          const dx = Math.round((rand() - 0.5) * 180);
          const dy = Math.round((rand() - 0.5) * 120);
          detail = `dx=${dx},dy=${dy}`;
          await page.mouse.move(x0, y0);
          await page.mouse.down();
          for (let k = 1; k <= 5; k++) {
            await page.mouse.move(x0 + (dx * k) / 5, y0 + (dy * k) / 5);
          }
          await page.mouse.up();
        } else if (mr < 0.46) {
          actionName = 'wheelZoom';
          const vp = page.viewportSize();
          const dy = Math.round((rand() - 0.5) * 420);
          detail = `dy=${dy}`;
          await page.mouse.move(vp.width / 2, vp.height / 2);
          await page.mouse.wheel(0, dy);
        } else if (mr < 0.6) {
          actionName = 'railRapidClick';
          const buttons = page.locator('#rail button');
          const n = await buttons.count();
          if (n > 0) {
            const bursts = 1 + Math.floor(rand() * 3);
            const picked = [];
            for (let b = 0; b < bursts; b++) {
              const idx = Math.floor(rand() * n);
              picked.push(idx);
              await buttons.nth(idx).evaluate((el) => el.click());
            }
            detail = `buttons=[${picked.join(',')}]`;
          }
        } else if (mr < 0.72) {
          actionName = 'layerScrub';
          const tune = page.locator('#tune');
          if (await tune.isVisible()) {
            await tune.click({ force: true });
            const slider = page.locator('#layer');
            if (await slider.isVisible()) {
              const maxAttr = await slider.getAttribute('max');
              const max = Number(maxAttr ?? 4);
              const val = Math.floor(rand() * (max + 1));
              detail = `layer=${val}`;
              await slider.fill(String(val));
            } else {
              detail = 'no-depth-slider';
            }
            await page.keyboard.press('Escape');
          }
        } else if (mr < 0.86) {
          actionName = 'searchType';
          const term = pick(rand, SEARCH_INPUTS);
          const submit = rand() < 0.5;
          detail = `${JSON.stringify(term)}${submit ? '+Enter' : '+Esc'}`;
          const q = page.locator('#q');
          await q.fill(term);
          await page.keyboard.press(submit ? 'Enter' : 'Escape');
        } else if (mr < 0.92) {
          actionName = 'urlMutate';
          const queries = [
            '/?m=gpt2&w=river&v=0.4,0.2,2.1',
            '/explore.html#m=llama-3.1-8b&w=queen&layer=0',
            '/?m=nonexistent&w=not_a_real_word&v=bad,1,2&layer=999',
            '/?vs=gpt2&w=bank',
          ];
          const target = pick(rand, queries);
          detail = target;
          contextLossesOnMap = 0;
          await page.goto(target, { waitUntil: 'domcontentloaded' });
          await waitRouteReady(page, ROUTES[0]);
          historyDepth++;
        } else if (mr < 0.96) {
          actionName = 'transientNetFailure';
          detail = 'inject-503-bin';
          let tripped = false;
          const faultHandler = async (route) => {
            const url = route.request().url();
            if (!tripped && /\.bin($|\?)/.test(url)) {
              tripped = true;
              detail = `503:${new URL(url).pathname}`;
              return route.fulfill({ status: 503, body: 'transient failure' });
            }
            return route.continue();
          };
          state.allowConsoleErrors = true;
          await page.route('**/*.bin', faultHandler);
          const buttons = page.locator('#rail button');
          const n = await buttons.count();
          if (n > 0) {
            await buttons.nth(Math.floor(rand() * n)).click({ force: true });
          }
          await page.locator('#q').fill('river');
          await page.keyboard.press('Enter');
          await page.waitForTimeout(120);
          await page.unroute('**/*.bin', faultHandler);
          state.allowConsoleErrors = false;
        } else if (contextLossesOnMap === 0) {
          actionName = 'loseWebGLContext';
          contextLossesOnMap = 1;
          await page.locator('#gl').evaluate((canvas) => {
            const gl = canvas.getContext('webgl2');
            gl?.getExtension('WEBGL_lose_context')?.loseContext();
          });
          await hasPaintedCanvas(page, 5000);
        } else {
          actionName = 'clearFocusEsc';
          await page.keyboard.press('Escape');
        }
      } else if (onJourney) {
        const jr = rand();
        if (jr < 0.5 && (await page.locator('#options button').count()) > 0) {
          actionName = 'journeyOption';
          const btns = page.locator('#options button');
          const n = await btns.count();
          const idx = Math.floor(rand() * n);
          detail = `option=${idx}`;
          await btns.nth(idx).click({ force: true });
        } else if (jr < 0.7 && (await page.locator('#hint').isVisible()) && (await page.locator('#hint').isEnabled())) {
          actionName = 'journeyHint';
          await page.locator('#hint').click({ force: true });
        } else if (jr < 0.85 && (await page.locator('#wheel').isVisible())) {
          actionName = 'journeyWheel';
          await page.locator('#wheel').press(rand() < 0.5 ? 'ArrowDown' : 'ArrowUp');
        } else if (await page.locator('#reset').isVisible()) {
          actionName = 'journeyReset';
          await page.locator('#reset').click({ force: true });
        }
      } else if (onCompare) {
        const cr = rand();
        const modalBtn = page.locator('#guess button');
        if ((await page.locator('#guess[open]').count()) > 0 && (await modalBtn.count()) > 0) {
          actionName = 'compareDialogBtn';
          await modalBtn.last().click({ force: true });
        } else if (cr < 0.5 && (await page.locator('#chart button').count()) > 0) {
          actionName = 'compareModelBtn';
          const btns = page.locator('#chart button');
          const idx = Math.floor(rand() * (await btns.count()));
          detail = `btn=${idx}`;
          await btns.nth(idx).click({ force: true });
        } else if (await page.locator('#anchor').isVisible()) {
          actionName = 'compareSearch';
          await page.locator('#anchor').click({ force: true });
          const searchInput = page.locator('#search input');
          if (await searchInput.isVisible()) {
            await searchInput.fill(pick(rand, ['river', 'moon', 'zzqq']));
          }
        }
      } else if (onLearnings) {
        const lr = rand();
        if (lr < 0.35 && (await page.locator('#words button').count()) > 0) {
          actionName = 'learningsWord';
          const btns = page.locator('#words button');
          const idx = Math.floor(rand() * (await btns.count()));
          detail = `word=${idx}`;
          await btns.nth(idx).click({ force: true });
        } else if (lr < 0.65 && (await page.locator('#scrub').isVisible())) {
          actionName = 'learningsScrub';
          const scrub = page.locator('#scrub');
          const max = Number((await scrub.getAttribute('max')) ?? 3);
          const val = Math.floor(rand() * (max + 1));
          detail = `scrub=${val}`;
          await scrub.fill(String(val));
        } else if (lr < 0.85 && (await page.locator('#threshold button').count()) > 0) {
          actionName = 'learningsThreshold';
          const btns = page.locator('#threshold button');
          await btns.nth(Math.floor(rand() * (await btns.count()))).click({ force: true });
        } else if (await page.locator('#investigate').isVisible()) {
          actionName = 'learningsInvestigate';
          await page.locator('#investigate').click({ force: true });
        }
      }

      bump(actionName);
      actionLog.push({ step, page: new URL(page.url()).pathname, action: actionName, detail });
      await page.waitForTimeout(30);

      const postPath = new URL(page.url()).pathname;
      const isMapNow = postPath === '/explore' || postPath === '/explore.html';
      const checkCanvas = isMapNow && contextLossesOnMap <= 1 && (await page.locator('body.ready').count()) > 0 && (await page.locator('#fail').isHidden());
      const violations = await collectInvariantViolations(page, state, { checkMapCanvas: checkCanvas });
      if (violations.length > 0) {
        console.error(`AGONY FUZZ FAILURE at seed=${seed} step=${step}/${steps}`);
        console.error(`Violations: ${violations.join(' ; ')}`);
        console.error(`Repro command: bun run test:agony -- --seed=${seed} --steps=${step}`);
        console.error('Action log (last 20):');
        for (const entry of actionLog.slice(-20)) {
          console.error(`  [${entry.step}] ${entry.page} -> ${entry.action}${entry.detail ? ` (${entry.detail})` : ''}`);
        }
        process.exitCode = 1;
        await context.close();
        return;
      }
    }

    const summary = [...counts.entries()].map(([k, v]) => `${k}=${v}`).join(', ');
    console.log(`Agony fuzz passed: seed=${seed}, steps=${steps}, violations=0 (${summary})`);
    await context.close();
  } finally {
    await browser.close();
    await server.close();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await runFuzz();
}
