// After building with published data, run node test/layer-lens.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const read = (file) => readFileSync(new URL(`../dist/data/${file}`, import.meta.url));
const { words } = JSON.parse(read('words.json'));
const { models } = JSON.parse(read('models.json'));
const samples = ['deepseek-r1-distill-llama-70b', 'gemma-3-27b-pt'].map((id) => {
  const { depth } = models.find((m) => m.id === id);
  return { layers: depth.layers, rows: read(depth.nn) };
});
const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText(text) {
          window.copied = text;
        },
      },
    });
  });
  const base = `http://127.0.0.1:${server.httpServer.address().port}/learnings.html`;
  await page.goto(base);
  const slider = page.locator('#scrub');
  await slider.waitFor();
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.locator('#proof summary').tap();
  const { width, height } = await slider.boundingBox();
  for (const x of [width - 2, 2]) {
    await slider.tap({ position: { x, y: height - 22 } });
    assert.equal(await slider.inputValue(), String(x === 2 ? 0 : samples[0].layers.length - 1));
  }
  for (const word of ['sicily', 'italy', 'july']) {
    await page.locator('#words button').filter({ hasText: word }).tap();
    const points = [[], []];
    for (let j = 0; j < samples[0].layers.length; j++) {
      await slider.press(j ? 'ArrowRight' : 'Home');
      assert.equal(await slider.inputValue(), String(j));
      const results = samples.map(({ rows, layers }, i) => {
        const start = (j * words.length + words.indexOf(word)) * 20;
        const row = Array.from({ length: 10 }, (_, k) => words[rows.readUInt16LE(start + k * 2)]);
        const count = row.filter((w) => w.endsWith('ly')).length;
        points[i].push(`${(100 * j) / (layers.length - 1)},${10 - count}`);
        return { layer: `Layer ${layers[j]}`, row, score: `${count} / 10` };
      });
      assert.deepEqual(
        await page.locator('#readout small').allTextContents(),
        results.map((r) => r.layer),
      );
      assert.deepEqual(
        await page.locator('#readout strong').allTextContents(),
        results.map((r) => r.row[0]),
      );
      assert.deepEqual(
        await page.locator('#readout b').allTextContents(),
        results.map((r) => r.score),
      );
      assert.deepEqual(
        await page.locator('#proof .tokens span').allTextContents(),
        results.flatMap((r) => r.row),
      );
      const spoken = await slider.getAttribute('aria-valuetext');
      for (const r of results) assert.ok(spoken.includes(r.row[0]) && spoken.includes(r.layer) && spoken.includes(r.score));
    }
    assert.deepEqual(
      await page.locator('#plot polyline').evaluateAll((els) => els.map((el) => el.getAttribute('points'))),
      points.map((p) => p.join(' ')),
    );
  }
  await slider.press('ArrowLeft');
  await page.locator('#copy-step').tap();
  const url = await page.evaluate(() => window.copied);
  assert.ok(url.startsWith(`${base}#example=july&step=7&version=`));
  assert.deepEqual(requests, []);
  const fresh = await browser.newPage();
  await fresh.goto(url);
  assert.equal(await fresh.locator('#scrub').inputValue(), '7');
  assert.equal(await fresh.locator('#words [aria-pressed=true]').textContent(), 'july');
  assert.equal(await fresh.locator('#readout').textContent(), await page.locator('#readout').textContent());
  // Opening a second link can reuse the current document.
  await fresh.goto(url.replace('july&step=7', 'italy&step=2'));
  await fresh.locator('#words button[aria-pressed=true]:text-is("italy")').waitFor();
  assert.equal(await fresh.locator('#scrub').inputValue(), '2');
  for (const invalid of [url.replace(/version=.*/, 'version=old'), url.replace('step=7', 'step=99'), url.replace('july', 'july%3Cb%3E')]) {
    await fresh.goto(invalid);
    await fresh.locator('#missing-view').waitFor();
    assert.ok(await fresh.locator('#puzzle').isHidden());
    await fresh.goBack();
    await fresh.locator('#scrub').waitFor();
    assert.equal(await fresh.locator('#scrub').inputValue(), '2');
  }
  console.log('Layer chart, readout and full lists agree with both raw tables. Copied view restored.');
} finally {
  await browser?.close();
  await server.close();
}
