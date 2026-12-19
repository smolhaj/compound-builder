/**
 * UI polish frames: the new-game first view, the goal card with its hurt line, a staked building (the Projects drawer must stay shut), and a click-pick (it opens).
 *   flock /tmp/cb.lock node scripts/playQa.mjs ui45 <outDir> [port]
 */
export async function play(A) {
  const { page, shot, note } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  await page.goto(`http://localhost:${A.port}/?lowrender&looktier=high`);
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.goto(`http://localhost:${A.port}/?lowrender&looktier=high`);
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /New game/ }).first().click();
  await page.getByText('1. Region').waitFor();
  for (let i = 0; i < 2; i++) { await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(500); if (i === 1) break; const cards = page.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ }); if (await cards.count()) await cards.first().click(); }
  await page.getByRole('button', { name: 'Buy it and start' }).click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
  await page.waitForTimeout(1500);
  await shot('first-view'); note('FIRST: ' + (await txt()).slice(0, 700));
  for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(400); }
  await shot('hud-up');
  // the board's threat line, whoever is hurt at the start
  const board = await page.evaluate(async () => { const m = await import('/src/sim/compoundBoard.ts'); return m.compoundBoard(window.__cb.game.getState().game).threats.map(t => t.text); }).catch(e => 'n/a ' + e.message);
  note('THREATS: ' + JSON.stringify(board));
  // hurt someone so the line shows (the start state may not)
  await page.evaluate(() => { const g = window.__cb.game.getState().game; g.personState[0].needs.hurt.push({ what: 'sprained ankle', sev: 30 }); window.__cb.game.setState({ game: { ...g } }); });
  await page.waitForTimeout(500); await shot('hurt-line');
  // stake a building through the store (what the placement tool does)
  const id = await page.evaluate(() => { const gs = window.__cb.game.getState(); gs.plan('cabin', 6, 6, 0); return window.__cb.game.getState().selected; });
  await page.waitForTimeout(800); await shot('after-stake'); note('STAKED sel=' + id + ' ' + (await txt()).slice(0, 300));
  await page.evaluate(id => window.__cb.game.getState().select(id), id); await page.waitForTimeout(800); await shot('after-click-pick');
}
