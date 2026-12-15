// Run from web/ after a real build. Compare every caption to the first entry in its model's ranked row.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const { models } = JSON.parse(readFileSync('dist/data/models.json', 'utf8'));
const { words } = JSON.parse(readFileSync('dist/data/words.json', 'utf8'));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?webgl`);
    const pins = page.locator('#landmarks button');
    await pins.filter({ hasText: 'python' }).waitFor();
    const rows = await pins.evaluateAll((els) => els.map((el) => [el.querySelector('b').textContent, el.dataset.matches.split(' ')]));
    assert.equal(rows.length, 4);
    for (const [index, model] of models.entries()) {
      const table = readFileSync(`dist/data/${model.nn}`);
      const stride = table.length / words.length;
      for (const [word, matches] of rows) assert.equal(matches[index], words[table.readUInt16LE(words.indexOf(word) * stride)]);
    }
    for (const [width, height] of [
      [568, 320],
      [740, 320],
      [800, 360],
      [844, 390],
      [320, 568],
      [768, 1024],
      [1440, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      for (const size of [200, 175, 150, 125, 100]) {
        const hits = await pins.evaluateAll((els, scale) => {
          document.documentElement.style.fontSize = `${scale}%`;
          return els
            .filter((el) => el.offsetWidth)
            .map((el) => {
              const r = el.getBoundingClientRect();
              const map = document.querySelector('#map');
              const box = map.getBoundingClientRect();
              return (
                (!map.checkVisibility({ visibilityProperty: true }) || r.bottom <= box.top || r.right <= box.left) &&
                r.width >= 44 &&
                r.height >= 44 &&
                r.x >= 0 &&
                r.right <= innerWidth &&
                el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
              );
            });
        }, size);
        assert.ok(hits.length >= 2 && hits.every(Boolean), `${width}px at ${size}%: ${hits}`);
      }
    }
    const python = pins.filter({ hasText: 'python' });
    const match = await python.locator('span').textContent();
    await python.tap();
    await page.locator('#word li button').first().waitFor();
    assert.equal(await page.locator('#word .hd b').textContent(), 'python');
    assert.equal(await page.locator('#word li button').first().textContent(), match);
    await page.keyboard.press('Escape');
    await python.waitFor();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() =>
      [...document.querySelectorAll('#landmarks span')].some((el) => el.textContent !== el.closest('button').dataset.matches.split(' ')[0]),
    );
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
