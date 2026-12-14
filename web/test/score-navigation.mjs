// Run against the leaderboard preview. No service or writes are needed to exercise navigation.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const root = 'http://127.0.0.1:4481/';
const query = '?from=moon&to=ocean&m=mixtral-8x7b-v0.1';
const browser = await chromium.launch();
try {
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [568, 320],
    [1440, 900],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 800,
      colorScheme: width === 320 || width === 1440 ? 'dark' : 'light',
      reducedMotion: width === 390 ? 'no-preference' : 'reduce',
    });
    page.setDefaultTimeout(5000);
    const use = (locator) => (width < 800 ? locator.tap() : locator.press('Enter'));
    const capture = async (name) => {
      if (process.argv[2]) {
        await page.waitForTimeout(380);
        await page.screenshot({ path: `${process.argv[2]}/${name}-${width}.png` });
      }
    };
    const fake = { total: 21, top: Array.from({ length: 20 }, (_, i) => ({ name: 'Anonymous', mine: false, rank: i + 1, hops: i + 3 })), best: null };
    await page.route('**/api/score', (route) => route.fulfill({ json: fake }));
    await page.goto(`${root}journey.html${query}&score=6`);
    await use(
      page
        .locator('#options button')
        .filter({ hasText: /moons$/ })
        .first(),
    );
    await use(page.locator('#hint'));
    await page.waitForSelector('#options .suggested');
    const path = await page.textContent('#path-tail');
    const original = await page.textContent('#edition');
    assert.match(original, /6 hops/);
    await use(page.locator('#board-link'));
    await page.waitForSelector('tbody tr');
    assert(await page.isHidden('#play'));
    const length = await page.evaluate(() => history.length);
    await capture('original');
    for (const name of ['Medium', 'Hard']) {
      await use(page.getByRole('link', { name, exact: true }));
      await page.locator('#games [aria-current]').filter({ hasText: name }).waitFor();
      assert.equal(await page.evaluate(() => history.length), length);
      assert.equal(await page.getAttribute('#back', 'href'), `./journey.html${query}&score=6`);
      assert.equal(await page.getAttribute('.site-bar .journey', 'href'), `./journey.html${query}&score=6`);
      assert.notEqual(await page.getAttribute('#play', 'href'), await page.getAttribute('#back', 'href'));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await capture('other');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await capture('scroll');
    assert(await page.locator('#back').evaluate((el) => el.getBoundingClientRect().top >= 0));
    if (width === 320) await page.goBack();
    else if (width === 568) await use(page.locator('.site-bar .journey'));
    else await use(page.locator('#back'));
    await page.waitForSelector('#options .suggested');
    assert.equal(await page.textContent('#path-tail'), path);
    assert.equal(await page.textContent('#edition'), original);
    await page.press('#wheel', 'ArrowDown');
    await page.waitForURL('**&mix=1');
    await page.waitForTimeout(300);
    const wheel = await page.getAttribute('#wheel', 'aria-activedescendant');
    await use(page.locator('#board-link'));
    await page.locator('#games [aria-current]').filter({ hasText: 'Mixed' }).waitFor();
    await use(page.locator('#back'));
    await page.waitForSelector('#options button');
    assert.equal(await page.textContent('#path-tail'), path);
    assert.equal(await page.getAttribute('#wheel', 'aria-activedescendant'), wheel);
    assert.match(page.url(), /mix=1$/);
    // Start another mix with a previous mixed path saved. Looking at ranks must not replace either path.
    await page.goto(`${root}journey.html${query}`);
    await page.waitForSelector('#options button');
    await use(page.locator('#reset'));
    await page.press('#wheel', 'ArrowDown');
    await page.waitForURL('**&mix=1');
    await page.waitForSelector('#resume');
    const draft = await page.textContent('#path-tail');
    assert.notEqual(draft, path);
    await use(page.locator('#board-link'));
    await use(page.getByRole('link', { name: 'Medium', exact: true }));
    await page.locator('#games [aria-current]').filter({ hasText: 'Medium' }).waitFor();
    await use(page.locator('#back'));
    await page.waitForSelector('#resume');
    assert.equal(await page.textContent('#path-tail'), draft);
    await use(page.locator('#resume'));
    await page.waitForSelector('#options button');
    assert.equal(await page.textContent('#path-tail'), path);
    await page.close();
    console.log('PASS', width, height);
  }
} finally {
  await browser.close();
}
