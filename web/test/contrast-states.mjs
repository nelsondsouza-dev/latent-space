// Requires playwright-core and its Chromium. Run against a local production build with real data.
// PLAYWRIGHT_CORE=/path/to/playwright-core node test/contrast-states.mjs http://127.0.0.1:4173/
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const browser = await chromium.launch({
  args: ['--enable-gpu', '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface', '--ignore-gpu-blocklist'],
});
try {
  const audit = readFileSync(new URL('./rendered-contrast.js', import.meta.url), 'utf8');
  const base = new URL('/', process.argv[2] || 'http://127.0.0.1:4173/').href;
  const errors = new Set(),
    counts = {};
  let states = 0;
  for (const width of [390, 1280])
    for (const colorScheme of ['light', 'dark']) {
      const p = await browser.newPage({ viewport: { width, height: 844 }, colorScheme, reducedMotion: 'reduce', hasTouch: width === 390 });
      p.setDefaultTimeout(8000);
      p.on('pageerror', (e) => errors.add(e.message));
      async function measure(state) {
        await p.waitForTimeout(state === 'unknown' ? 630 : 230);
        states++;
        try {
          const res = await p.evaluate(audit);
          for (const k in res) counts[k] = (counts[k] || 0) + res[k];
        } catch (e) {
          errors.add(`${state} ${e.message.split('\n')[0].slice(0, 245)}`);
        }
      }
      const load = async (url, selector) => {
        await p.goto(base + url);
        await p.waitForSelector(selector);
        await measure(url);
      };
      const checkPicker = async (control) => {
        if (!(await p.evaluate(() => CSS.supports('appearance: base-select')))) return;
        const old = await control.inputValue();
        await control.click();
        await p.waitForSelector('select:open', { state: 'attached' });
        await measure('menu');
        const stats = await control.evaluate((el) => {
          const menu = getComputedStyle(el, '::picker(select)');
          const choices = [...el.options].filter((o) => !o.disabled);
          const trigger = el.getBoundingClientRect();
          return {
            height: parseFloat(menu.height),
            available: Math.max(trigger.top, innerHeight - trigger.bottom),
            targets: choices.every((o) => o.getBoundingClientRect().height >= 44 && o.scrollWidth <= o.clientWidth + 1),
            backgrounds: choices
              .filter((o) => o.selected)
              .every((o) => getComputedStyle(o).backgroundColor !== getComputedStyle(el, '::picker(select)').backgroundColor),
          };
        });
        assert(stats.height > 44 && stats.height <= stats.available + 1 && stats.targets && stats.backgrounds, JSON.stringify(stats));
        await p.keyboard.press('Escape');
        assert.equal(await control.inputValue(), old);
        assert.equal(await p.locator('select:open').count(), 0);
      };
      await load('', 'body.ready');
      const intro = p.locator('#watch-intro');
      const aboutIntro = p.locator('#about-map .intro');
      for (const link of [intro, aboutIntro]) {
        assert.equal(await link.getAttribute('href'), 'https://youtu.be/PQtjtt-FNEM');
        assert.equal(await link.getAttribute('target'), '_blank');
        assert.match(await link.getAttribute('rel'), /noopener/);
      }
      for (const [w, h] of width === 390
        ? [
            [320, 568],
            [390, 844],
            [540, 740],
            [541, 740],
            [568, 320],
            [844, 390],
          ]
        : [
            [820, 1180],
            [1280, 844],
            [1440, 900],
          ]) {
        await p.setViewportSize({ width: w, height: h });
        if (w <= 540) {
          assert.equal(await intro.isVisible(), false);
          await p.click('#about');
          assert.ok(await aboutIntro.isVisible());
          await p.keyboard.press('Escape');
          await p.locator('#show-models').press('Enter');
          await p.locator('#map.open .cur').waitFor();
          await p.keyboard.press('Escape');
          assert.ok(await p.locator('#show-models').evaluate((el) => el === document.activeElement));
          continue;
        }
        const fits = await intro.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return (
            r.height >= 44 &&
            r.width >= 44 &&
            r.left >= 0 &&
            r.right <= innerWidth &&
            r.bottom <= innerHeight &&
            el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) &&
            ['#map', '#start-trace', '.site-bar nav'].every((selector) => {
              const other = document.querySelector(selector).getBoundingClientRect();
              return r.bottom <= other.top || r.top >= other.bottom || r.right <= other.left || r.left >= other.right;
            })
          );
        });
        assert(fits, `Watch intro overlaps controls at ${w}×${h}`);
      }
      await p.setViewportSize({ width, height: 844 });
      await p.hover(width <= 540 ? '#show-models' : '#watch-intro');
      await measure('map tools');
      await p.hover('#theme');
      await measure('hover theme');
      await p.keyboard.press('Tab');
      await measure('keyboard');
      await p.click('#tune');
      await measure('settings');
      await checkPicker(p.locator('#partner'));
      await p.focus('#layer');
      await p.keyboard.press('Home');
      await p.waitForFunction(() => document.querySelector('output').textContent.includes('Layer 0'));
      await measure('layer');
      await p.keyboard.press('Escape');
      await p.click('#about');
      await measure('about');
      assert(await aboutIntro.isVisible());
      await p.focus('#about-map .intro');
      await measure('about video focus');
      await p.click('#about');
      await p.click('#start-trace');
      await p.click('#trace-example');
      assert(await intro.isHidden());
      await measure('trace');
      await p.click('#read-trace');
      await measure('guide');
      await p.click('#trace-guide button');
      await p.click('#end-trace');
      await p.fill('#q', 'crane');
      await p.press('#q', 'Enter');
      await p.waitForSelector('#word li');
      assert(await intro.isHidden());
      await measure('word');
      await p.fill('#q', 'new york');
      await p.press('#q', 'Enter');
      await measure('unknown');
      assert.equal(await p.locator('#word.on').count(), 0);
      assert(await p.isVisible('#miss-note'));
      await load('?m=llama-3.2-1b&w=telecommunications&vs=llama-3.1-70b', '#word li');
      if (width === 390) {
        await p.click('.fold');
        assert(!(await p.isVisible('#neighbours')));
        await measure('folded lists');
        await p.click('.fold');
        assert(await p.isVisible('#neighbours'));
      }
      // Keep the two ranks, their words and the connector endpoints legible on narrow phones.
      for (const [w, h] of width === 390
        ? [
            [320, 568],
            [390, 844],
          ]
        : [[width, 844]]) {
        await p.setViewportSize({ width: w, height: h });
        await load('compare.html?w=disproportionately&m=deepseek-r1-distill-qwen-32b&vs=mistral-small-24b-base-2501', '#chart');
        assert.equal(await p.locator('#chart button').count(), 20);
        const split = await p.evaluate(() => {
          const bad = [];
          for (const word of document.querySelectorAll('#chart button span, #anchor')) {
            const text = document.createRange();
            text.selectNodeContents(word);
            if (text.getClientRects().length !== 1 || word.scrollWidth > word.clientWidth) bad.push(word.textContent);
          }
          if (document.documentElement.scrollWidth > innerWidth) bad.push('page overflow');
          const heading = document.querySelector('h1');
          const anchor = document.querySelector('#anchor');
          if (heading.getBoundingClientRect().bottom > anchor.getBoundingClientRect().bottom + 2) bad.push('orphan punctuation');
          return bad;
        });
        assert.deepEqual(split, [], `Long word layout at ${w}px`);
      }
      if (width === 390) {
        for (const size of [
          { width: 320, height: 568 },
          { width: 844, height: 390 },
        ]) {
          await p.setViewportSize(size);
          await p.goto(`${base}compare.html`);
          const row = p.locator('#chart button').first();
          await row.waitFor();
          const before = await row.boundingBox();
          await p.touchscreen.tap(before.x + before.width / 2, before.y + before.height / 2);
          assert.equal(await row.getAttribute('aria-pressed'), 'true');
          assert.equal((await row.boundingBox()).y, before.y, 'Selecting a word moved its row');
        }
        await p.setViewportSize({ width, height: 844 });
      }
      await load('compare.html?w=cat&m=qwen2.5-72b&vs=gemma-3-27b-pt', '#chart');
      await p.click('#chart button:has-text("car")');
      const left = p.locator('.pickers select').first();
      await left.focus();
      await left.selectOption({ label: 'gpt2' });
      await p.waitForSelector('#outside');
      assert(p.url().includes('track=car&'));
      assert(await p.isDisabled('#save'));
      assert((await p.textContent('#result')).includes('19 of 28'));
      assert(await left.evaluate((el) => document.activeElement === el), 'Model change lost keyboard focus');
      if (width === 1280) await p.hover('#chart button.both');
      await measure('outside');
      const right = p.locator('.pickers select').last();
      await right.focus();
      await right.selectOption({ label: 'Qwen2.5-72B' });
      assert(await right.evaluate((el) => document.activeElement === el));
      assert(await p.isEnabled('#save'));
      assert.equal(await p.locator('#chart button[aria-pressed="true"] span').textContent(), 'car');
      assert.equal(await p.textContent('#outside'), '');
      await load('compare.html', '#chart');
      for (const picker of await p.locator('.pickers select').all()) await checkPicker(picker);
      await p.click('#anchor');
      await measure('input');
      await p.press('#search input', 'Escape');
      await p.click('#all summary');
      await measure('all');
      await p.hover('#save');
      await measure('hover save');
      await p.click('#save');
      await p.waitForSelector('a[href$="#notebook"]');
      assert(['/compare', '/compare.html'].includes(new URL(p.url()).pathname));
      await measure('confirmation');
      await p.click('a[href$="#notebook"]');
      await p.waitForSelector('textarea');
      await measure('saved');
      await p.click('#notebook details summary');
      await p.fill('textarea', 'words '.repeat(30));
      await measure('draft');
      await p.click('#investigate');
      for (const picker of await p.locator('#layers select').all()) await checkPicker(picker);
      await p.click('#study details summary');
      await p.click('details.method summary');
      await measure('study');
      await p.click('#fields summary');
      await measure('field');
      await p.click('#fields summary');
      await load('journey.html?from=weather&to=snow&m=deepseek-r1-distill-llama-70b', '#options button');
      await p.click('#help');
      await measure('rules');
      await p.click('#rules button');
      await p.click('#hint');
      await measure('hint');
      await p.click('#options button:has-text("winter")');
      await measure('hop');
      await p.click('#options button:has-text("snow")');
      await measure('win');
      await p.close();
    }
  console.log(states, counts, [...errors]);
  assert.equal(errors.size, 0, 'Rendered contrast or page errors');
} finally {
  await browser.close();
}
