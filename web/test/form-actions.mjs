import assert from 'node:assert/strict';

// Google's tag reports a form's resolved action as form_destination when a visitor touches or submits a form. A form with no action
// resolves to the page address, hash and query included, so every form needs an explicit action without either.
export async function checkFormActions(context) {
  const page = await context.newPage();
  const pages = [
    '/explore.html?w=rainbow#m=llama-3.1-70b&w=rainbow',
    '/compare.html#w=rainbow&track=rainbows&m=llama-3.1-70b',
    '/compare.html#duet=0.01011.10010',
    '/journey.html?from=moon&to=ocean&m=mixtral-8x7b-v0.1',
    '/learnings.html#example=july&step=7',
    '/leaderboard.html?from=moon&to=ocean',
  ];
  for (const address of pages) {
    await page.goto(address);
    const forms = await page.evaluate(() =>
      [...document.forms].map((form) => ({ id: form.id || form.className || form.parentElement?.id, action: form.action })),
    );
    for (const form of forms) assert.match(form.action, /^[^?#]*$/, `${address}: form ${form.id} has action ${form.action}`);
    assert.ok(!forms.some((form) => /rainbow|moon|ocean|july|01011/.test(form.action)), `${address}: a form action carries words`);
  }
  await page.close();
}
