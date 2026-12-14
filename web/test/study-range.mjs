// Run with node test/study-range.mjs after a build with the published data.
// Recount the original neighbours independently of the study summary.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const read = (file) => readFileSync(new URL(`../dist/data/${file}`, import.meta.url));
const { words, categories, category } = JSON.parse(read('words.json'));
const { models } = JSON.parse(read('models.json'));
const neighbours = models.map(({ nn }) => read(nn));
const nouns = words.filter((w, i) => w.endsWith('ly') && categories[category[i]].startsWith('noun.'));
assert.ok(nouns.includes('sicily'));
const matches = nouns.map((w) => {
  const offset = words.indexOf(w) * 20;
  return neighbours.map((buffer) => {
    let count = 0;
    for (let j = offset; j < offset + 20; j += 2) {
      if (words[buffer.readUInt16LE(j)].endsWith('ly')) count++;
    }
    return count;
  });
});

const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/learnings.html`);
  await page.waitForSelector('#pair .tokens');
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  for (const cutoff of [5, 7, 3, 5]) {
    const button = page.locator('#threshold button').filter({ hasText: String(cutoff) });
    await button.press('Space');
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    const scores = matches.map((rows) => rows.filter((n) => n >= cutoff).length);
    const totals = scores.map((n) => `${n}/${models.length}`);
    assert.deepEqual(await page.locator('#nouns a span:last-child').allTextContents(), totals);
    for (const word of ['sicily', 'italy', 'july']) {
      await page.locator('#words button').filter({ hasText: word }).click();
      const expected = [word, 'family', 'easterly', 'weekly', 'monthly', 'yearly'];
      const labels = await page.locator('#survey span').allTextContents();
      assert.deepEqual(
        labels.map((s) => s.toLowerCase()),
        expected,
      );
      assert.deepEqual(
        await page.locator('#survey .bars b').allTextContents(),
        expected.map((w) => totals[nouns.indexOf(w)]),
      );
      const higher = scores.filter((s) => s > scores[nouns.indexOf(word)]).length;
      assert.equal(await page.textContent('#survey p b'), `${higher} of ${nouns.length} nouns`);
    }
  }
  const disclosure = page.locator('#investigate');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await disclosure.press('Enter');
  await page.locator('#study').waitFor();
  assert.ok(
    await disclosure.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return document.activeElement === el && box.top >= 0 && box.bottom <= innerHeight;
    }),
  );
  await page.keyboard.press('Tab');
  assert.ok(
    await page
      .locator('#study summary')
      .first()
      .evaluate((el) => document.activeElement === el),
  );
  assert.deepEqual(requests, []);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.keyboard.press('Enter');
  const weekly = page.locator('#nouns a', { hasText: /^weekly/ });
  await weekly.press('Enter');
  await page.locator('#chart').waitFor();
  assert.equal(await page.textContent('#anchor'), 'weekly');
  await page.goBack();
  await weekly.waitFor();
  assert.equal(await page.textContent('#words [aria-pressed=true]'), 'july');
  assert.ok(await weekly.evaluate((row) => document.activeElement === row));
  await page.keyboard.press('Tab');
  assert.ok(await page.locator('#nouns a', { hasText: /^monthly/ }).evaluate((row) => document.activeElement === row));
  console.log('Study checked against raw lists', nouns.length, 'nouns across', models.length, 'models');
} finally {
  await browser?.close();
  await server.close();
}
