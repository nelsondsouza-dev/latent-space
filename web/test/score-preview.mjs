// Run against a local leaderboard preview with the published word lists.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const url = 'http://127.0.0.1:4481/journey.html?from=moon&to=ocean&m=mixtral-8x7b-v0.1';
const browser = await chromium.launch();
try {
  for (const [width, height, scheme, mix] of [
    [390, 844, 'light', false],
    [320, 568, 'dark', false],
    [568, 320, 'light', true],
    [1440, 900, 'dark', true],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 700,
      colorScheme: scheme,
      reducedMotion: mix ? 'reduce' : 'no-preference',
    });
    page.setDefaultTimeout(4500);
    const requests = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/api/score')) requests.push(r);
    });
    await page.goto(url + (mix ? '&mix=1' : ''));
    const use = async (selector) => (width < 700 ? page.tap(selector) : page.press(selector, 'Enter'));
    await page.waitForSelector('#options button');
    if (width === 390) {
      await use('#board-link');
      await page.getByText(/No scores yet/).waitFor();
      assert.equal(requests.length, 1);
      assert.equal(requests[0].postDataJSON().action, 'view');
      assert.equal(requests[0].postDataJSON().key, undefined);
      await use('#back');
      await page.waitForSelector('#options button');
      requests.length = 0;
    }
    if (!mix) {
      for (const word of ['moons', 'moon', 'sky', 'sea', 'ocean']) {
        await page
          .locator('#options button')
          .filter({ hasText: new RegExp(`${word}$`) })
          .first()
          .click();
      }
    } else {
      for (let i = 0; i < 6 && (await page.isVisible('#board')); i++) {
        if (await page.isEnabled('#hint')) await use('#hint');
        await page.locator('#options .goal,#options .suggested').first().press('Enter');
      }
    }
    await page.waitForSelector('#rank');
    const check = async (state) => {
      await page.evaluate(async () => {
        await Promise.allSettled(
          document
            .getAnimations()
            .filter((a) => a.effect?.getTiming().iterations === 1)
            .map((a) => a.finished),
        );
      });
      if (process.argv[2]) await page.screenshot({ path: `${process.argv[2]}/${state}-${width}.png` });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (state === 'finish') return;
      assert(await page.locator('#standings').evaluate((d) => d.scrollWidth <= d.clientWidth));
      const errors = await page.evaluate(async () =>
        (await window.axe.run('#standings')).violations.filter((v) => ['critical', 'serious'].includes(v.impact)).map((v) => v.id),
      );
      assert.deepEqual(errors, []);
    };
    await page.evaluate(axe);
    await check('finish');
    await use('#rank');
    await check('join');
    await page.fill('#nickname', 'bad name');
    await use('#join');
    assert.match(await page.textContent('#rank-state'), /Start with/);
    assert.equal(requests.length, 0);
    await page.fill('#nickname', mix ? '' : 'Voyager_17');
    await use('#join');
    await page.waitForSelector('#edit-player');
    assert.match(await page.textContent('#leaders'), mix ? /Anonymous/ : /Voyager_17/);
    await check('rank');
    await use('#edit-player');
    await page.fill('#nickname', 'Starling');
    await use('#join');
    await page.waitForSelector('#edit-player');
    assert.match(await page.textContent('#leaders'), /Starling/);
    if (width === 390) {
      await use('#view-board');
      await page.locator('tr.mine').waitFor();
      assert.match(await page.textContent('tr.mine'), /Starling/);
      await page.getByRole('link', { name: 'Hard', exact: true }).click();
      await page.locator('#games [aria-current]').filter({ hasText: 'Hard' }).waitFor();
      await page.waitForFunction(() => !document.querySelector('#message').textContent.includes('Loading'));
      assert.equal(await page.getAttribute('#back', 'href'), await page.getAttribute('.site-bar .journey', 'href'));
      assert.match(await page.getAttribute('#back', 'href'), /from=moon&to=ocean/);
      assert.notEqual(await page.getAttribute('#play', 'href'), await page.getAttribute('#back', 'href'));
      await page.getByRole('link', { name: 'This pair', exact: true }).click();
      await page.locator('tr.mine').waitFor();
      await use('#back');
      await page.waitForSelector('#rank');
      await use('#rank');
      assert.equal(requests.filter((r) => r.postDataJSON().action === 'view').length, 3);
    }
    await page.keyboard.press('Escape');
    assert(await page.locator('#rank').evaluate((el) => document.activeElement === el));
    await use('#rank');
    assert.equal(await page.inputValue('#nickname'), 'Starling');
    await use('#withdraw');
    await page.getByText('Score removed.', { exact: true }).waitFor();
    assert.equal(requests.filter((r) => r.postDataJSON().action !== 'view').length, 3);
    await page.route('**/api/score', (route) => route.fulfill({ status: 429 }));
    await use('#join');
    await page.getByText(/Try again later/).waitFor();
    await use('#rank-close');
    await use('#reset');
    await page.waitForSelector('#board');
    console.log('PASS', width, height, scheme, mix ? 'mixed' : 'single');
    await page.close();
  }
} finally {
  await browser.close();
}
