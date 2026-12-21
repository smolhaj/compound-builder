/** Weekly-ask visibility frames (kincards94): start a Cozy place, run to day 14, shoot the bar mark, then open Supplies > Farm.   flock /tmp/cb.lock node scripts/playQa.mjs weekask <outDir> [port] */
export async function play(A) {
  const { page, shot, note, wizard, click } = A;
  await wizard({ region: 'Mountain West', difficulty: 'Cozy', lotPick: 'first', mode: 'Scenario', scenario: { kind: 'grid_down', peace: '18 months' }, kin: 0, extra: {} });
  for (let i = 0; i < 4; i++) { const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]'); if (!(await nx.count())) break; await nx.first().click(); await page.waitForTimeout(300); }
  await click(/^Start( the clock)?$/);
  await page.evaluate(() => { const gs = window.__cb.game.getState(); gs.setSpeed(0); });
  // the bar's calm-start rule hides marks until something is built: put a garden down as a finished building
  await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.structures.push({ id: 'wk1', kind: 'garden', x: -5, z: 6, rot: 0, stage: 99, done: 1, supplied: true, finishedAt: 0 }); g.clock.t = 8.2; return { game: g }; }));
  for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__cb.game.getState().advance(1)); }
  const ask = await page.evaluate(() => window.__cb.game.getState().game.weekly?.ask?.title ?? null);
  note('ask now: ' + ask);
  await page.mouse.move(640, 300); await shot('bar-before');
  await page.keyboard.press('s'); await page.waitForTimeout(700); await shot('supplies-open'); await page.locator('[data-testid=page-chip-season]').click(); await page.waitForTimeout(500); await shot('season-page');
  note('TEXT: ' + (await page.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, 1500));
}
