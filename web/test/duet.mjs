// Exercise the exchange in separate profiles, with a private clipboard stub.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const base = new URL('compare.html', process.argv[2] || 'http://127.0.0.1:4173/');
const read = (file) => readFileSync(new URL(`../dist/data/${file}`, import.meta.url));
const { words } = JSON.parse(read('words.json'));
const tables = JSON.parse(read('models.json')).models.map((m) => read(m.nn));
function count(word, pick) {
  const offset = words.indexOf(word) * 20;
  assert.ok(offset >= 0 && words.includes(pick));
  return tables.filter((t) => {
    for (let i = 0; i < 20; i += 2) if (words[t.readUInt16LE(offset + i)] === pick) return true;
    return false;
  }).length;
}
const browser = await chromium.launch();
const leaks = [],
  errors = [];
async function player(url, width = 390, scale = 100) {
  const page = await browser.newPage({
    viewport: { width, height: width === 320 ? 568 : 844 },
    hasTouch: width < 1000,
    isMobile: width < 1000,
    reducedMotion: width < 1000 ? 'reduce' : 'no-preference',
  });
  page.setDefaultTimeout(7000);
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.origin !== base.origin || u.search || u.hash || /[?#]/.test(r.headers().referer ?? '')) leaks.push(r.url());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text;
        },
      },
    }),
  );
  await page.addInitScript(
    (mobile) =>
      Object.defineProperty(navigator, 'share', {
        value: mobile
          ? async (data) => {
              if (window.stopShare) throw new DOMException('Stop', window.stopShare);
              window.sent = data;
            }
          : undefined,
      }),
    width < 1000,
  );
  await page.goto(url);
  await page.evaluate((n) => {
    document.documentElement.style.fontSize = `${n}%`;
  }, scale);
  return page;
}
async function copy(p, s = '#invite') {
  await p.locator(s).click();
  const link = await p.evaluate(() => window.copied.split('\n').at(-1));
  assert.ok(link.startsWith(`${base}#duet=`));
  return link;
}
const card = '#duet section:visible';
async function play(page, bits) {
  await page.locator(card).waitFor();
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  const list = [];
  for (const [i, bit] of [...bits].entries()) {
    const word = await page.locator(`${card} h2`).textContent();
    assert.equal(await page.locator('#round').textContent(), `${i + 1} / 5`);
    assert.equal(await page.locator('#pairing').isVisible(), false);
    assert.equal(await page.locator('#duet-line polyline').last().getAttribute('points'), '');
    const pick = page.locator(`${card} button`).nth(+bit);
    const { width, height } = await pick.boundingBox();
    assert.ok(width >= 44 && height >= 44);
    list.push([word, await pick.textContent()]);
    if (page.viewportSize().width >= 1000) await pick.press('Enter');
    else await pick.tap();
    if (i === 1) {
      await page.locator('#previous').click();
      assert.equal(await page.locator(`${card} h2`).textContent(), word);
      await pick.click();
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  }
  assert.deepEqual(requests, []);
  await page.locator('#pairing').waitFor();
  return list;
}
try {
  const literal = await player(`${base}#duet=0`);
  const label = '<em>word</em>';
  await literal.locator(`${card} h2`).evaluate((el, text) => {
    el.textContent = text;
  }, label);
  await play(literal, '01011');
  assert.equal(await literal.locator('#thread b').first().textContent(), label);
  assert.equal(await literal.locator('#line-words span').first().textContent(), label);
  await literal.close();
  for (const deck of [0, 1, 2, 3]) {
    const sender = await player(deck ? `${base}#duet=${deck}` : `${base}#w=blue`);
    if (!deck) {
      await sender.locator('#chart button').first().waitFor();
      await sender.locator('.duet-launch').click();
    }
    const host = await play(sender, '01011');
    const counts = host.map(([w, p]) => `${count(w, p)}/${tables.length}`);
    assert.deepEqual(await sender.locator('#thread span:last-child').allTextContents(), counts);
    assert.deepEqual(
      await sender.locator('#line-words span').allTextContents(),
      host.map((row) => row[0]),
    );
    await sender.evaluate(() => {
      window.stopShare = 'AbortError';
    });
    await sender.locator('#send-duet').tap();
    assert.equal(await sender.evaluate(() => window.copied || window.sent), undefined);
    await sender.evaluate(() => {
      window.stopShare = '';
    });
    await sender.locator('#send-duet').tap();
    const invitation = await copy(sender);
    assert.equal(await sender.evaluate(() => window.sent.url), invitation);
    assert.equal(invitation, `${base}#duet=${deck}.01011`);
    const guest = await player(invitation, 320, 200);
    const picks = await play(guest, '10010');
    await guest.locator('#send-duet').tap();
    await guest.evaluate(() => {
      window.stopShare = 'NotAllowedError';
    });
    await guest.locator('#send-duet').tap();
    await guest.locator('#send-duet').waitFor({ state: 'hidden' });
    assert.equal(await guest.evaluate(() => window.copied), undefined);
    const result = await copy(guest);
    assert.equal(await guest.evaluate(() => window.sent.url), result);
    assert.equal(await copy(guest, '#forward'), `${base}#duet=${deck}.10010`);
    assert.equal(result, `${invitation}.10010`);
    const receipt = await player(result, 1440);
    await receipt.locator('#pairing').waitFor();
    assert.equal(await receipt.locator('#send-duet').isVisible(), false);
    assert.equal(await receipt.locator('.columns .friend').textContent(), 'Invite');
    assert.equal(await receipt.locator('#mine').textContent(), 'Reply');
    for (const p of [guest, receipt]) {
      assert.equal(await p.locator('#thread .together').count(), 2);
      assert.match(await p.locator('#pairing h2').textContent(), /^2 of 5/);
      assert.deepEqual(
        await p.locator('#thread span:last-child').allTextContents(),
        host.map((r) => r[1]),
      );
      assert.deepEqual(
        await p.locator('#thread span:nth-child(2)').allTextContents(),
        picks.map((r) => r[1]),
      );
    }
    if (!deck) {
      await sender.locator('.exit').click();
      await sender.locator('#anchor:text-is("blue")').waitFor();
    }
    assert.equal(await receipt.locator('#sets a:visible').count(), 3);
    assert.equal(await receipt.locator(`#sets a[href="#duet=${deck}"]`).isVisible(), false);
    await receipt.locator(`#sets a[href="#duet=${(deck + 1) % 4}"]`).click();
    const more = await play(receipt, '10100');
    assert.notEqual(more[0][0], host[0][0]);
    assert.deepEqual(
      await receipt.locator('#thread span:last-child').allTextContents(),
      more.map(([w, p]) => `${count(w, p)}/${tables.length}`),
    );
    if (!deck) {
      // Returning to the invitation starts a new reply in the same document.
      await guest.locator('#sets a:visible').first().tap();
      await guest.locator(card).waitFor();
      await guest.goBack();
      await guest.locator('#duet.invited').waitFor();
      await play(guest, '01101');
      assert.equal(await guest.locator('#forward').textContent(), 'Invite another friend');
    }
    await Promise.all([sender, guest, receipt].map((p) => p.close()));
  }
  assert.deepEqual(leaks, []);
  assert.deepEqual(errors, []);
  console.log('Four sets, all 40 model counts, correction, fresh invitation, reply and new invite passed.');
} finally {
  await browser.close();
}
