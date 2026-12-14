import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { inspectUI } from './ui-policy.mjs';

const baseURL = process.env.BASE_URL || 'http://127.0.0.1:14793';
const read = (name) => readFileSync(name, 'utf8');
const contrast = read('test/rendered-contrast.js');
const axe = read(createRequire(import.meta.url).resolve('axe-core/axe.min.js'));
const data = JSON.parse(read('dist/trail-data.json'));
const { words, version } = JSON.parse(read('public/research/index.json'));
const raw = JSON.parse(read('public/data/models.json')).models;
assert.equal(data.edition, version);
assert.equal(data.models.length, 28);
for (const [i, model] of data.models.entries()) {
  const rows = readFileSync('public/data/' + raw[i].nn);
  assert.equal(model.id, raw[i].id);
  for (const [word, row] of Object.entries(model.rows)) {
    assert.deepEqual(
      row,
      Array.from({ length: 10 }, (_, j) => words[rows.readUInt16LE(words.indexOf(word) * 20 + j * 2)]),
    );
  }
}
const issues = new Set();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const views = [
  [320, 568],
  [390, 844],
  [568, 320],
  [768, 1024],
  [1024, 768],
  [1440, 900],
];
const routes = ['/', '/journey.html', '/experiments.html', '/compare.html', '/learnings.html'];
const headers = new Map();
let count = 0;
async function open(width, height, colorScheme = 'light', reducedMotion = 'reduce') {
  const p = await browser.newPage({ baseURL, viewport: { width, height }, hasTouch: width < 800, colorScheme, reducedMotion });
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => issues.add(e.message));
  await p.goto('/?trail=home');
  await p.waitForSelector('.pin');
  return p;
}
const select = (key) => {
  const [a, b] = key.split('.');
  return '[data-key="' + a + '"]' + (b ? '[data-w="' + b + '"]' : '');
};
const click = (p, key) => p.locator(select(key)).first().click();
async function layout(width, height, theme) {
  const p = await open(width, height, theme);
  for (const action of [
    'start',
    'nextMap',
    'pick.house',
    'pick.kitchen',
    'experiment',
    'no',
    'compare',
    'learn',
    'detour',
    'pick.household',
  ]) {
    if (action !== 'start') await click(p, action);
    if (action === 'pick.household') await p.waitForSelector('.pin');
    await p.evaluate(async () => {
      scrollTo(0, 0);
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    const note = (x) => issues.add(action + ' ' + x);
    const result = await p.evaluate(inspectUI);
    for (const issue of result.issues) note(issue);
    const position = width + '/' + action;
    if (theme === 'light') headers.set(position, result.layout);
    else assert.deepEqual(result.layout, headers.get(position));
    for (const pin of await p.locator('.pin').all()) {
      if (
        !(await pin.evaluate((el) => {
          const b = el.getBoundingClientRect();
          return b.width >= 44 && b.height >= 44 && document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === el;
        }))
      )
        note('Unreachable pin at ' + width);
    }
    try {
      await p.evaluate(contrast);
    } catch (e) {
      note(e.message.split('\n')[0]);
    }
    if (width === 390 || width === 1440) {
      if (action === 'start') await p.evaluate(axe);
      const violations = await p.evaluate(async () =>
        (await axe.run()).violations
          .filter((v) => ['serious', 'critical'].includes(v.impact))
          .map((v) => v.id + ' ' + v.nodes.map((n) => n.target)),
      );
      for (const v of violations) note(v);
    }
    count++;
  }
  console.log(width, theme, issues.size, 'unique issues', Array.from(issues).slice(-6));
  await p.close();
}
try {
  if (!process.argv.includes('--journey-only')) {
    for (const [w, h] of views) for (const theme of ['light', 'dark']) await layout(w, h, theme);
  }
  if (!process.argv.includes('--layout-only')) await exercise();
  assert.deepEqual([...issues], []);
  console.log('Passed', count, 'layout states. Home ranks agree with original neighbour files.');
} finally {
  await browser.close();
}

async function exercise() {
  const p = await open(390, 844);
  const query = () => new URL(p.url()).searchParams;
  const tap = (key) => p.locator(select(key)).first().tap();
  const state = async (step, from, to) => {
    await p.locator(`#trail[data-step="${step}"][data-from="${from}"][data-to="${to}"]`).waitFor({ state: 'attached' });
    const q = query();
    assert.deepEqual(
      ['step', 'from', 'to', 'm', 'layer', 'edition'].map((k) => q.get(k)),
      [step, from, to, data.models[data.phi].id, String(data.models[data.phi].layer), data.edition],
    );
    assert.equal(await p.locator('.site-bar nav [aria-current="page"]').count(), 1);
  };
  await tap('turn');
  await tap('wide');
  await p.locator('.pin.home').tap();
  assert.equal(await p.locator('.neighbours li').count(), 10);
  await p.keyboard.press('Escape');
  for (const action of ['nextMap', 'pick.homes', 'pick.house', 'pick.kitchen']) await tap(action);
  const ribbon = () => p.locator('#ribbon canvas').evaluate((canvas) => canvas.toDataURL());
  const outward = await ribbon();
  await tap('experiment');
  await tap('no');
  assert.ok((await ribbon()) !== outward, 'the failed return should break the ribbon');
  await p.locator('.site-bar nav a').nth(1).tap();
  assert.ok((await ribbon()) === outward, 'Journey should still show the successful outward trip');
  await p.locator('.site-bar nav a').nth(2).tap();
  await tap('compare');
  await state('stuck', 'house', 'home');
  assert.match(await p.locator('.comparison').innerText(), /outside ten/i);
  assert.match(await p.locator('.comparison').innerText(), /home · #4/i);
  await tap('flip');
  await state('stuck', 'home', 'house');
  assert.match(await p.locator('.comparison').innerText(), /house · #2/i);
  await p.locator('#against').selectOption('2');
  const flipped = p.url();
  await tap('overview');
  await p.locator('#trailMenu a.primary').tap();
  await p.waitForSelector('#reverse-selected[href]');
  await p.reload();
  await p.waitForSelector('#reverse-selected[href]');
  await p.getByLabel('Home Investigation', { exact: true }).tap();
  await state('stuck', 'home', 'house');
  assert.equal(p.url(), flipped);
  await p.locator('.site-bar nav a').nth(1).tap();
  const journey = p.url();
  await tap('overview');
  await p.locator('#trailMenu a.primary').tap();
  await p.waitForSelector('#options button');
  const models = query().get('play');
  assert.ok(models);
  await p.locator('#wheel').press('ArrowDown');
  await p.waitForURL((url) => url.searchParams.get('mix') === '1');
  for (const mixed of [true, false]) {
    if (!mixed) {
      await p.locator('#today').tap();
      await p.waitForURL((url) => !url.searchParams.has('mix'));
    }
    await p.reload();
    await p.waitForSelector('#options button');
    assert.equal(query().has('mix'), mixed);
    assert.equal(query().get('backTrail'), '1');
    assert.equal(query().get('play'), models);
    assert.equal(await p.getByLabel('Home Investigation', { exact: true }).evaluate((a) => a.href), journey);
  }
  await p.setViewportSize({ width: 568, height: 320 });
  await p.getByLabel('Home Investigation', { exact: true }).tap();
  await state('stuck', 'home', 'house');
  assert.equal(p.url(), journey);
  await p.setViewportSize({ width: 390, height: 844 });
  for (const i of [0, 1, 2, 4, 3]) {
    await p.locator('.site-bar nav a').nth(i).tap();
    assert.equal(new URL(p.url()).pathname, routes[i]);
    await p.reload();
    await state('stuck', 'home', 'house');
    assert.equal(new URL(p.url()).search, new URL(flipped).search);
  }
  await tap('flip');
  await tap('learn');
  await p.locator('#range').press('Home');
  assert.equal(query().get('limit'), '8');
  assert.equal(
    await p.locator('.lights').first().locator('.on').count(),
    data.models.filter((m) => m.rows.house.slice(0, 8).includes('home')).length,
  );
  await tap('all');
  assert.equal(await p.locator('tbody tr').count(), 28);
  await p.keyboard.press('Escape');
  await tap('detour');
  assert.equal(await p.locator('.choices button').count(), 8);
  await tap('widen');
  assert.equal(await p.locator('.choices button').count(), 9);
  await tap('pick.household');
  await state('done', 'household', 'home');
  await p.waitForSelector('.pin');
  await p.locator('.primary[data-key=share]').tap();
  const url = await p.locator('#linkValue').inputValue();
  assert.equal(url, p.url());
  await p.keyboard.press('Escape');
  await p.goBack();
  await state('detour', 'kitchen', 'household');
  await p.goForward();
  await state('done', 'household', 'home');
  await p.close();

  const fresh = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 } });
  fresh.setDefaultTimeout(10000);
  fresh.on('pageerror', (e) => issues.add(e.message));
  await fresh.goto(url);
  await fresh.waitForSelector('.pin');
  assert.equal(await fresh.locator('.sentence').innerText(), 'home → house → kitchen → household → home');
  await fresh.locator(select('overview')).press('Enter');
  await fresh.locator('#trailMenu a.primary').click();
  await fresh.locator('[aria-label="Home Investigation"]').click();
  await fresh.waitForSelector('.pin');
  assert.equal(fresh.url(), url);
  await fresh.locator(select('overview')).press('Enter');
  await fresh.locator(select('reset')).press('Enter');
  await fresh.locator(select('confirmReset')).press('Enter');
  await fresh.locator('#trail[data-step=start]').waitFor();
  const press = (key) => fresh.locator(select(key)).first().press('Enter');
  for (const key of ['nextMap', 'pick.household', 'pick.kitchen', 'experiment', 'yes']) await press(key);
  await fresh.waitForSelector('#trail[data-step=clear]');
  await press('retry');
  const grip = await fresh.locator('#ribbon .grip').boundingBox();
  await fresh.mouse.move(grip.x + 5, grip.y + 10);
  await fresh.mouse.down();
  await fresh.mouse.move(grip.x - 77, grip.y + 10, { steps: 8 });
  await fresh.mouse.up();
  await fresh.waitForSelector('#trail[data-step=clear]');
  assert.equal(new URL(fresh.url()).searchParams.has('guess'), false);
  await press('retry');
  await press('no');
  await press('compare');
  await press('learn');
  await fresh.locator('#range').press('Home');
  assert.equal(new URL(fresh.url()).searchParams.has('guess'), false);
  await fresh.locator('.site-bar nav a').nth(2).click();
  assert.doesNotMatch(await fresh.locator('.trail-copy').innerText(), /You called it/);
  await press('retry');
  await press('no');
  assert.match(await fresh.locator('.trail-copy').innerText(), /You called it/);
  await press('compare');
  await press('learn');
  for (const limit of [8, 9]) {
    if (limit === 9) await fresh.locator('#range').press('ArrowRight');
    await fresh.reload();
    await fresh.waitForSelector('#range');
    const q = new URL(fresh.url()).searchParams;
    assert.deepEqual([q.get('from'), q.get('to'), q.get('limit')], ['kitchen', 'household', String(limit)]);
    assert.match(await fresh.locator('.trail-copy').innerText(), limit === 8 ? /0 of 28/ : /1 of 28/);
  }
  await fresh.goto('/human.html?chapter=home');
  const lab = (action) => fresh.locator('[data-act="' + action + '"]:visible').first();
  await lab('example').click();
  await lab('skip').click();
  await lab('node').click();
  const neighbour = lab('follow');
  const word = (await neighbour.locator('span').innerText()).trim().split(/\s+/).at(-1);
  assert.equal(words[Number(await neighbour.getAttribute('data-value'))], word);
  await neighbour.click();
  assert.equal(await fresh.locator('#dest').innerText(), word);
  await fresh.goto('/compare.html?trail=home&layer=99');
  await fresh.getByText(/uses Phi-4 Mini at layer/).waitFor();
  await fresh.goto('/compare.html?trail=home&edition=expired');
  await fresh.getByText(/different data edition/).waitFor();
  await fresh.goto('/human.html?chapter=way');
  for (let i = 0; i < 3; i++) await fresh.locator('[data-way=next]').click();
  await fresh.locator('[data-way=no]').click();
  await fresh.locator('#compare-lists').click();
  await fresh.waitForSelector('#trail[data-step=stuck][data-from=house][data-to=home]');
  for (const index of [3, 4, 2, 1, 0]) await fresh.locator('.site-bar nav a').nth(index).click();
  await fresh.waitForSelector('.pin');
  assert.equal(await fresh.locator('body').getAttribute('data-page'), 'Map');
  assert.equal(new URL(fresh.url()).searchParams.get('from'), 'house');
  assert.equal(new URL(fresh.url()).searchParams.get('to'), 'home');
  await fresh.close();
  console.log(
    'Passed touch and keyboard routes, direction, drag, tab reloads, model, cutoff, history, resume, fresh link, edition mismatch and legacy entry.',
  );
}
