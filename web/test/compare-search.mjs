// Run from web/ after building. Search and replay should only request static assets.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { prepare } from './ui-fixtures.mjs';

const browser = await chromium.launch();
try {
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true, reducedMotion: 'reduce' });
    page.setDefaultTimeout(5000);
    await prepare(page.context());
    const ready = (word) => page.locator(`#result b:text-is("${word}")`).waitFor();
    const anchor = page.locator('#anchor');
    const input = page.locator('#search input');
    async function search(word) {
      await anchor.tap();
      await input.fill(word);
      await input.press('Enter');
    }
    const legacyRefs = [];
    page.on('request', (r) => {
      if (r.headers().referer?.includes('w=sicily')) legacyRefs.push(r.url());
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/compare.html?w=sicily`);
    await ready('sicily');
    assert.deepEqual(legacyRefs, []);
    const requests = [];
    page.on('request', (r) => requests.push(r));
    await anchor.tap();
    await input.fill('zzzzzzqx');
    await page.locator('#matches small').waitFor();
    await input.fill('italy');
    assert.equal(requests.length, 0);
    await input.press('Enter');
    await ready('italy');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].resourceType(), 'fetch');
    assert.match(new URL(requests[0].url()).pathname, /^\/research\/[a-f0-9]{16}-\d+\.bin$/);
    assert.ok(await anchor.evaluate((el) => el === document.activeElement));
    await page.locator('#chart button[aria-pressed=false]').first().tap();
    const link = page.url();
    const tracked = await page.textContent('#result b');
    await anchor.tap();
    await input.fill('jul');
    await page.locator('#matches a:text-is("july")').tap();
    await ready('july');
    await page.goBack();
    await ready('italy');
    assert.equal(page.url(), link);
    assert.equal(await page.textContent('#result b'), tracked);
    await page.goForward();
    await ready('july');
    await page.reload();
    await ready('july');

    // A late answer must not overwrite a more recent search.
    const height = () => page.locator('#chart').evaluate((el) => el.offsetHeight);
    const before = await height();
    const delayed = Promise.withResolvers();
    await page.route('**/research/*.bin', (route) => delayed.resolve(route), { times: 1 });
    await search('sicily');
    await page.getByText('Loading neighbours…').waitFor();
    assert.equal(await height(), before);
    assert.equal(await page.locator('#chart').isVisible(), false);
    const held = await delayed.promise;
    await search('italy');
    await ready('italy');
    const finished = page.waitForEvent('requestfinished', (request) => request === held.request());
    await held.continue();
    await finished;
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await ready('italy');

    await page.route('**/research/*.bin', (route) => route.fulfill({ status: 503 }), { times: 1 });
    await search('july');
    await page.getByRole('button', { name: 'Try again' }).tap();
    await ready('july');

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    for (const [width, height, word] of [
      [320, 568, 'sicily'],
      [568, 320, 'italy'],
    ]) {
      await page.setViewportSize({ width, height });
      const inView = async (target) => {
        const box = await target.boundingBox();
        assert.ok(box.y >= 0 && box.y + box.height <= height, `${target} at ${width}×${height}`);
      };
      await anchor.tap();
      await input.fill(word);
      const first = page.locator('#matches a').first();
      await inView(input);
      await inView(first);
      assert.match(await first.evaluate((el) => getComputedStyle(el).boxShadow), /inset/);
      await input.press('Enter');
      await ready(word);
      await inView(page.locator('#result'));
    }
    await search('july');
    await ready('july');
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const focusedWordVisible = () =>
      anchor.evaluate((el) => {
        const { outlineWidth, outlineOffset } = getComputedStyle(el);
        const ring = parseFloat(outlineWidth) + parseFloat(outlineOffset);
        const { top, bottom } = el.getBoundingClientRect();
        return el === document.activeElement && ring > 0 && top >= ring && bottom + ring <= innerHeight;
      });
    assert.ok(await focusedWordVisible(), 'Rotation clipped the focused word');
    await page.goBack();
    await ready('italy');
    assert.ok(await focusedWordVisible(), 'Back clipped the focused word');
    assert.ok(await page.locator('#result').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight));
    assert.equal(requests.filter((r) => r.isNavigationRequest()).length, 1, 'Only reload should request a document');
    for (const r of requests) {
      assert.equal(new URL(r.url()).search, '');
      assert.doesNotMatch(r.headers().referer ?? '', /[?#]/);
    }
    // Neither field in a shared link should be interpreted as markup.
    const marker = '<span data-unknown-word>unknown</span>';
    const dialogs = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.type());
      void dialog.dismiss();
    });
    for (const word of [marker, 'sicily']) {
      const params = new URLSearchParams({ w: word, track: marker });
      await page.goto(new URL(`#${params}`, page.url()).href);
      await page.locator('#unavailable a').waitFor();
      await page
        .locator('#unavailable h1')
        .filter({ hasText: word === marker ? 'unavailable' : 'neighbour' })
        .waitFor();
      assert.equal(await page.locator('#lists').isVisible(), false);
      assert.equal(await page.locator('[data-unknown-word]').count(), 0);
      assert.deepEqual(dialogs, []);
    }
    await page.goto(new URL('#w=%20SiCiLy%20', page.url()).href);
    await ready('sicily');
    assert.equal(await anchor.textContent(), 'sicily');
    assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('w'), 'sicily');
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
