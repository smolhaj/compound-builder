/** Fight UI 88 frames: HUD chips (1280, 1512, compact at 1000), armed placement ghost before/after pointer move.
 *   flock /tmp/cb.lock node scripts/playQa.mjs fightui88 <outDir> [port] */
export async function play(A) {
  const { page, shot, note, click, wizard } = A;
  await wizard({ region: 'Mountain West', difficulty: 'Cozy', lotPick: 'first', kin: 0 });
  for (let i = 0; i < 4; i++) { const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]'); if (!(await nx.count())) break; await nx.first().click(); await page.waitForTimeout(300); }
  await click(/^Start( the clock)?$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  const chips = () => page.evaluate(() => [...document.querySelectorAll('[data-chip]')].filter(e => e.getBoundingClientRect().width).map(e => `${e.dataset.chip}/${e.dataset.mode}:${e.innerText.replace(/\n/g, ' ')}@${Math.round(e.getBoundingClientRect().right)}`).join(' ; ') + ` | bar scrollW ${document.documentElement.scrollWidth} of ${innerWidth}`);
  await page.mouse.move(640, 300); await page.waitForTimeout(500);
  await shot('chips-1280-calm'); note('CHIPS 1280 calm: ' + await chips());
  await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.stock.fuel = 0.3; g.utilities && (g.utilities.fuelL = 0); return { game: g }; }));
  await page.waitForTimeout(600); await shot('chips-1280-fuel'); note('CHIPS 1280 fuel: ' + await chips());
  for (const [w, h] of [[1512, 860], [1000, 700]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(900); await shot(`chips-${w}`); note(`CHIPS ${w}: ` + await chips()); }
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(700);
  // armed tool: arm with the cursor parked on the farmhouse area, no move
  await page.mouse.move(640, 420); await page.waitForTimeout(300);
  await page.evaluate(() => window.__cb.game.getState().setTool('garden'));
  await page.waitForTimeout(500);
  note('TOOL ' + await page.evaluate(() => window.__cb.game.getState().tool));
  await page.mouse.move(640, 421); await page.waitForTimeout(300); await shot('armed-before-move');
  await page.mouse.move(760, 500, { steps: 6 }); await page.waitForTimeout(400); await shot('armed-after-move');
  await page.mouse.move(520, 380, { steps: 6 }); await page.waitForTimeout(400); await shot('armed-after-move2');
}
