// Run against a local preview with real neighbours. All invitations stay in isolated browser contexts.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const start = new URL('journey.html?from=moon&to=ocean&m=mixtral-8x7b-v0.1', process.argv[2] || 'http://127.0.0.1:4173/');
const browser = await chromium.launch();
const errors = [];

async function player(url) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true });
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      value: async ({ text }) => {
        window.invite = text;
      },
    });
  });
  const response = await page.goto(url.href);
  if (url.hash) assert.equal(new URL(response.url()).search, '');
  await page.locator('#options button').first().waitFor();
  return page;
}

async function finish(page, detour = false) {
  for (const word of detour ? ['moons', 'moon', 'sky', 'sea'] : ['sky', 'sea']) {
    await page.locator(`#options [aria-label~="${word}"]`).tap();
  }
  await page.locator('#options .goal').tap();
  await page.locator('#finish').waitFor();
}

async function invite(page, score) {
  await page.locator('#share').tap();
  const text = await page.evaluate(() => window.invite);
  assert.doesNotMatch(text, /\b(moons|sky|sea)\b/i);
  if (score) assert.match(text, score === 3 ? /match me/ : /beat me/);
  const url = new URL(text.split('\n').at(-1));
  assert.equal(url.search, '');
  assert.equal(url.hash, `#${start.search.slice(1)}${score ? `&score=${score}` : ''}`);
  return url;
}

try {
  const host = await player(start);
  await invite(host);
  await finish(host, true);
  const challenge = await invite(host, 5);
  const guest = await player(challenge);
  assert.equal(await guest.textContent('#theirs'), '5');
  await guest.locator('#options [aria-label~="sky"]').tap();
  assert.equal(await guest.textContent('#mine'), '1');
  await guest.locator('#undo').press('Enter');
  assert.equal(await guest.textContent('#mine'), '0');
  await finish(guest);
  assert.equal(await guest.textContent('#result'), 'You won by 2');
  const reply = await invite(guest, 3);
  await host.goto(reply.href);
  await host.getByText('They won by 2', { exact: true }).waitFor();
  await host.locator('#reset').press('Enter');
  await finish(host);
  assert.equal(await host.textContent('#result'), 'You tied!');
  await host.locator('#score').tap();
  const [image] = await Promise.all([host.waitForEvent('download'), host.locator('#save').tap()]);
  assert.equal(image.suggestedFilename(), 'journey-moon-ocean.png');
  assert.equal(await image.failure(), null);
  assert.deepEqual(errors, []);
  console.log('Challenge, reply, replay, tie and postcard passed');
} finally {
  await browser.close();
}
