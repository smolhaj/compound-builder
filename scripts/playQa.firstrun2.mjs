/**
 * First ten minutes, part 2: keys with panels shown, view settings, Field Guide, save, reload, Continue on the title, a raid warning and the gate,
 * the game-over card and Start again. Run at 1920x1080 with FR_W / FR_H.
 *   FR_W=1920 FR_H=1080 node scripts/playQa.mjs firstrun2 <outDir> [port]
 */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, click, frameCamp, handleGate } = A;
  const W = Number(process.env.FR_W) || 1280, H = Number(process.env.FR_H) || 800;
  await page.setViewportSize({ width: W, height: H });
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const hdr = async tag => note(`${tag}: ` + (await txt()).slice(0, 1000));
  await wizard({ region: 'Mountain West', difficulty: 'Standard', lotPick: 'first', mode: 'Scenario', scenario: { kind: 'grid_down', peace: '18 months' } });
  await page.setViewportSize({ width: W, height: H });
  await frameCamp(); await page.waitForTimeout(800); await shot('start');
  for (const k of ['i', 'b', 's', 'l', '?', 'F1']) {
    await page.keyboard.press(k); await page.waitForTimeout(700);
    note(`key ${k}: ` + (await txt()).slice(0, 220)); await shot('key-' + (k === '?' ? 'qmark' : k));
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  }
  // view settings
  const vs = page.getByRole('button', { name: /View settings/ }).first();
  if (await vs.count()) { await vs.click(); await page.waitForTimeout(700); await shot('view-settings'); await hdr('VIEWSETTINGS'); await page.keyboard.press('Escape'); }
  // camera hints
  const walk = page.getByRole('button', { name: /^Walk$/ }).first();
  if (await walk.count()) { await walk.click(); await page.waitForTimeout(900); await shot('walk'); await hdr('WALK'); }
  const dio = page.getByRole('button', { name: /^Diorama$/ }).first();
  if (await dio.count()) { await dio.click(); await page.waitForTimeout(600); }
  // starter compound
  await click(/Lay out a starter compound/); await page.waitForTimeout(700); await click(/^Place all$/); await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  // save, reload, continue
  await page.getByRole('button', { name: 'Menu' }).first().click(); await page.waitForTimeout(400);
  await click(/^Save now$/); await page.waitForTimeout(600); await shot('saved'); await hdr('SAVED');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__cb.game.getState().advance(3));
  await page.waitForTimeout(1500);
  await page.goto(`http://localhost:${A.port}/?lowrender&looktier=high`);
  await page.waitForTimeout(4000); await shot('title-with-save'); await hdr('TITLE2');
  note('hasContinue ' + await page.getByRole('button', { name: /Continue/ }).count());
  if (await click(/^Continue$/)) { await page.waitForTimeout(3000); await frameCamp(); await shot('continued'); await hdr('CONTINUED'); note('after continue ' + JSON.stringify(await st())); }
  // warning + gate
  let warned = false, gated = false;
  for (let it = 0; it < 200; it++) {
    let s = await st();
    if (s.pending || s.cutscene || s.aftermath || s.card) {
      if (!gated) { gated = true; await page.waitForTimeout(1500); await shot('gate'); await hdr('GATE'); }
      await handleGate(s, { stance: () => [/^Defend/, /^Hide(?! panels)/, /^Parley/, /^Take them in/], shotGate: () => false }); await shot('after-gate'); await hdr('AFTERGATE'); s = await st();
    }
    if (s.dphase === 'warning' && !warned) { warned = true; await frameCamp(); await shot('warning'); await hdr('WARNING'); }
    if (s.ending) break;
    await page.evaluate(d => window.__cb.game.getState().advance(d), 3);
    if (gated && warned && it > 3) break;
  }
  // game over: force by killing everyone is not a real path, so step on until an ending or give up
  for (let i = 0; i < 1200; i++) {
    let s = await st();
    if (s.ending) break;
    if (s.pending || s.cutscene || s.aftermath || s.card) { await handleGate(s, { stance: () => [/^Turn them away/, /^Hide(?! panels)/, /^Warn off/, /^Open the house/, /^Defend/], shotGate: () => false }); continue; }
    await page.evaluate(() => window.__cb.game.getState().advance(4));
  }
  const s = await st(); note('end state ' + JSON.stringify(s));
  await shot('card'); await hdr('CARD');
  note('card buttons: ' + await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent).map(b => (b.innerText || '').trim()).filter(Boolean).join(' / ')));
  if (await click(/^New game$|Start again|Begin again/)) { await page.waitForTimeout(900); await shot('restart'); await hdr('RESTART'); }
}
