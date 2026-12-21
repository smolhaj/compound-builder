/**
 * Day-0 scratch gating frames: the first goal card with nobody hurt, with a small knock (no red row), and with a real wound (red row).
 *   flock /tmp/cb.lock node scripts/playQa.mjs scratch52 <outDir> [port]
 */
export async function play(A) {
  const { page, shot, note } = A;
  const card = () => page.evaluate(() => (document.querySelector('[data-testid=todo-card]') ?? document.body).innerText.replace(/\n+/g, ' | ').slice(0, 500));
  const thr = () => page.evaluate(async () => { const m = await import('/src/sim/compoundBoard.ts'); const g = window.__cb.game.getState().game; return JSON.stringify({ t: g.clock.t, threats: m.compoundBoard(g).threats.map(x => x.text), hurt: g.personState.map(p => p.needs.hurt.map(h => h.what + ':' + h.sev)) }); });
  const nudge = async () => { note('BOARD before nudge ' + await thr()); await page.evaluate(() => window.__cb.game.getState().setSpeed(1)); await page.waitForTimeout(1200); await page.evaluate(() => window.__cb.game.getState().setSpeed(0)); await page.waitForTimeout(600); note('BOARD after nudge ' + await thr()); };
  await page.goto(`http://localhost:${A.port}/?lowrender&looktier=high`);
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.goto(`http://localhost:${A.port}/?lowrender&looktier=high`);
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /New game/ }).first().click();
  await page.getByText('1. Region').waitFor();
  for (let i = 0; i < 2; i++) { await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(500); }
  await page.getByRole('button', { name: 'Buy it and start' }).click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
  await page.waitForTimeout(1500);
  const sk = page.locator('[data-testid=welcome-skip]'); if (await sk.count()) await sk.click().catch(() => {});
  await page.getByRole('button', { name: 'Skip the tips' }).click().catch(() => {});
  await shot('a-nobody-hurt'); note('NOBODY: ' + await card());
  await page.evaluate(() => { const g = window.__cb.game.getState().game; g.personState[0].needs.hurt.push({ what: 'a sprain from a fall in the dark', sev: 10 }); window.__cb.game.setState({ game: { ...g } }); });
  await nudge(); await shot('b-small-knock'); note('SMALL KNOCK: ' + await card());
  await page.evaluate(() => { const g = window.__cb.game.getState().game; g.personState[0].needs.hurt.push({ what: 'a deep cut', sev: 30 }); window.__cb.game.setState({ game: { ...g } }); });
  await nudge(); await shot('c-real-wound'); note('REAL WOUND: ' + await card());
}
