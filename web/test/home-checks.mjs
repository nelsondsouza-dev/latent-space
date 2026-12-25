// The home page in a real browser: every page at every size, the opening, one hop across the lake, one moon and the film.
// Run by test/ui-gate.mjs against the built site. It must pass with the published data and with the stand-in data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { inspectUI } from './ui-policy.mjs';

const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

const TOUCH_SIZES = [
  [320, 568],
  [390, 844],
  [768, 1024],
];
const MOUSE_SIZES = [[1440, 900]];
const PAGES = ['', '#maps', '#play', '#research', '#open', '#note-1', '#note-2', '#note-3', '#note-4', '#note-5'];

// Controls that stand alone need a 44 by 44 target. Links inside a sentence are exempt, and so are the dots of the piles:
// each is one data point in a drawing, and the sentence under the piles and the maps page give the same answers.
function smallControls() {
  const visible = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.closest('[inert]');
  const inSentence = (el) =>
    el.matches('a') && [...el.parentElement.childNodes].some((node) => node !== el && node.nodeType === Node.TEXT_NODE && node.textContent.trim());
  return [...document.querySelectorAll('a[href], button, input, select')]
    .filter((el) => visible(el) && !inSentence(el) && !el.matches('.skip, .dot'))
    .map((el) => ({ el, box: el.getBoundingClientRect() }))
    .filter(({ box }) => box.width && box.height && (box.width < 43.5 || box.height < 43.5))
    .map(
      ({ el, box }) => `${el.localName}#${el.id}.${el.className} "${el.textContent.trim().slice(0, 30)}" ${Math.round(box.width)}x${Math.round(box.height)}`,
    );
}

async function audit(page, state) {
  // headings, weights and charts arrive on scroll; measure them once they have settled
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight * 0.7) {
      scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 60));
    }
    scrollTo({ top: 0, behavior: 'instant' });
  });
  await page.waitForTimeout(1600);
  const { issues } = await page.evaluate(inspectUI);
  // the site bar rules belong to the other pages, which share one navigation
  assert.deepEqual(
    issues.filter((issue) => issue !== 'incorrect navigation'),
    [],
    `${state} interface policy`,
  );
  assert.deepEqual(await page.evaluate(smallControls), [], `${state} small controls`);
  await page.evaluate(axeSource);
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run();
    return result.violations.filter((v) => ['critical', 'serious'].includes(v.impact)).map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)]);
  });
  assert.deepEqual(violations, [], `${state} accessibility`);
}

const step = (page, n) => page.waitForFunction((want) => document.querySelector('#sticky').dataset.step === want, String(n));

async function checkOpening(page, state) {
  await page.locator('#sticky.ready').waitFor();
  await page.locator('#cue').click();
  await step(page, 1);
  for (const n of [2, 3, 4]) {
    await page.locator('#next').click();
    await step(page, n);
  }
  await page.locator('#stage .pile').first().waitFor();
  assert.match(await page.locator('#say').textContent(), /chose|Only|All|agree|think|Queen|Three|Fourteen/, `${state} piles say nothing`);
  await audit(page, `${state} piles`);
  await page.locator('#sticky').scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const story = document.querySelector('#story');
    const stage = document.querySelector('#sticky');
    const top = story.offsetTop - Number.parseFloat(getComputedStyle(stage).top);
    scrollTo({ top: top + ((story.offsetHeight - stage.offsetHeight) * 4) / 4.55, behavior: 'instant' });
  });
  await step(page, 4);
  await page.locator('#back').click();
  await step(page, 3);
}

async function checkPlay(page, state, realData) {
  const lake = page.locator('#lake');
  if (realData || (await lake.isVisible())) {
    await page.locator('.float').first().waitFor();
    const offered = await page.locator('.float').count();
    assert.ok(offered >= 5 && offered <= 10, `${state} ${offered} words on offer`);
    const before = await page.locator('#j-way li.now, #j-way li.end.now').textContent();
    await page.locator('.float').first().click();
    await page.waitForFunction((was) => document.querySelector('#j-way li.now')?.textContent !== was, before);
    assert.ok(await page.locator('#j-undo').isEnabled(), `${state} no way back after a hop`);
  }
  const moons = page.locator('#d-opts button');
  if (realData || (await page.locator('#moons').isVisible())) {
    await moons.first().click();
    assert.match(await page.locator('#d-out').textContent(), /of \d+ models|Only 1 model/, `${state} no verdict`);
    assert.ok(await moons.first().isDisabled(), `${state} moons can be answered twice`);
  }
}

