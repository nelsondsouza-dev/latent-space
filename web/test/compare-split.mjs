// Run from web/ with a real build. Check the headline and bars against the expanded ranks.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const browser = await chromium.launch();
try {
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true, reducedMotion: 'reduce' });
    page.setDefaultTimeout(5000);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/compare.html`);
    const ready = (w) => page.locator(`#result b:text-is("${w}")`).waitFor();
    await ready('sicily');
    await page.setViewportSize({ width: 390, height: 844 });
    const blocked = await page.locator('#chart button').evaluateAll((rows) =>
      rows
        .filter((row) => {
          const { left, top, width, height } = row.getBoundingClientRect();
          return [0.05, 0.5, 0.85, 0.95].some((y) => !row.contains(document.elementFromPoint(left + width / 2, top + y * height)));
        })
        .map((row) => row.textContent),
    );
    assert.deepEqual(blocked, [], 'Keep all ten ranks above the navigation');
    await page.setViewportSize({ width: 320, height: 568 });
    const requests = [];
    page.on('request', (r) => requests.push(new URL(r.url())));
    const winners = page.locator('.winner');
    for (const i of [1, 0]) {
      const first = winners.nth(i);
      const row = page.locator('#chart button').nth(i * 10);
      await first.tap();
      const word = await first.locator('strong').textContent();
      assert.equal(await row.locator('span').textContent(), word);
      assert.equal(await row.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.textContent('#result b'), word);
      const ranks = await page.locator('#all a b').allTextContents();
      assert.equal(await first.locator('small').textContent(), `First in ${ranks.filter((rank) => rank === '#1').length} of ${ranks.length}`);
      const fraction = await row.locator('i').evaluate((el) => Number(el.style.getPropertyValue('--fraction')));
      assert.equal(fraction, ranks.filter((rank) => rank !== 'Outside ten').length / ranks.length);
    }
    const right = page.locator('.pickers select').last();
    const choice = await right.locator('option:enabled:not(:checked)').first().getAttribute('value');
    await right.selectOption(choice);
    assert.equal(requests.length, 0);
    const previous = page.url();
    await page.locator('#another').press('Enter');
    await ready('ruby');
    assert.equal(await right.inputValue(), choice);
    await page.goBack();
    await ready('sicily');
    assert.equal(page.url(), previous);
    assert.ok(requests.every((url) => /^\/research\/[a-f0-9]+-\d+\.bin$/.test(url.pathname) && !url.search));
    await page.goto(new URL('#w=single', page.url()).href);
    await ready('single');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(viewport);
      const wrapped = await page.locator('.winner strong, #another, #chart small, #chart span').evaluateAll((labels) =>
        labels
          .filter((label) => {
            const text = document.createRange();
            text.selectNodeContents(label);
            return text.getClientRects().length > 1;
          })
          .map((label) => label.textContent),
      );
      assert.deepEqual(wrapped, []);
    }
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
