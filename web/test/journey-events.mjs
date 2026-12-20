import assert from 'node:assert/strict';

// journey_started fires once per attempt, on its first hop. A page with a stub gtag records the events it sends.
export async function checkJourneyEvents(context) {
  const page = await context.newPage();
  const events = [];
  await page.exposeFunction('recordEvent', (name) => events.push(name));
  await page.addInitScript(() => {
    window.gtag = (_command, name) => window.recordEvent(name);
  });
  await page.goto('/journey.html?from=moon&to=ocean&m=mixtral-8x7b-v0.1');
  await page.locator('#options button').first().waitFor();
  const hop = async () => {
    if ((await page.locator('#options .goal, #options .suggested').count()) === 0) await page.locator('#hint').press('Enter');
    await page.locator('#options .goal, #options .suggested').first().press('Enter');
  };
  await hop();
  await page.locator('#undo').press('Enter');
  await hop();
  while (await page.locator('#board').isVisible()) await hop();
  await page.locator('#reset').press('Enter');
  await hop();
  assert.deepEqual(events, ['journey_started', 'journey_finished', 'journey_started'], 'Undo to the start, or a new attempt, miscounted journey_started');
  // A page that resumes a saved path with hops continues that attempt.
  await page.reload();
  await page.locator('#options button').first().waitFor();
  await page.locator('#options button:not(.goal)').first().press('Enter');
  assert.deepEqual(events, ['journey_started', 'journey_finished', 'journey_started'], 'A resumed attempt reported journey_started');
  await page.close();
}