// Nothing is asked of YouTube before the click, and leaving the page stops the film.
async function checkFilm(page, state) {
  assert.equal(await page.locator('#film iframe').count(), 0, `${state} the player loaded before Play`);
  await page.locator('#roll').click();
  const player = page.locator('#film iframe');
  assert.match(await player.getAttribute('src'), /^https:\/\/www\.youtube\.com\/embed\/PQtjtt-FNEM\?/, `${state} player address`);
  assert.equal(await player.getAttribute('referrerpolicy'), 'strict-origin-when-cross-origin', `${state} player referrer`);
  assert.equal(await page.evaluate(() => document.activeElement?.localName), 'iframe', `${state} focus did not move to the player`);
  await page.evaluate(() => (location.hash = 'maps'));
  await page.locator('[data-view=maps]').waitFor();
  assert.equal(await page.locator('#film iframe').count(), 0, `${state} the film plays on after leaving`);
  assert.equal(await page.locator('#poster').count(), 1, `${state} the poster did not come back`);
}

// What a slow or broken connection, and an odd address, do to the page.
async function checkTrouble(context) {
  const words = '**/data/words.json';

  const skipped = await context.newPage();
  await skipped.goto('/#main', { waitUntil: 'load' });
  await skipped.locator('#sticky.ready').waitFor();
  await skipped.close();

  const broken = await context.newPage();
  await broken.route(words, (route) => route.abort());
  await broken.goto('/', { waitUntil: 'load' });
  await broken.locator('.notice').waitFor();
  assert.match(await broken.locator('.notice').textContent(), /didn’t load/);
  await broken.unroute(words);
  await broken.locator('.notice button').click();
  await broken.locator('#sticky.ready').waitFor();
  assert.equal(await broken.locator('.notice').count(), 0, 'the notice stays after a good reload');
  await broken.close();

  const slow = await context.newPage();
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  await slow.route(words, async (route) => {
    await held;
    await route.continue();
  });
  await slow.goto('/#watch', { waitUntil: 'load' });
  await slow.locator('#roll').click();
  const film = await slow.locator('#film iframe').elementHandle();
  await slow.evaluate(() => scrollBy({ top: 300, behavior: 'instant' }));
  const at = await slow.evaluate(() => scrollY);
  release();
  await slow.locator('#sticky.ready').waitFor({ state: 'attached' });
  assert.ok(await film.evaluate((node) => node.isConnected), 'the word lists stopped the film when they arrived');
  assert.equal(await slow.evaluate(() => scrollY), at, 'the word lists moved the page when they arrived');
  await slow.close();
}

// Places where long words, a small phone or an in-between width once put one thing on top of another.
const overlaps = (page, a, b) =>
  page.evaluate(
    ([a, b]) => {
      const p = document.querySelector(a).getBoundingClientRect();
      const q = document.querySelector(b).getBoundingClientRect();
      return Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0.5 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 0.5;
    },
    [a, b],
  );

