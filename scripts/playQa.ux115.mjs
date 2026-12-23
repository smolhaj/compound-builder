/**
 * UX 115 frames: the first-hour card rows and the setup words, same states on main and on the branch.
 *   DIFF=Hardcore REGION=Plains ACRES=40 PW_W=1512 PW_H=860 flock /tmp/cb.lock node scripts/playQa.mjs ux115 <outDir> [port]
 * Frames: wizard land + family (w-*.png), day 0, placed (Place all), ordered, the idle-cash food goal, a low-cash order for the crew-wage question.
 */
export async function play(A) {
  const { page, st, shot, note, wizard, click, frameCamp, orderPlans } = A;
  const card = () => page.evaluate(() => document.querySelector('[data-testid="todo-card"]')?.innerText.replace(/\n+/g, ' | ') ?? null);
  // the rich-start cards sit under the lifestyle tiles on the land step: one frame of them before the real walk
  await page.goto(`http://localhost:${A.port}/?new&lowrender`);
  await page.getByText('1. Region').waitFor();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.locator('[data-testid=rich-starts]').scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(400); await page.screenshot({ path: `${A.out}/w-rich.png` });
  const wish = process.env.ACRES ? [`${process.env.ACRES}`] : undefined;
  await wizard({ region: process.env.REGION || undefined, difficulty: process.env.DIFF || 'Standard', lotPick: process.env.LOT || 'bare', extra: wish ? { wish } : undefined });
  if (!process.env.IDLE) await page.evaluate(() => { const gs = window.__cb.game, g = structuredClone(gs.getState().game); g.structures = g.structures.filter(s => !s.pre); for (const k of ['house', 'barn', 'well', 'septic']) delete g.site.improvements[k]; gs.setState({ game: g }); });
  await frameCamp(); await page.waitForTimeout(400);
  await shot('day0'); note('CARD day0 ' + await card());
  for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(300); }
  await click(/^Start$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0)); await page.mouse.move(640, 300);
  if (process.env.IDLE) { await idle(); return; }
  const primary = page.locator('[data-testid=todo-primary]');
  if (await primary.count()) { await primary.first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(900); }
  await shot('proposal'); note('CARD proposal ' + await card());
  await click(/^Place all$/); await page.waitForTimeout(700); await page.mouse.move(640, 300);
  await shot('placed'); note('CARD placed ' + await card());
  for (let i = 0; i < 2; i++) { const b = page.getByRole('button', { name: /Order what the plans need|Order and hire a crew/ }); if (await b.count() && await b.first().isEnabled()) { await b.first().click(); await page.waitForTimeout(700); const y = page.getByRole('button', { name: /Do it anyway|^Yes|Confirm/ }); if (await y.count()) await y.first().click().catch(() => {}); await page.waitForTimeout(500); } }
  await page.mouse.move(640, 300); await shot('ordered'); note('CARD ordered ' + await card());
  await idle();
  async function idle() {
  await page.evaluate(async () => {
    const gs = window.__cb.game, g = structuredClone(gs.getState().game);
    g.clock.t = Math.max(g.clock.t, 5.5); g.disaster.phase = 'peace'; g.money = 400000; g.stock.canned = 0; g.stock.staples = 5; g.orders = [];
    gs.setState({ game: g });
    const f = await import('/src/store/feelStore.ts'); const all = ['roof', 'water', 'food', 'power', 'drive', 'fence'];
    f.useFeelStore.getState().setGoals({ seen: all, done: all }, null);
  });
  await page.waitForTimeout(900); await page.mouse.move(640, 300); await shot('idle-food'); note('CARD idle-food ' + await card());
}
}
