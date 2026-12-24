import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { checkFormActions } from './form-actions.mjs';
import { checkHome } from './home-checks.mjs';
import { checkJourneyEvents } from './journey-events.mjs';
import { checkShareEvents } from './share-events.mjs';
import { prepare, sampleMap } from './ui-fixtures.mjs';
import { inspectUI } from './ui-policy.mjs';

const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const contrast = readFileSync(new URL('./rendered-contrast.js', import.meta.url), 'utf8');
const DIST_DIR = new URL('../dist', import.meta.url).pathname;
const notes = JSON.parse(readFileSync(new URL('../research-notes/notes.json', import.meta.url), 'utf8'));

function assertButterCards(cards, realData) {
  assert.equal(cards.length, 3, 'Expected 3 butter comparison cards');
  for (const [index, expectedTitle] of ['Baseline (no bonus)', 'Bonus every visit', 'First visit only'].entries()) {
    const card = cards[index];
    assert.equal(card.title, expectedTitle, `Unexpected rule card title at ${index}`);
    assert.ok(Number.isFinite(card.score), `${card.title}: non-finite score`);
    assert.ok(Number.isFinite(card.moves) && card.moves >= 0, `${card.title}: invalid moves`);
    assert.ok(card.pathCount >= 1, `${card.title}: empty path`);
  }
  if (realData) {
    assert.equal(cards[0].score, 8, 'Real data baseline score');
    assert.equal(cards[0].moves, 2, 'Real data baseline moves');
    assert.equal(cards[1].score, 13, 'Real data every-visit score');
    assert.equal(cards[1].moves, 6, 'Real data every-visit moves');
    assert.equal(cards[2].score, 11, 'Real data first-visit score');
    assert.equal(cards[2].moves, 2, 'Real data first-visit moves');
  }
}

async function analyzeCanvasPixels(page, pngBuffer) {
  const b64 = pngBuffer.toString('base64');
  return page.evaluate(async (rawB64) => {
    const res = await fetch(`data:image/png;base64,${rawB64}`);
    const bmp = await createImageBitmap(await res.blob());
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
    const cornerOffsets = [0, (width - 1) * 4, (height - 1) * width * 4, (width * height - 1) * 4];
    let bgR = 0;
    let bgG = 0;
    let bgB = 0;
    for (const o of cornerOffsets) {
      bgR += data[o];
      bgG += data[o + 1];
      bgB += data[o + 2];
    }
    bgR /= 4;
    bgG /= 4;
    bgB /= 4;
    let litPixels = 0;
    let sumY = 0;
    let upper = 0;
    let lower = 0;
    const midY = height / 2;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const diff = Math.abs(data[i] - bgR) + Math.abs(data[i + 1] - bgG) + Math.abs(data[i + 2] - bgB);
        if (diff > 36) {
          litPixels++;
          sumY += y + 0.5;
          if (y < midY) upper++;
          else lower++;
        }
      }
    }
    return {
      width,
      height,
      litPixels,
      centroidY: litPixels ? sumY / litPixels / height : 0,
      upperRatio: litPixels ? upper / litPixels : 0,
      lowerRatio: litPixels ? lower / litPixels : 0,
    };
  }, b64);
}

function assertCloudCentered(metrics, label) {
  assert.ok(metrics.litPixels > 50, `${label}: canvas is blank or has too few lit pixels (${metrics.litPixels})`);
  assert.ok(
    metrics.centroidY >= 0.3 && metrics.centroidY <= 0.7,
    `${label}: cloud centroidY=${metrics.centroidY.toFixed(3)} out of [0.30, 0.70] (top/bottom framing bug)`,
  );
  assert.ok(
    metrics.upperRatio >= 0.15 && metrics.lowerRatio >= 0.15,
    `${label}: cloud skewed vertically (upper=${metrics.upperRatio.toFixed(3)}, lower=${metrics.lowerRatio.toFixed(3)})`,
  );
}
const routes = [
  ['explore.html', 'body.ready'],
  ['journey.html?from=moon&to=ocean&m=mixtral-8x7b-v0.1', '#options button'],
  ['compare.html', '#chart button'],
  ['learnings.html', '#pair .tokens'],
  ['research-notes/', '.archive-entry'],
  ...notes.map(({ slug }) => [`research-notes/${slug}`, '.notes-body']),
];
const views = [
  [320, 568],
  [568, 320],
  [768, 1024],
  [390, 844],
  [1440, 900],
];

