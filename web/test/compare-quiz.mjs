// Exercise a prediction in a fresh browser profile against the built comparison.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const browser = await chromium.launch();
try {
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const player = async () => {
      const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true, reducedMotion: 'reduce' });
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (s) => {
              window.copied = s;
            },
          },
        }),
      );
      page.setDefaultTimeout(5000);
      return page;
    };
    const host = await player();
    await host.goto(`http://127.0.0.1:${server.httpServer.address().port}/compare.html`);
    for (const word of ['sicily', 'ruby']) {
      if (word === 'ruby') await host.locator('#another').tap();
      await host.locator('#ask').tap();
      const text = await host.evaluate(() => window.copied);
      const names = await host.locator('.winner strong').allTextContents();
      const labels = await host.locator('.winner small').allTextContents();
      assert.ok(text.includes(word) && names.every((name) => text.includes(name)));
      const url = new URL(text.split('\n').at(-1));
      assert.equal(url.search, '');
      assert.equal(new URLSearchParams(url.hash.slice(1)).get('w'), word);
      const guest = await player();
      await guest.goto(url.href);
      await guest.locator('#guess[open]').waitFor();
      assert.equal(guest.url(), url.href);
      await guest.reload();
      await guest.locator('#guess[open]').waitFor();
      assert.equal(await guest.locator('#bets b').count(), 0);
      assert.deepEqual(await guest.locator('#bets button').allTextContents(), [...names, 'Tie']);
      await guest.locator('#bets button').last().press('Enter');
      assert.deepEqual(
        await guest.locator('#bets b').allTextContents(),
        labels.map((label) => label.replace('First in ', '')),
      );
      await guest.locator('#pass').tap();
      assert.equal(await guest.evaluate(() => window.copied), text);
      if (word === 'ruby') await guest.keyboard.press('Escape');
      else await guest.getByText('See the lists').click();
      await guest.locator('.winner:focus').waitFor();
      assert.ok(!guest.url().includes('&quiz'));
      await guest.locator('#copy').tap();
      assert.ok(!(await guest.evaluate(() => window.copied)).includes('&quiz'));
      assert.deepEqual(await guest.locator('.winner small').allTextContents(), labels);
      await guest.close();
    }
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
