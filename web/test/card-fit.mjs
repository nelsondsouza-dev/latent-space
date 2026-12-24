import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [390, 844],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, hasTouch: true, reducedMotion: 'reduce' });
    p.setDefaultTimeout(10000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/explore?webgl`);
    await p.waitForSelector('body.ready');
    const q = p.locator('#q');

    for (const word of ['snow', 'ocean', 'cat', 'car', 'rain', 'moon', 'rainbow', 'python', 'milk', 'honey', 'sugar', 'bank']) {
      await q.fill(word);
      await p.waitForFunction((w) => document.querySelector('#word.on .hd b')?.textContent === w, word);
      await p.locator('#word li button').nth(9).waitFor();
      const visible = await p.locator('#word li button').evaluateAll(
        (btns) =>
          btns.filter((b) => {
            const a = b.getBoundingClientRect();
            const box = b.closest('#word').getBoundingClientRect();
            return (
              a.width >= 44 &&
              a.height >= 44 &&
              a.left >= box.left &&
              a.right <= box.right &&
              a.bottom <= box.bottom + 0.1 &&
              a.top >= box.top - 0.1 &&
              b.contains(document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2))
            );
          }).length,
      );
      assert.equal(visible, 10, `${word} at ${width}px`);
    }
    console.log(width, 'all ten neighbours visible for each search');
    await p.locator('#word li button').last().tap();
    await p.locator('#word.on .hd b:not(:text-is("bank"))').waitFor();
    await p.keyboard.press('Escape');
    await p.locator('#word.on').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
    await p.close();
  }
} finally {
  await browser.close();
  await server.close();
}