async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === 1)
        .map((a) => a.finished),
    );
  });
}

async function audit(page) {
  return page.evaluate(async () => {
    const result = await window.axe.run();
    return result.violations.filter((v) => ['critical', 'serious'].includes(v.impact)).map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)]);
  });
}

// Negative controls run in a disposable document so broken rules cannot silently go green.
async function verifyDetectors(context) {
  const page = await context.newPage();
  await page.setContent(`<meta name="viewport" content="user-scalable=no"><style>
    html, body { background:white; color:white; width:110vw }
    button { position:absolute; left:-1px; width:30px; height:30px; transition:all .4s ease-in, left .2s, transform .1s }
    aside { position:fixed; inset:0 }
    </style><header class="site-bar"><button id="bad">Open</button><button id="other">Close</button></header>
    <input id="tiny" type="text" style="font-size:12px"><p>Invisible</p><aside></aside>`);
  const { issues } = await page.evaluate(inspectUI);
  for (const rule of [
    'horizontal overflow',
    'zoom disabled',
    'incorrect navigation',
    'tiny: small mobile input',
    'bad: transition all',
    'bad: slow feedback on all',
    'bad: ease-in delays feedback',
    'bad: animates layout via left',
    'bad: motion with reduced motion',
    'bad: small target',
    'bad: clipped',
    'bad: obstructed',
    'other: overlaps bad',
  ])
    assert.ok(issues.includes(rule), `Failed to detect ${rule}`);
  await assert.rejects(page.evaluate(contrast), /text p#/);

  // Framing detector negative control: a cloud jammed into the top 15% of the viewport must fail.
  await page.setContent('<canvas id="bad-gl" width="200" height="400" style="width:200px;height:400px;display:block"></canvas>');
  await page.evaluate(() => {
    const c = document.querySelector('#bad-gl');
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#050609';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#93d9ff';
    ctx.fillRect(40, 10, 120, 45);
  });
  const topJammed = await analyzeCanvasPixels(page, await page.locator('#bad-gl').screenshot());
  assert.throws(() => assertCloudCentered(topJammed, 'negative control'), /centroidY|skewed vertically/);

  // Butter detector negative control: malformed/wrong reward numbers must fail.
  assert.throws(
    () =>
      assertButterCards(
        [
          { title: 'Baseline (no bonus)', score: Number.NaN, moves: 2, pathCount: 3 },
          { title: 'Bonus every visit', score: 13, moves: 6, pathCount: 7 },
          { title: 'First visit only', score: 11, moves: 2, pathCount: 3 },
        ],
        false,
      ),
    /non-finite score/,
  );
  assert.throws(
    () =>
      assertButterCards(
        [
          { title: 'Baseline (no bonus)', score: 8, moves: 2, pathCount: 3 },
          { title: 'Bonus every visit', score: 11, moves: 2, pathCount: 3 },
          { title: 'First visit only', score: 11, moves: 2, pathCount: 3 },
        ],
        true,
      ),
    /every-visit score/,
  );

  await page.close();
}

// Increasing the browser's default text size is different from zooming the viewport.
async function checkFinishActions(page) {
  const original = page.viewportSize();
  const actions = page.locator('#reset, #advance, .actions #next');
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    for (const size of [100, 125, 150, 200]) {
      const state = `${width}×${height} at ${size}% text`;
      const { overflow, boxes, nav } = await actions.evaluateAll((buttons, percent) => {
        document.documentElement.style.fontSize = `${percent}%`;
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          boxes: buttons.map((button) => button.getBoundingClientRect().toJSON()),
          nav: document.querySelector('.site-bar nav').getBoundingClientRect().toJSON(),
        };
      }, size);
      assert.equal(overflow, 0, state);
      assert.equal(boxes.length, 3, state);
      for (const [index, box] of boxes.entries()) {
        assert.ok(box.left >= 0 && box.right <= width && box.width >= 44 && box.height >= 44, state);
        assert.ok(box.bottom <= nav.top || box.top >= nav.bottom, `Navigation covers a finish action at ${state}`);
        const prev = boxes[index - 1];
        if (prev) assert.ok(box.top >= prev.bottom || box.left >= prev.right, state);
        if (size === 100) assert.ok(Math.abs(box.top - boxes[0].top) < 1, state);
      }
    }
  }
  await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
  await page.setViewportSize(original);
}

