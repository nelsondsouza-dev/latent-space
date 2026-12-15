// Reopen the exact edition and compare visible ranks, including omissions, for every published row.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const browser = await chromium.launch();
try {
  const studies = JSON.parse(readFileSync(new URL('../field-studies.json', import.meta.url), 'utf8')).studies;
  const p = await browser.newPage({ viewport: { width: 375, height: 667 }, reducedMotion: 'reduce' });
  p.setDefaultTimeout(5000);
  await p.goto(new URL('learnings.html#fields', process.argv[2] || 'http://127.0.0.1:4173/').href);
  await p.waitForSelector('#fields');
  // A translated button label must not change the selected example.
  const italy = p.locator('#words button').nth(1);
  await italy.evaluate((el) => {
    el.textContent = 'Italia';
  });
  await italy.click();
  assert.equal(await italy.getAttribute('aria-pressed'), 'true');
  const example = new URL(await p.locator('#compare').getAttribute('href'), p.url());
  assert.equal(example.search, '');
  assert.equal(new URLSearchParams(example.hash.slice(1)).get('w'), 'italy');
  for (const href of await p.locator('a[href*="compare.html"]').evaluateAll((links) => links.map((a) => a.href))) {
    assert.equal(new URL(href).search, '');
  }
  assert.match(await p.locator('#intro h2').textContent(), /Italy/);
  let total = 0;
  for (const [i, s] of studies.entries()) {
    const section = p.locator('#fields .field').nth(i);
    await section.locator('summary').click();
    const counts = await section.locator('table a').evaluateAll((links) => links.map((a) => [a.textContent.replace(' → ', ' '), a.href]));
    assert.equal(counts.length, Object.keys(s.pairs).length);
    const v = await browser.newPage({ viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' });
    v.setDefaultTimeout(3800);
    for (const [key, href] of counts) {
      // Each link must work as a fresh visit, with no previous selection or open disclosure.
      await v.goto('about:blank');
      await v.goto(href);
      await v.waitForSelector('#chart button');
      await v.click('#all summary');
      await v.waitForSelector('#all[open] a b');
      const actual = (await v.locator('#all a b').allInnerTexts()).map((n) => (n === 'Outside ten' ? '-' : n === '#10' ? 'X' : n.slice(1))).join('');
      assert.equal(actual, s.pairs[key], key);
      assert.equal(await v.textContent('#anchor'), key.split(' ')[0]);
      assert.equal(await v.textContent('#result p b:first-child'), key.split(' ')[1]);
      total++;
    }
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    console.log(i + 1, counts.length, total);
    await v.close();
    await section.locator('summary').click();
  }
  await p.close();
  console.log(total, total * 28);
} finally {
  await browser.close();
}
