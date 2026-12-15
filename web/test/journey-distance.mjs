// Run separately against a preview with real neighbour lists.
// node test/journey-distance.mjs <preview-url> [webkit]
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';

const url = new URL('journey.html?from=moon&to=ocean&m=mixtral-8x7b-v0.1', process.argv[2] || 'http://127.0.0.1:4173/');
const browser = await (process.argv[3] === 'webkit' ? webkit : chromium).launch();
try {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1440, 900],
  ]) {
    const touch = width < 1000;
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: touch ? 'reduce' : 'no-preference' });
    page.setDefaultTimeout(5000);
    const act = (selector) => (touch ? page.locator(selector).tap() : page.locator(selector).press('Enter'));
    const check = async (word, left) => {
      await page.locator('#distance').waitFor();
      assert.equal(await page.textContent('#current'), word);
      assert.equal(await page.textContent('#distance'), `${left} hop${left === 1 ? '' : 's'} away`);
    };
    await page.goto(url.href);
    await page.locator('#options button').nth(9).waitFor();
    if (touch) {
      // At larger text sizes the choices can form one long column.
      for (const size of [150, 200]) {
        const gap = await page.evaluate((scale) => {
          document.documentElement.style.fontSize = `${scale}%`;
          const last = document.querySelector('#options button:last-child').getBoundingClientRect();
          const trail = document.querySelector('.trail').getBoundingClientRect();
          const controls = document.querySelector('.actions').getBoundingClientRect();
          return Math.min(trail.top, controls.top) - last.bottom;
        }, size);
        assert.ok(gap >= 0, `Choices overlap the route or controls at ${width}px and ${size}% by ${-gap}px`);
      }
      if (width === 320) await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
    }
    await check('moon', 3);
    // "star" is a possible move here. Name the destination explicitly.
    assert.match(await page.textContent('#feedback'), /ocean/);
    await act('#options [aria-label~="star"]');
    await check('star', 4);
    await act('#undo');
    await check('moon', 3);
    await act('#options [aria-label~="moons"]');
    await check('moons', 4);
    await act('#undo');
    await check('moon', 3);
    await act('#options [aria-label~="sky"]');
    await check('sky', 2);
    await act('#options [aria-label~="sea"]');
    await check('sea', 1);
    await act('#options .goal');
    await page.locator('#finish.shortest').waitFor();
    // Enlarged results and the chart must fit in sequence, even on short screens.
    // The second model loads only after a win. Wait for its comparison to appear.
    await page.locator('#cross').waitFor();
    const bounds = await page.locator('#result, #stats, #chart, #cross').evaluateAll((els) =>
      els.map((el) => {
        const { top, bottom } = el.getBoundingClientRect();
        return { top, bottom, id: el.id };
      }),
    );
    assert.equal(bounds.length, 4);
    for (const [i, box] of bounds.entries()) {
      if (i) assert.ok(box.top >= bounds[i - 1].bottom, `${box.id} overlaps the preceding row at ${width}px`);
    }
    await act('#score');
    await page.locator('#postcard[open]').waitFor();
    await page.keyboard.press('Escape');
    await act('#reset');
    await check('moon', 3);
    if (width === 390) {
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '150%';
      });
      // Focus scrolls the board. Measure row placement relative to the document.
      const rowTop = () =>
        page
          .locator('#options button')
          .first()
          .evaluate((b) => b.getBoundingClientRect().top + window.scrollY);
      await act('#hint');
      const before = await rowTop();
      await act('#options .suggested');
      await check('sky', 2);
      assert.ok(Math.abs((await rowTop()) - before) < 1);
    }
    console.log(width, 'passed detour, Undo, countdown, win and replay');
    await page.close();
  }
} finally {
  await browser.close();
}