// A dense patch makes the old fixed-height placement overlap at large text sizes.
// Keep the same geometry with the synthetic CI vocabulary and the published data.
async function checkLabelOverlap(context) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  const { models } = JSON.parse(readFileSync('dist/data/models.json', 'utf8'));
  const vocab = JSON.parse(readFileSync('dist/data/words.json', 'utf8'));
  vocab.words = ['snow', 'bank', 'milk', 'ice', 'loan', 'cream', 'cold', 'river', 'white', 'blue', 'hot', 'sky', 'rain'];
  vocab.category.length = vocab.senses.length = vocab.words.length;
  const points = new Int16Array(vocab.words.length * 3);
  const rows = new Uint16Array(vocab.words.length * 10);
  for (let i = 0; i < vocab.words.length; i++) {
    points[i * 3] = i * 30;
    rows.set([3, 4, 5, 6, 7, 8, 9, 10, 11, 12], i * 10);
  }
  await page.route('**/data/words.json', (r) => r.fulfill({ json: vocab }));
  await page.route(`**/data/${models[0].file}`, (r) => r.fulfill({ body: Buffer.from(points.buffer) }));
  await page.route(`**/data/${models[0].nn}`, (r) => r.fulfill({ body: Buffer.from(rows.buffer) }));
  await page.goto('/explore.html?webgl');
  await page.locator('body.ready').waitFor();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  for (const word of vocab.words.slice(0, 3)) {
    await page.locator('#q').fill(word);
    const focus = page.locator('.label.focus.on').filter({ hasText: word });
    await focus.waitFor();
    await page.locator('.label.near.on:visible').first().waitFor();
    await settle(page);
    const covered = await focus.evaluate((el) => {
      const a = el.getBoundingClientRect();
      return [...document.querySelectorAll('.label.near.on')].some((label) => {
        const b = label.getBoundingClientRect();
        return getComputedStyle(label).visibility === 'visible' && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      });
    });
    assert.equal(covered, false, `A neighbour covers ${word} at double text size`);
  }
  await page.close();
}

