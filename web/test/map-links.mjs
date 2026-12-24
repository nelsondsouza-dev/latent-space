// Run on the real build. A reload must restore a word without sending it back to the host.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const choices = [];
    page.on('request', (request) => {
      for (const value of [request.url(), request.headers().referer]) {
        if (value && /[?&](w|m|vs|layer|v)=/.test(new URL(value).search)) choices.push(value);
      }
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/explore?webgl`);
    await page.locator('body.ready').waitFor();
    const input = page.locator('#q');
    await input.fill('crane');
    await input.press('Enter');
    await page.waitForURL(/w=crane/);
    await page.keyboard.press('ArrowRight');
    await page.waitForURL(/m=[a-z]/);
    const words = async () => {
      await page.locator('#word li button').nth(9).waitFor();
      assert.equal(await input.inputValue(), 'crane');
      return page.locator('#word li button').allTextContents();
    };
    const before = await words();
    const model = new URLSearchParams(new URL(page.url()).hash.slice(1)).get('m');
    assert.ok(model);
    await page.reload();
    assert.deepEqual(await words(), before);
    await page.locator('#compare-lists').click();
    await page.locator('#chart button').first().waitFor();
    assert.equal(await page.locator('#anchor').textContent(), 'crane');
    assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('m'), model);
    assert.deepEqual(choices, []);
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
