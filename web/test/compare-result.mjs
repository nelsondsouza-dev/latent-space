// Run from web/ after building. Check the chart and its live result together.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const browser = await chromium.launch();
try {
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true, reducedMotion: 'reduce' });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/compare.html`);
    const rows = page.locator('#chart button');
    for (const row of [rows.first(), rows.last()]) {
      await row.scrollIntoViewIfNeeded();
      const before = await row.boundingBox();
      await row.tap();
      assert.equal((await row.boundingBox()).y, before.y);
      assert.equal(await row.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.textContent('#result b'), await row.locator('span').textContent());
      const result = await page.locator('#result').boundingBox();
      assert.ok(result.y >= 0 && result.y + result.height <= before.y, 'The selected row and its result should be visible together');
    }
    await rows.first().press('Enter');
    assert.ok(await rows.first().evaluate((el) => el === document.activeElement));
    assert.equal(await page.textContent('#result b'), await rows.first().locator('span').textContent());
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