async function checkMapRecovery(page) {
  const painted = () =>
    page.waitForFunction(() => {
      const image = document.createElement('canvas').getContext('2d');
      image.drawImage(document.querySelector('#gl'), 0, 0, 300, 150);
      return image.getImageData(0, 0, 300, 150).data.some((value, i) => i % 4 === 3 && value > 0);
    });
  const loseContext = () => page.locator('#gl').evaluate((canvas) => canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  const second = page.locator('#rail button').nth(1);
  await second.press('Enter');
  await page.locator('#rail button:nth-of-type(2)[aria-current]').waitFor();
  await painted();
  await loseContext();
  await painted();
  await loseContext();
  const reload = page.getByRole('alert').filter({ hasText: 'Reload the page' });
  await reload.waitFor();
  await page.setViewportSize({ width: 568, height: 320 });
  await settle(page);
  assert.ok(await reload.isVisible());
}

async function checkIntroAndPure(context) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(30000);
  await page.goto('/explore.html', { waitUntil: 'domcontentloaded' });
  await page.locator('body.ready').waitFor();
  await page.locator('#hook.on').waitFor();
  await page.locator('#word.on .share:enabled').waitFor();
  await page.evaluate(axeSource);

  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark']) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme) await page.locator('#theme').click();
      await settle(page);
      const state = `bare / ${width}x${height} ${theme}`;
      const result = await page.evaluate(inspectUI);
      assert.deepEqual(result.issues, [], `${state} ${result.issues.join(', ')}`);
      const totals = await page.evaluate(contrast);
      assert.ok(totals.text && totals.boundary, `${state} incomplete contrast checks`);
      const findings = await audit(page);
      assert.deepEqual(findings, [], `${state} accessibility findings ${JSON.stringify(findings)}`);
      const overlap = await page.evaluate(() => {
        const box = (s) => {
          const el = document.querySelector(s);
          if (!el?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 ? r : null;
        };
        const hit = (a, b) =>
          a && b && Math.min(a.right, b.right) > Math.max(a.left, b.left) + 0.5 && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 0.5;
        const hook = box('#hook');
        const word = box('#word');
        const rail = box('.models');
        const map = box('#map');
        const nav = box('.site-bar');
        const pure = box('#pure-toggle');
        const hookX = box('#hook .x');
        const share = box('#word .share');
        if (!hook || !word || !pure || !hookX || !share) return 'missing element';
        if (hookX.width < 44 || hookX.height < 44) return 'small hook close target';
        if (share.height < 44 || pure.height < 44 || pure.width < 44) return 'small action target';
        for (const [name, other] of [
          ['word', word],
          ['models', rail],
          ['map', map],
          ['nav', nav],
          ['pure-toggle', pure],
        ]) {
          if (hit(hook, other)) return `hook overlaps ${name}`;
        }
        return null;
      });
      assert.equal(overlap, null, `${state}: ${overlap}`);
    }
  }

  // Morph CTA switches model, dismisses #hook, and marks new neighbours with text badges & ranks.
  await page.locator('#hook-morph').click();
  await page.locator('#hook.on').waitFor({ state: 'hidden' });
  await page.locator('#word li button.mark .tag').first().waitFor();
  const cardCheck = await page.evaluate(() => ({
    ranks: document.querySelectorAll('#word li button .rk').length,
    tag: document.querySelector('#word li button.mark .tag')?.textContent,
    caption: document.querySelector('#map .cap')?.textContent ?? '',
  }));
  assert.equal(cardCheck.ranks, 10);
  assert.equal(cardCheck.tag, 'new');
  assert.match(cardCheck.caption, /models · closer = more alike/);

  // Pure cloud toggle -> #pure-exit round-trip + centered WebGL cloud across desktop and portrait mobile.
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await page.locator('#pure-toggle').click();
    await page.locator('body.pure').waitFor();
    await page.locator('#pure-exit').waitFor();
    await page.waitForTimeout(800);
    await settle(page);
    const pureOk = await page.evaluate(() => {
      const exit = document.querySelector('#pure-exit').getBoundingClientRect();
      const wordVisible = document.querySelector('#word').checkVisibility({ opacityProperty: true, visibilityProperty: true });
      return exit.width >= 44 && exit.height >= 44 && !wordVisible && exit.bottom <= innerHeight;
    });
    assert.ok(pureOk, `Pure cloud ${width}x${height} failed to hide controls or render reachable exit`);
    const cloudMetrics = await analyzeCanvasPixels(page, await page.locator('#gl').screenshot());
    assertCloudCentered(cloudMetrics, `Pure cloud desktop-context ${width}x${height}`);
    const pureTotals = await page.evaluate(contrast);
    assert.ok(pureTotals.text && pureTotals.boundary);
    await page.locator('#pure-exit').click();
    await page.locator('body.pure').waitFor({ state: 'detached' });
  }

  // Escape dismisses #hook on fresh bare / load, and replay URLs bypass #hook.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/explore.html', { waitUntil: 'domcontentloaded' });
  await page.locator('#hook.on').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#hook.on').waitFor({ state: 'hidden' });

  await page.goto('/explore.html?w=sicily', { waitUntil: 'domcontentloaded' });
  await page.locator('#word.on').waitFor();
  assert.equal(await page.locator('#hook.on').count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkPureTouch(context) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(30000);
  await page.goto('/explore.html', { waitUntil: 'domcontentloaded' });
  await page.locator('body.ready').waitFor();
  await page.locator('#hook.on').waitFor();
  for (const [width, height] of [
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await page.locator('#hook-pure').tap();
    await page.locator('body.pure').waitFor();
    await page.locator('#pure-exit').waitFor();
    await page.waitForTimeout(800);
    await settle(page);
    const metrics = await analyzeCanvasPixels(page, await page.locator('#gl').screenshot());
    assertCloudCentered(metrics, `Pure cloud touch ${width}x${height}`);
    await page.locator('#pure-exit').tap();
    await page.locator('body.pure').waitFor({ state: 'detached' });
    await page.goto('/explore.html', { waitUntil: 'domcontentloaded' });
    await page.locator('body.ready').waitFor();
  }
  assert.deepEqual(errors, []);
  await page.close();
}

// People share links to the word explorer from when it opened at the home address. They must land on its own page unchanged.
async function checkOldLinks(context) {
  const page = await context.newPage();
  for (const link of ['?m=gpt2&w=sicily', '#m=gpt2&vs=phi-2', '?webgl#w=moon', '?utm_source=a#layer=0', '#v=1.00,0.50,2.00']) {
    await page.goto('about:blank');
    await page.goto(`/${link}`, { waitUntil: 'commit' });
    await page.waitForURL((url) => url.pathname === '/explore');
    await page.locator('body.ready').waitFor();
    if (link.includes('w=')) assert.match(page.url(), /[?&#]w=(sicily|moon)/, `${link} lost its word`);
  }
  for (const link of ['', '#maps', '#play', '#note-2', '?utm_source=a']) {
    await page.goto('about:blank');
    await page.goto(`/${link}`, { waitUntil: 'load' });
    assert.equal(new URL(page.url()).pathname, '/', `${link} should stay on the home page`);
  }
  await page.close();
}

function discoverSeoRoutes() {
  const seoRoutes = ['/models/', '/words/'];
  const modelsDir = join(DIST_DIR, 'models');
  if (existsSync(modelsDir)) {
    const firstModel = readdirSync(modelsDir, { withFileTypes: true }).find((e) => e.isDirectory())?.name;
    if (firstModel) seoRoutes.push(`/models/${firstModel}/`);
  }
  for (const optional of [
    ['models/qwen2.5-72b/index.html', '/models/qwen2.5-72b/'],
    ['words/sicily/index.html', '/words/sicily/'],
    ['compare/deepseek-r1-distill-llama-70b-vs-gemma-3-27b-pt/index.html', '/compare/deepseek-r1-distill-llama-70b-vs-gemma-3-27b-pt/'],
  ]) {
    if (existsSync(join(DIST_DIR, optional[0])) && !seoRoutes.includes(optional[1])) seoRoutes.push(optional[1]);
  }
  return seoRoutes;
}

async function checkSeoRoutes(context) {
  const seoRoutes = discoverSeoRoutes();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.setDefaultTimeout(30000);
  for (const route of seoRoutes) {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      for (const scheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: scheme });
        await settle(page);
        const state = `${route} ${width}x${height} ${scheme}`;
        const layout = await page.evaluate(() => {
          const overflow = Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) - innerWidth;
          const badTargets = [...document.querySelectorAll('nav.top-nav a, .btn, ul.chips li a')]
            .filter((el) => el.getClientRects().length)
            .map((el) => ({ text: el.textContent?.trim(), r: el.getBoundingClientRect().toJSON() }))
            .filter(({ r }) => r.height < 44 || r.left < 0 || r.right > innerWidth + 1);
          return { overflow, badTargets };
        });
        assert.ok(layout.overflow <= 1, `${state}: horizontal overflow ${layout.overflow}px`);
        assert.deepEqual(layout.badTargets, [], `${state}: target size or clipping issue`);
        const totals = await page.evaluate(contrast);
        assert.ok(totals.text > 0, `${state}: contrast check did not measure text`);
      }
    }
  }
  assert.deepEqual(errors, []);
  await page.close();
}

