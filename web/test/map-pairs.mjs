// Run from web/ after a real build. Check the captions and opening lists against the published tables.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const { models } = JSON.parse(readFileSync('dist/data/models.json', 'utf8'));
const { words } = JSON.parse(readFileSync('dist/data/words.json', 'utf8'));
const first = readFileSync(`dist/data/${models[0].nn}`);
const rank = (id) => Array.from({ length: 10 }, (_, k) => first.readUInt16LE((id * 10 + k) * 2));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
    const { promise, resolve } = Promise.withResolvers();
    let requests = 0;
    await page.route(`**/data/${models[0].nn}`, async (route) => {
      requests++;
      await promise;
      await route.fulfill({ body: first });
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/explore?webgl`);
    const pins = page.locator('#landmarks button');
    await pins.filter({ hasText: 'python' }).waitFor();
    const rows = await pins.evaluateAll((els) => els.map((el) => [el.querySelector('b').textContent, el.dataset.matches.split(' ')]));
    assert.equal(rows.length, 4);
    for (const pin of await pins.all()) {
      const id = Number(await pin.getAttribute('value'));
      for (const word of [id, ...rank(id)]) assert.equal(await pin.getAttribute(`data-row-${word}`), rank(word).join(' '));
    }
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
        const legend = await page.locator('.invitation').evaluate((el) => {
          const title = el.querySelector('strong');
          const box = el.getBoundingClientRect();
          const clear = [...document.querySelectorAll('#landmarks strong')].every((pin) => {
            const r = pin.getBoundingClientRect();
            return !pin.offsetWidth || r.top >= box.bottom || r.right <= box.left || r.left >= box.right;
          });
          return [parseFloat(getComputedStyle(title).fontSize), parseFloat(getComputedStyle(el).fontSize), clear, el.scrollWidth <= el.clientWidth + 1];
        });
        assert.deepEqual(legend, [(16 * size) / 100, (13 * size) / 100, true, true], `Legend at ${width}px, ${size}%`);
        assert.ok(hits.length >= 2 && hits.every(Boolean), `${width}px at ${size}%: ${hits}`);
      }
    }
    const python = pins.filter({ hasText: 'python' });
    const id = words.indexOf('python');
    const key = `data-row-${id}`;
    const buttons = page.locator('#word li button');
    const expected = (i) => rank(i).map((j) => words[j]);
    assert.equal(requests, 0);
    // Both selections must work while the request is still held.
    await python.tap();
    assert.deepEqual(await buttons.allTextContents(), expected(id));
    await buttons.first().tap();
    assert.deepEqual(await buttons.allTextContents(), expected(rank(id)[0]));
    assert.equal(requests, 1);
    await page.keyboard.press('Escape');
    // Stale model metadata and malformed rows must wait for the full response.
    for (const [attr, value] of [
      ['data-source', 'stale'],
      [key, Array(10).fill(id).join(' ')],
    ]) {
      const original = await python.getAttribute(attr);
      await python.evaluate((el, [a, v]) => el.setAttribute(a, v), [attr, value]);
      await python.tap();
      assert.equal(await buttons.count(), 0);
      await page.keyboard.press('Escape');
      await python.evaluate((el, [a, v]) => el.setAttribute(a, v), [attr, original]);
    }
    // Correct a differing row on arrival, even after moving through several words.
    await python.evaluate((el, attr) => el.setAttribute(attr, el.getAttribute(attr).split(' ').reverse().join(' ')), key);
    await python.tap();
    assert.deepEqual(await buttons.allTextContents(), expected(id).reverse());
    resolve();
    await page.waitForFunction((word) => document.querySelector('#word li button')?.textContent === word, expected(id)[0]);
    assert.deepEqual(await buttons.allTextContents(), expected(id));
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