async function checkFit(context, realData) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/#maps', { waitUntil: 'load' });
  await page.locator('[data-lists] ol').first().waitFor();
  const brand = await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('.brand'));
    return range.getBoundingClientRect().right;
  });
  assert.ok(brand <= (await page.locator('.gh').boundingBox()).x, `the site name ends at ${brand}, under the star link`);
  const box = page.locator('[data-view=maps] [data-search] input');
  await box.fill('supercalifragilisticexpialidocious');
  await box.press('Enter');
  await page.locator('[data-view=maps] .miss').waitFor();
  for (const other of ['[data-chips]', '.map select'])
    assert.ok(!(await overlaps(page, '[data-view=maps] .miss', `[data-view=maps] ${other}`)), `an unknown word's message covers ${other}`);

  await page.evaluate(() => (location.hash = 'play'));
  await page.locator('[data-view=play]').waitFor();
  // the stand-in data has no crossing to offer
  if (realData || (await page.locator('#lake').isVisible()))
    assert.ok(!(await overlaps(page, '#j-ask', '#j-lead')), 'the crossing and its explanation overlap');

  // whatever does not fit above the buttons can be scrolled to
  await page.evaluate(() => (location.hash = 'home'));
  await page.locator('#sticky.ready').waitFor();
  await page.locator('#cue').focus();
  await page.keyboard.press('Enter');
  await step(page, 1);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'next', 'a key press on the opening loses the focus');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.leaf')).opacity === '1');
  await page.waitForTimeout(700);
  assert.ok(!(await overlaps(page, '.leaf', '.turn')), 'the story runs under its buttons');

  // the open menu keeps the focus out of the page it covers
  await page.locator('#menu').focus();
  await page.keyboard.press('Enter');
  assert.ok(await page.evaluate(() => document.querySelector('main').inert && document.querySelector('footer').inert), 'the page under the menu takes focus');
  await page.keyboard.press('Escape');
  assert.ok(!(await page.evaluate(() => document.querySelector('main').inert)), 'the page stays out of reach after the menu');

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.evaluate(() => (location.hash = 'research'));
  await page.locator('.lead-story').waitFor();
  assert.ok(!(await overlaps(page, '.lead-story .plate', '.lead-story .words')), 'the first picture covers the words beside it');

  // turning to a wide screen puts the menu away
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.locator('#menu').click();
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForFunction(() => document.querySelector('#more').hidden && !document.querySelector('main').inert);

  // the story's buttons stay on a short screen, and the story keeps its place when the screen turns
  for (const [width, height] of [
    [375, 553],
    [667, 331],
    [844, 390],
  ]) {
    const phone = await context.newPage();
    await phone.setViewportSize({ width, height });
    await phone.goto('/', { waitUntil: 'load' });
    await phone.locator('#sticky.ready').waitFor();
    await phone.locator('#cue').focus();
    await phone.keyboard.press('Enter');
    await phone.keyboard.press('Enter');
    await step(phone, 2);
    await phone.waitForTimeout(900);
    const next = await phone.locator('#next').boundingBox();
    assert.ok(next.y + next.height <= height, `${width}x${height}: Next ends at ${next.y + next.height}`);
    await phone.setViewportSize({ width: 1280, height: 800 });
    await phone.waitForTimeout(700);
    await step(phone, 2);
    await phone.close();
  }

  // Back returns to where the page was left
  await page.evaluate(() => scrollTo({ top: 900, behavior: 'instant' }));
  await page
    .locator('.story-row')
    .nth(1)
    .evaluate((link) => link.click());
  await page.locator('[data-view=note]').waitFor();
  await page.goBack();
  await page.locator('[data-view=research]').waitFor();
  assert.equal(await page.evaluate(() => scrollY), 900, 'Back lost the place');

  // an address can name a section of any page, and a title that wraps starts level with the text beside it
  const direct = await context.newPage();
  await direct.setViewportSize({ width: 1440, height: 900 });
  await direct.goto('/#preprints', { waitUntil: 'load' });
  await direct.locator('#preprints').waitFor({ timeout: 5000 });
  await direct.waitForTimeout(700);
  const place = await direct.evaluate(() => ({
    top: document.querySelector('#preprints').getBoundingClientRect().top,
    bar: Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
    gaps: [...document.querySelectorAll('#preprints .rows > div')].map(
      (row) => row.querySelector('dd').getBoundingClientRect().top - row.querySelector('dt').getBoundingClientRect().top,
    ),
  }));
  assert.ok(Math.abs(place.top - place.bar) < 4, `/#preprints lands ${place.top - place.bar}px from its section`);
  assert.ok(
    place.gaps.every((gap) => Math.abs(gap) < 12),
    `a preprint's text starts ${place.gaps} px below its title`,
  );
  await direct.close();
  await page.close();
}

export async function checkHome(context, { touch, realData }) {
  for (const [width, height] of touch ? TOUCH_SIZES : MOUSE_SIZES) {
    for (const hash of PAGES) {
      const state = `home ${hash || '#home'} ${width}x${height}`;
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      // requests this test blocks (YouTube) report an error of their own
      page.on('console', (message) => {
        if (message.type() === 'error' && !/youtube/.test(`${message.location().url} ${message.text()}`))
          errors.push(`${message.text()} ${message.location().url}`);
      });
      await page.setViewportSize({ width, height });
      await page.goto(`/${hash}`, { waitUntil: 'load' });
      // the word lists have arrived once the piles or the page can be drawn
      await page.waitForFunction(
        () => document.querySelectorAll('[data-chips] button[aria-pressed=true]').length > 0 || !document.querySelector('[data-chips] button'),
      );
      if (hash === '') {
        await page.locator('#sticky.ready').waitFor();
        await audit(page, state);
        await checkOpening(page, state);
        await checkFilm(page, state);
      } else {
        if (hash === '#maps') await page.locator('[data-lists] ol').first().waitFor();
        await audit(page, state);
        if (hash === '#play') await checkPlay(page, state, realData);
      }
      assert.deepEqual(errors, [], `${state} errors`);
      await page.close();
    }
  }
  await checkTrouble(context);
  await checkFit(context, realData);
}
