import assert from 'node:assert/strict';

// Each copy button records one share_used with a fixed word and no other parameter.
export async function checkShareEvents(context) {
  const page = await context.newPage();
  const events = [];
  await page.exposeFunction('recordEvent', (name, params) => events.push([name, params]));
  await page.addInitScript(() => {
    window.gtag = (_command, name, params) => window.recordEvent(name, params);
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
  });
  const expect = async (click, where) => {
    events.length = 0;
    await click();
    await page.waitForTimeout(100);
    assert.deepEqual(events, [['share_used', { where }]], `${where} copy button`);
  };
  await page.goto('/compare.html#duet=0');
  for (let i = 0; i < 5; i++) await page.locator('#duet section:visible button').first().click();
  await expect(() => page.locator('#invite').click(), 'duet');
  await page.goto('/compare.html');
  await expect(() => page.locator('#ask').click(), 'quiz');
  await page.goto('/learnings.html');
  await page.locator('#words button').filter({ hasText: 'july' }).click();
  // The gate's stand-in study has one layer per example, which hides the button; the handler is what is under test.
  await page.locator('#copy-step').evaluate((el) => {
    el.hidden = false;
  });
  await expect(() => page.locator('#copy-step').click(), 'view');
  await page.close();
}
