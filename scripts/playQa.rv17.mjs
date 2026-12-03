/** Review 2: explicit Save from the top menu after a tick-driven stretch (mid-day), reload, Continue: is the exact clock restored? Then the same without pressing Save. */
export async function play(A) {
  const { page, st, shot, note, wizard, click, realTime, out, port } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const t = () => page.evaluate(() => window.__cb.game?.getState().game.clock.t);
  await page.setViewportSize({ width: 1280, height: 800 });
  await wizard({ region: 'Appalachia', difficulty: 'Standard', lotPick: 'first', mode: 'Scenario', scenario: { kind: 'grid_down', peace: '3 years' } });
  for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(250); }
  await click(/^Start$/);
  await realTime(31, 3); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  const a = await t(); note('clock after tick stretch ' + a);
  await page.locator('[data-testid=top-menu]').click(); await page.waitForTimeout(300); await shot('menu');
  note('MENU buttons ' + (await page.getByRole('button').allInnerTexts()).join(' / ').slice(0, 600));
  const saved = await click(/^Save$/); note('clicked Save ' + saved); await page.waitForTimeout(800); await shot('after-save'); note('AFTER SAVE TEXT ' + (await txt()).slice(-500));
  await page.goto(`http://localhost:${port}/?lowrender`); await page.waitForTimeout(6000);
  await click(/Continue/); await page.waitForTimeout(3000);
  note('clock after Save + reload + Continue ' + await t() + ' (before ' + a + ')');
  await shot('recap-after-save');
  note('RECAP ' + (await txt()).slice(0, 400));
}
