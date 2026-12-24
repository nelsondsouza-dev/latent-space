// Run separately against a real build. Truncated names must remain available in settings.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(8000);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/explore?webgl`);
  await page.locator('body.ready').waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const size of [100, 150, 200]) {
      await page.evaluate((n) => {
        document.documentElement.style.fontSize = `${n}%`;
      }, size);
      const rail = await page
        .locator('#rail button')
        .evaluateAll((buttons) =>
          buttons.map((b) => [
            parseFloat(getComputedStyle(b.querySelector('b')).fontSize),
            parseFloat(getComputedStyle(b.querySelector('small')).fontSize),
            b.scrollHeight <= b.clientHeight + 1 && b.clientHeight >= 44,
          ]),
        );
      assert.ok(rail.length > 0);
      for (const row of rail) assert.deepEqual(row, [(14 * size) / 100, (11 * size) / 100, true], `${width}px at ${size}%`);
      if (size === 200) {
        await page.locator('#tune').tap();
        const full = page.locator('#model-label');
        await full.waitFor();
        assert.equal(await full.textContent(), await page.locator('#rail [aria-current]').textContent());
        assert.ok(await full.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
        const layer = page.locator('#layer');
        if (await layer.isVisible()) assert.ok((await layer.boundingBox()).width >= 44);
        await page.keyboard.press('Escape');
      }
    }
  }
  const name = await page.locator('#rail [aria-current]').textContent();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction((old) => document.querySelector('#model-label').textContent !== old, name);
  assert.equal(await page.locator('#model-label').textContent(), await page.locator('#rail [aria-current]').textContent());
} finally {
  await browser.close();
  await server.close();
}