async function exercise(page, path) {
  if (path.startsWith('research-notes')) {
    const images = await page.locator('main img').evaluateAll(async (els) => {
      // Lazy figures farther down a long note need to be requested before decoding.
      for (const image of els) image.loading = 'eager';
      await Promise.all(els.map((image) => image.decode()));
      return els.map((image) => image.naturalWidth);
    });
    assert.ok(images.every((width) => width === 1600));
    if (path.endsWith('/')) {
      assert.equal(images.length, notes.length);
      const ordered = [...notes].sort((a, b) => b.date.localeCompare(a.date) || Number(b.number) - Number(a.number));
      assert.deepEqual(
        await page.locator('.archive-link').evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
        ordered.map(({ slug }) => `/research-notes/${slug}`),
      );
      await page.getByRole('link', { name: `Read research note ${ordered[0].number}` }).click();
      await page.locator('.notes-body').waitFor();
      assert.equal(new URL(page.url()).pathname, `/research-notes/${ordered[0].slug}`);
    } else {
      const note = notes.find(({ slug }) => path === `research-notes/${slug}`);
      assert.ok(note);
      assert.equal(images.length, note.figures.length);
    }
    await page.getByRole('link', { name: 'Glossary' }).click();
    assert.equal(new URL(page.url()).hash, '#glossary');
    await page.getByRole('heading', { name: 'Glossary' }).waitFor();
    await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Research notes' }).click();
    await page.locator('.archive-entry').first().waitFor();
    await page.getByRole('link', { name: 'Map', exact: true }).click();
    await page.locator('body.ready').waitFor();
    return;
  }
  if (!path.startsWith('explore')) {
    const map = page.getByRole('link', { name: 'Map', exact: true });
    const destination = new URL(await map.getAttribute('href'), page.url());
    assert.equal(destination.pathname, '/explore');
    const current = new URL(page.url());
    const selection = path.startsWith('compare') ? new URLSearchParams(current.hash.slice(1)) : current.searchParams;
    if (path.startsWith('compare')) {
      assert.equal(current.search, '');
      assert.ok(selection.get('m'));
    }
    assert.equal(destination.searchParams.get('m'), selection.get('m'));
    assert.ok(!destination.searchParams.has('w') && !destination.searchParams.has('vs'), `Map tab should open the overview: ${destination}`);
  }
  if (path.startsWith('explore')) {
    await page.locator('#q').fill('zzqqzz');
    await page.keyboard.press('Enter');
    await page.locator('#miss-note').waitFor();
    const viewport = page.viewportSize();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      const rail = await page.locator('#rail').boundingBox();
      const note = await page.locator('#miss-note').boundingBox();
      assert.ok(note.y >= rail.y + rail.height, `Search feedback overlaps the model picker at ${width}px, 200%`);
    }
    await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
    await page.setViewportSize(viewport);
    await page.locator('#q').fill('');
    await page.locator('#miss-note').waitFor({ state: 'hidden' });
  } else if (path.startsWith('journey')) {
    const positions = () =>
      page.locator('#wheel,#hub,#options button:first-child').evaluateAll((els) =>
        els.map((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return [x, y, width, height];
        }),
      );
    assert(await page.locator('#rank').evaluate((button) => button.hidden), 'static build exposed the local score service');
    const before = await positions();
    assert.equal(before.length, 3);
    await page.locator('#wheel').press('ArrowDown');
    await page.waitForURL('**&mix=1');
    await settle(page);
    assert.deepEqual(await positions(), before, 'model change shifted the board');
    const next = page.getByRole('link', { name: 'Next pair', exact: true });
    const destination = await next.getAttribute('href');
    for (let hop = 0; hop < 4 && (await page.locator('#board').isVisible()); hop++) {
      if (await page.locator('#hint').isEnabled()) await page.locator('#hint').press('Enter');
      await page.locator('#options .goal, #options .suggested').first().press('Enter');
    }
    await page.locator('#advance + #next').waitFor();
    if (page.viewportSize().width < 1000) await checkFinishActions(page);
    await page.locator('#advance').press('Tab');
    assert.ok(await next.evaluate((el) => document.activeElement === el));
    assert.equal(await next.getAttribute('href'), destination);
    await page.locator('#reset').press('Enter');
    await page.locator('.pairs #next').waitFor();
    assert.equal(await next.getAttribute('href'), destination);
  } else if (path.startsWith('compare')) {
    const option = page.locator('#chart button[aria-pressed=false]').first();
    const id = await option.getAttribute('data-id');
    await option.press('Enter');
    await page.locator(`#chart [data-id="${id}"][aria-pressed=true]`).first().waitFor();
  } else {
    await page.locator('#investigate').press('Space');
    await page.locator('#study').waitFor();
    await page.locator('#investigate').press('Space');
    await page.locator('#study').waitFor({ state: 'hidden' });
  }
}

