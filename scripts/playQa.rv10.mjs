/** Review 2: save and Continue after a real-time-driven advance (the store tick the game loop calls) and after the page's own loop; then the Continue card, the dome card. */
export async function play(A) {
  const { page, st, shot, note, wizard, click, realTime, out, port } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  await page.setViewportSize({ width: 1280, height: 800 });
  await wizard({ region: 'Appalachia', difficulty: 'Standard', lotPick: 'first', mode: 'Scenario', scenario: { kind: 'grid_down', peace: '3 years' } });
  for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(250); }
  await click(/^Start$/);
  // real-time driven: the clock runs through tick()
  const r = await realTime(40, 3); note('REALTIME ' + JSON.stringify(r));
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  const before = await st(); note('BEFORE ' + JSON.stringify({ day: before.day, money: before.money, people: before.people }));
  const exact = await page.evaluate(() => window.__cb.game.getState().game.clock.t); note('clock.t before ' + exact);
  await page.waitForTimeout(6000);   // autosave interval
  await page.goto(`http://localhost:${port}/?lowrender`); await page.waitForTimeout(6000);
  await shot('reload-continue'); note('RELOAD TEXT ' + (await txt()).slice(0, 800));
  const cont = await click(/Continue|Resume/); note('clicked continue ' + cont); await page.waitForTimeout(3000);
  const after = await st().catch(() => null); note('AFTER ' + JSON.stringify(after && { day: after.day, money: after.money, people: after.people }));
  const exact2 = await page.evaluate(() => window.__cb.game?.getState().game.clock.t).catch(() => null); note('clock.t after ' + exact2);
  await shot('after-continue');
  // second round: advance() then real-time, then explicit save from the menu
  await page.evaluate(() => window.__cb.game.getState().advance(25)); await realTime(12, 3); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  const b2 = await page.evaluate(() => window.__cb.game.getState().game.clock.t); note('clock.t before 2nd reload ' + b2);
  await page.waitForTimeout(6000);
  await page.goto(`http://localhost:${port}/?lowrender`); await page.waitForTimeout(6000);
  note('RELOAD2 TEXT ' + (await txt()).slice(0, 600)); await shot('reload2-continue');
  await click(/Continue|Resume/); await page.waitForTimeout(3000);
  const a2 = await page.evaluate(() => window.__cb.game?.getState().game.clock.t).catch(() => null); note('clock.t after 2nd ' + a2);
  // does the page's own loop run? (lowrender draws on request only; check the clock moves by itself at 3x for 6 s)
  await page.evaluate(() => window.__cb.game.getState().setSpeed(3)); const t0 = await page.evaluate(() => window.__cb.game.getState().game.clock.t); await page.waitForTimeout(6000);
  const t1 = await page.evaluate(() => window.__cb.game.getState().game.clock.t); note(`OWN LOOP 6 s at 3x: ${t0} -> ${t1}`);
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
}
