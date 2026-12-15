// Run against a real-data preview. The preference only changes the presentation.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const url = new URL('journey.html#from=moon&to=ocean&m=mixtral-8x7b-v0.1&score=5', process.argv[2] || 'http://127.0.0.1:4173/');
const browser = await chromium.launch();
try {
  for (const [width, height, scale] of [
    [320, 568, 2],
    [375, 667, 1.75],
    [390, 844, 1],
    [430, 932, 2],
    [568, 320, 1],
    [768, 1024, 1],
    [1440, 900, 1],
  ]) {
    const touch = width < 1000;
    const p = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: touch ? 'reduce' : 'no-preference' });
    p.setDefaultTimeout(5000);
    const act = (s) => (touch ? p.locator(s).tap() : p.locator(s).press('Enter'));
    await p.goto(url.href);
    await p.locator('#options button').first().waitFor();
    await p.evaluate((value) => {
      document.documentElement.style.fontSize = `${value * 100}%`;
    }, scale);
    const requests = [];
    p.on('request', (r) => requests.push(r.url()));
    const options = p.locator('#options button');
    const words = await options.allTextContents();
    assert.equal(words.length, 10);
    assert.equal(await p.locator('#target-word').textContent(), 'ocean');
    assert.match(await p.locator('#clue').textContent(), /1 of 10/);
    const check = async (show) => {
      assert.equal(await p.locator('.rank-note').isVisible(), show);
      if (show) {
        const positions = await options.evaluateAll((els) =>
          els.map((el) => {
            const range = document.createRange();
            range.selectNodeContents(el.lastChild);
            const word = range.getBoundingClientRect();
            const box = el.getBoundingClientRect();
            return (word.left + word.right - box.left - box.right) / 2;
          }),
        );
        assert.ok(
          positions.every((x, i) => Math.abs(positions[i ^ 1] + x) < 2),
          'Ranks should mirror across the two columns',
        );
      }
      const ranks = await options.evaluateAll((els) => els.map((el) => getComputedStyle(el, '::before').content));
      assert.deepEqual(
        ranks,
        ranks.map((_, i) => (show ? JSON.stringify(String(i + 1).padStart(2, '0')) : 'none')),
      );
      assert.ok(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('#options button')].every(
              (el) => el.getBoundingClientRect().width >= 44 && el.getBoundingClientRect().height >= 44 && el.scrollWidth <= el.clientWidth,
            ),
        ),
      );
    };
    const toggle = async () => {
      await act('#help');
      const target = p.locator('.rank-choice');
      const { width: w, height: h } = await target.boundingBox();
      assert.ok(w >= 44 && h >= 44);
      if (touch) await target.tap();
      else await p.locator('#show-ranks').press('Space');
      await act('#rules button');
      await p.locator('#rules').waitFor({ state: 'hidden' });
    };
    await check(false);
    await toggle();
    await check(true);
    assert.deepEqual(await options.allTextContents(), words);
    const rowTop = () => options.first().evaluate((b) => b.getBoundingClientRect().top + window.scrollY);
    const before = await rowTop();
    await act('#options [aria-label~="sky"]');
    if (touch) assert.ok(Math.abs((await rowTop()) - before) < 1, 'The first choice moved when the clue changed');
    assert.equal(await p.locator('#near').textContent(), 'sky');
    await check(true);
    await toggle();
    await check(false);
    await act('#undo');
    assert.deepEqual(await options.allTextContents(), words);
    assert.deepEqual(requests, []);
    console.log(width, scale, 'rank display, move and Undo passed');
    await p.close();
  }
} finally {
  await browser.close();
}