async function check(context, path, ready, sizes, touch, baseURL) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(30000);
  console.log(path, touch ? 'touch' : 'mouse');
  if (path.startsWith('explore') && !process.argv.includes('--full-map')) await sampleMap(page, baseURL);
  const recover = touch && path.startsWith('explore');
  await page.goto(`/${path}${recover ? '?webgl' : ''}`, { waitUntil: 'domcontentloaded' });
  await page.locator(ready).first().waitFor();
  await page.evaluate(axeSource);
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    if (path.startsWith('journey')) {
      for (const selector of ['#instruction', '#options button', '#wheel']) {
        const visible = await page.locator(selector).evaluateAll(
          (els) =>
            els.length > 0 &&
            els.every((el) => {
              const box = el.getBoundingClientRect();
              return box.height > 0 && box.top >= 0 && box.bottom <= innerHeight;
            }),
        );
        if (!visible) console.warn(`Journey opening at ${width}×${height} hides part of ${selector}`);
      }
    }
    let baseline;
    const act = (selector) => (touch ? page.locator(selector).tap() : page.locator(selector).click());
    for (const theme of ['light', 'dark']) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme) await act('#theme');
      await settle(page);
      assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
      await page.locator('#theme').focus();
      await page.keyboard.press('Tab');
      assert.ok(await page.locator('.source-link').evaluate((el) => el.matches(':focus-visible') && parseFloat(getComputedStyle(el).outlineWidth) > 0));
      const state = `${path} ${width}x${height} ${theme}`;
      const result = await page.evaluate(inspectUI);
      assert.deepEqual(result.issues, [], `${state} ${result.issues.join(', ')}`);
      if (path.startsWith('research-notes/')) {
        const brokenWords = await page.locator('.notes-body th, .notes-body td').evaluateAll((cells) => {
          const broken = [];
          for (const cell of cells) {
            const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
              const node = walker.currentNode;
              for (const match of node.textContent.matchAll(/[\p{L}\p{N}]+/gu)) {
                const word = document.createRange();
                word.setStart(node, match.index);
                word.setEnd(node, match.index + match[0].length);
                const lines = new Set([...word.getClientRects()].map((rect) => Math.round(rect.top)));
                if (lines.size > 1) broken.push(match[0]);
              }
            }
          }
          return broken;
        });
        assert.deepEqual(brokenWords, [], `${state} research table words split across lines`);
      }
      if (await page.locator('#site-menu').isVisible()) {
        await page.locator('#site-menu').press('Enter');
        await settle(page);
        assert.deepEqual((await page.evaluate(inspectUI)).issues, [], `${state} open navigation menu`);
        await page.keyboard.press('Tab');
        assert.ok(await page.getByRole('link', { name: 'Map', exact: true }).evaluate((el) => el === document.activeElement));
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#site-menu').getAttribute('aria-expanded'), 'false');
        assert.ok(await page.locator('#site-menu').evaluate((el) => document.activeElement === el));
        await page.locator('#theme').focus();
        await page.keyboard.press('Tab');
      }
      baseline ??= result.layout;
      assert.deepEqual(result.layout, baseline, `${state} theme change shifted header`);
      const totals = await page.evaluate(contrast);
      assert.ok(totals.focus && totals.icon && totals.boundary, `${state} incomplete contrast checks`);
      if (width === 320 || width === 1440) {
        const findings = await audit(page);
        assert.deepEqual(findings, [], `${state} accessibility findings ${JSON.stringify(findings)}`);
      }
    }
    if ((width === 390 || width === 1440) && (path.startsWith('explore') || path.startsWith('journey'))) {
      const [trigger, overlay] = path.startsWith('explore') ? ['#about', '#about-map:popover-open'] : ['#help', '#rules[open]'];
      await act(trigger);
      await page.locator(overlay).waitFor();
      await page.keyboard.press('Escape');
      await page.locator(overlay).waitFor({ state: 'hidden' });
      assert.ok(await page.locator(trigger).evaluate((el) => el === document.activeElement));
    }
  }
  await exercise(page, path);
  if (recover) await checkMapRecovery(page);
  assert.deepEqual(errors, []);
  await page.close();
}

