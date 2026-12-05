/**
 * First ten minutes, part 3: the menu's New game (does it warn?), then a do-nothing family to the game-over card, and Start again.
 *   node scripts/playQa.mjs firstrun3 <outDir> [port]
 */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, click, handleGate } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const hdr = async tag => note(`${tag}: ` + (await txt()).slice(0, 900));
  await wizard({ region: 'Mountain West', difficulty: 'Hardcore', lotPick: 'first', mode: 'Scenario', scenario: { kind: 'grid_down', peace: '18 months' } });
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Menu' }).first().click(); await page.waitForTimeout(400);
  await page.getByText('New game', { exact: true }).first().click(); await page.waitForTimeout(900); await shot('menu-new-game'); await hdr('MENU-NEW');
  const s0 = await st(); note('after menu New game: setup=' + s0.setup);
  if (s0.setup) { await click(/^Back$|^Cancel$|^Close$/); await page.waitForTimeout(500); await page.keyboard.press('Escape'); await page.waitForTimeout(500); await shot('after-cancel'); note('after cancel: ' + JSON.stringify(await st())); }
  if (process.env.FR_EARLY) { await page.keyboard.press('Shift+Slash'); await page.waitForTimeout(700); await shot('help-qmark'); await hdr('QMARK'); await page.keyboard.press('Escape'); await page.keyboard.press('F1'); await page.waitForTimeout(700); await shot('help-f1'); await hdr('F1'); return; }
  const policy = { stance: () => [/^Bring them in/, /^Open the house/, /^Defend/, /^Hide(?! panels)/, /^Turn them away/, /^Send them on/], shotGate: () => false };
  const gateGeneric = async () => {   // any decision card: the first button inside the card, else the Watch / Continue ones
    const b = page.locator('[data-testid^=stance-]').first();
    if (await b.count()) { await b.click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(200); }
  };
  let shotGate = false, n = 0;
  for (let i = 0; i < 3000; i++) {
    const s = await st();
    if (s.ending) break;
    if (s.pending || s.cutscene || s.aftermath || s.card) {
      if (!shotGate && s.pending) { shotGate = true; await page.waitForTimeout(1000); await shot('first-card'); await hdr('FIRSTCARD'); }
      if (s.pending && !s.cutscene) { await gateGeneric(); }
      await handleGate(await st(), policy).catch(() => {});
      if (++n > 40) break;
      continue;
    }
    await page.evaluate(() => window.__cb.game.getState().advance(5));
  }
  const s = await st(); note('end state ' + JSON.stringify(s));
  await shot('card'); await hdr('CARD');
  note('card buttons: ' + await page.evaluate(() => [...document.querySelectorAll('button')].map(b => (b.innerText || '').trim()).filter(Boolean).join(' / ')));
  if (s.ending) { if (await click(/^New game$|Start again|Begin again|Try again/)) { await page.waitForTimeout(900); await shot('restart'); await hdr('RESTART'); } else issue('no restart button on the card'); }
}
