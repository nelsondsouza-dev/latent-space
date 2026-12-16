// Run against a real-data preview. Only the test runner reads the Map vocabulary.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const start = new URL('journey.html#from=moon&to=ocean&m=mixtral-8x7b-v0.1&score=5', process.argv[2] || 'http://127.0.0.1:4173/');
const index = await (await fetch(new URL('research/index.json', start))).json();
const vocab = await (await fetch(new URL('data/words.json', start))).json();
assert.deepEqual(index.words, vocab.words, 'Every word must keep its neighbour row and saved progress ID');

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const requests = [];
  page.on('request', (r) => requests.push(new URL(r.url())));
  await page.goto(start.href);
  await page.locator('#options button').first().waitFor();
  assert.equal(requests.filter((r) => r.pathname === '/research/index.json').length, 1);
  assert(!requests.some((r) => r.pathname === '/data/words.json' || r.search));
  assert.deepEqual(
    requests.filter((r) => r.pathname.endsWith('.nn.bin')).map((r) => r.pathname),
    ['/data/mixtral-8x7b-v0.1.nn.bin'],
  );
  const count = requests.length;
  await page.locator('#options [aria-label~="sky"]').tap();
  assert.equal(await page.textContent('#current'), 'sky');
  assert.equal(requests.length, count);

  for (const words of [index.words.slice(1), [index.words[1], ...index.words.slice(1)]]) {
    await page.route('**/research/index.json', (route) => route.fulfill({ json: { ...index, words } }));
    await page.reload();
    await page.locator('#loading a').waitFor();
    assert(await page.locator('#game').isHidden());
    await page.unroute('**/research/index.json');
    await page.locator('#loading a').press('Enter');
    await page.locator('#options button').first().waitFor();
    assert.equal(new URL(page.url()).hash, start.hash);
    assert.equal(await page.textContent('#theirs'), '5');
    assert.equal(await page.textContent('#current'), 'sky');
  }
  console.log('Journey word order, single-model opening, local move and challenge recovery passed');
} finally {
  await browser.close();
}