async function readButterCards(page) {
  return page.locator('#butter-cards .butter-card').evaluateAll((els) =>
    els.map((el) => {
      const title = el.querySelector('h3')?.textContent?.trim() ?? '';
      const dds = [...el.querySelectorAll('dd')].map((d) => d.textContent?.trim() ?? '');
      const score = Number.parseFloat(dds[0] ?? '');
      const moves = Number.parseFloat(dds[1] ?? '');
      const pathCount = el.querySelectorAll('.butter-path li').length;
      return { title, score, moves, pathCount };
    }),
  );
}

async function checkWave3BStories(context, touch) {
  const { models } = JSON.parse(readFileSync('dist/data/models.json', 'utf8'));
  const hasRealData = !models.every((m) => m.nn.startsWith('fake/'));
  const { version } = JSON.parse(readFileSync('dist/research/index.json', 'utf8'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(30000);
  const act = (selector) => (touch ? page.locator(selector).tap() : page.locator(selector).click());
  const checkSizes = touch
    ? [
        [320, 568],
        [390, 844],
      ]
    : [[1440, 900]];

  await page.goto('/learnings.html', { waitUntil: 'domcontentloaded' });
  await page.locator('#pair .tokens').first().waitFor();
  await page.evaluate(axeSource);

  if (await page.locator('#sicily-story').isVisible()) {
    await act('[data-pick="sickly"]');
    await page.locator('#sicily-reveal').waitFor();
    const fwdCards = await page.locator('#sicily-cards').textContent();
    assert.match(fwdCards ?? '', /#1 sickly · #2 sicilian/);
    assert.match(fwdCards ?? '', /#1 sicilian · sickly outside top 10/);
    const fwdTally = await page.locator('#sicily-tally').textContent();
    assert.match(fwdTally ?? '', /28 models/);
    assert.match(fwdTally ?? '', /gpt2/);

    await act('#sicily-reverse');
    await page.locator('#sicily-reverse[aria-pressed="true"]').waitFor();
    const revCards = await page.locator('#sicily-cards').textContent();
    assert.match(revCards ?? '', /sicilian → sicily outside top 10 · sickly → sicily #2/);
    assert.match(revCards ?? '', /sicilian → sicily #1 · sickly → sicily outside top 10/);
    await act('#sicily-all summary');
    await page.locator('#sicily-all[open]').waitFor();
  }

  await act('#butter-run');
  await page.locator('#butter-results').waitFor();
  assertButterCards(await readButterCards(page), hasRealData);
  assert.equal(await page.locator('#butter-trace .butter-trace-row').count(), 3);

  for (const [width, height] of checkSizes) {
    await page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark']) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme) await act('#theme');
      await settle(page);
      const state = `wave3b ${width}x${height} ${theme}`;
      const result = await page.evaluate(inspectUI);
      assert.deepEqual(result.issues, [], `${state} ${result.issues.join(', ')}`);
      const totals = await page.evaluate(contrast);
      assert.ok(totals.text && totals.boundary, `${state} incomplete contrast checks`);
      const findings = await audit(page);
      assert.deepEqual(findings, [], `${state} accessibility findings ${JSON.stringify(findings)}`);
    }
    if (width === 320 || width === 390) {
      const overflow200 = await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
        const diff = Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) - innerWidth;
        document.documentElement.style.removeProperty('font-size');
        return diff;
      });
      assert.ok(overflow200 <= 1, `wave3b ${width}x${height} at 200% text overflowed by ${overflow200}px`);
    }
  }

  // Hash replay for Butter story (fresh document load)
  await page.goto('about:blank');
  await page.goto(`/learnings.html#story=butter&pair=seed-forest&bonus=3&cap=every&seed=2&version=${version}`, {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('#butter-results').waitFor();
  assert.equal(await page.locator('#butter-pairs [data-pair="seed-forest"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#butter-seeds [data-seed="2"]').getAttribute('aria-pressed'), 'true');
  assertButterCards(await readButterCards(page), hasRealData);
  if (hasRealData) {
    const everyRoute = await page.locator('#butter-cards [data-rule="every"] .butter-path').textContent();
    assert.match(everyRoute ?? '', /seed/);
    assert.match(everyRoute ?? '', /forest/);
  }

  assert.deepEqual(errors, []);
  await page.close();
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const baseURL = `http://127.0.0.1:${server.httpServer.address().port}`;
    // Every page loads the init file and no Google tag; the init file adds the tag on the production site only. The context below aborts all outside requests.
    for (const path of ['', ...routes.map(([p]) => p), ...discoverSeoRoutes()]) {
      const html = await (await fetch(`${baseURL}/${path.replace(/^\//, '').split('?')[0]}`)).text();
      assert.match(html, /<script src="\/ga\.js"><\/script>/, `${path} lacks the analytics init file`);
      assert.doesNotMatch(html, /googletagmanager/, `${path} requests the Google tag outside the init file`);
    }
    assert.match(await (await fetch(`${baseURL}/ga.js`)).text(), /G-R48SCN885F/);
    for (const touch of [true, false]) {
      const sizes = views.filter(([width]) => (touch ? width < 1000 : width >= 1000));
      const context = await browser.newContext({
        baseURL,
        viewport: { width: sizes[0][0], height: sizes[0][1] },
        hasTouch: touch,
        reducedMotion: touch ? 'reduce' : 'no-preference',
        colorScheme: 'light',
      });
      await context.route('**/*', (route) => (new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort()));
      if (touch) await verifyDetectors(context);
      await prepare(context);
      if (touch) {
        await checkLabelOverlap(context);
        await checkPureTouch(context);
      }
      await checkHome(context, { touch, realData: !JSON.parse(readFileSync('dist/data/models.json', 'utf8')).models.every((m) => m.nn.startsWith('fake/')) });
      if (!touch) {
        await checkOldLinks(context);
        await checkIntroAndPure(context);
        await checkSeoRoutes(context);
      }
      for (const [path, ready] of routes) await check(context, path, ready, sizes, touch, baseURL);
      await checkWave3BStories(context, touch);
      if (!touch) {
        await checkJourneyEvents(context);
        await checkShareEvents(context);
        await checkFormActions(context);
      }
      await context.close();
    }
    console.log(`Passed ${routes.length * views.length * 2} UI states, keyboard and pointer flows, and negative controls`);
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
