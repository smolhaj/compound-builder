/** Review: real disaster starts, late-game goals (Established), the dome build UI on a rich start. */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, frameCamp, click, out, handleGate } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  let n = 0;
  for (const [kind, region, diff] of [['nuclear', 'Great Plains', 'Hardcore'], ['wildfire', 'Pacific Northwest', 'Standard'], ['pandemic', 'Upper Midwest', 'Cozy'], ['financial', 'Ozarks', 'Standard'], ['mega_quake', 'Desert Southwest', 'Standard']]) {
    n++;
    await wizard({ region, difficulty: diff, lotPick: 'first', mode: 'Scenario', scenario: { kind, peace: '18 months' } });
    await frameCamp(); await page.waitForTimeout(300);
    note(`DISASTER ${kind} ${region} ${diff} start $${(await st()).money}`);
    const w = await page.evaluate(() => { const g = window.__cb.game.getState().game; return [g.disaster.kind, g.disaster.warnAt, g.disaster.hitAt, g.clock.t]; }); note('  kind/warn/hit/t ' + w.join(','));
    await page.evaluate(() => { const gs = window.__cb.game.getState(), g = gs.game; gs.advance(Math.max(1, g.disaster.warnAt - g.clock.t + 1)); });
    let s = await st();
    if (s.pending || s.card) { note('  gate/card at warning: ' + s.pendKind); await handleGate(s, { stance: () => [/^Take them in/, /^Open the house/, /^Defend/, /^Hide(?! panels)/] }); }
    await frameCamp(); await page.waitForTimeout(500); await shot(`dis${n}-${kind}-warning`); note('  WARNING TEXT ' + (await txt()).slice(0, 450));
    await page.evaluate(() => { const gs = window.__cb.game.getState(), g = gs.game; gs.advance(Math.max(1, g.disaster.hitAt - g.clock.t + 2)); });
    s = await st();
    if (s.pending || s.card) { await handleGate(s, { stance: () => [/^Take them in/, /^Open the house/, /^Defend/, /^Hide(?! panels)/] }); }
    await frameCamp(); await page.waitForTimeout(600); await shot(`dis${n}-${kind}-hit`); note('  HIT TEXT ' + (await txt()).slice(0, 450));
    await page.evaluate(() => window.__cb.game.getState().advance(20)); s = await st();
    if (s.pending || s.card) await handleGate(s, { stance: () => [/^Take them in/, /^Defend/, /^Hide(?! panels)/] });
    note(`  +20 days: alive ${s.alive}/${s.total} mood ${s.morale} hunger ${s.hunger}`);
  }
  // late game: Established
  await wizard({ region: 'Upper Midwest', difficulty: 'Standard', lotPick: 'farmhouse', mode: 'Free build' });
  await page.evaluate(() => { window.__cb.game.getState().money(d => { d.money = 300000; d.disaster.phase = 'quiet'; d.disaster.hitAt = 99999; d.disaster.warnAt = 99999; d.clock.t = 13 * 365; d.lineage.selfFedDays = 200; d.stock.staples = 4000; d.stock.water_jugs = 30; return null; }); });
  await page.evaluate(() => window.__cb.game.getState().advance(3)); await page.waitForTimeout(800);
  let s2 = await st(); if (s2.pending || s2.card) await handleGate(s2, { stance: () => [/^Carry on/, /^Take them in/] });
  await frameCamp(); await shot('late-year13'); note('LATE13 ' + (await txt()).slice(0, 900));
  await page.getByRole('button', { name: /^Years/ }).first().click().catch(() => {}); await page.waitForTimeout(800); await shot('late-years-panel'); note('YEARS ' + (await txt()).slice(-700));
  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.__cb.game.getState().money(d => { d.clock.t = 21 * 365; d.lineage.selfFedDays = 360; return null; }); window.__cb.game.getState().advance(3); }); await page.waitForTimeout(800);
  s2 = await st(); if (s2.pending || s2.card || s2.ending) { note('year21 state ' + JSON.stringify({ p: s2.pendKind, c: s2.card, e: s2.ending })); await handleGate(s2, { stance: () => [/^Carry on/, /^Take them in/] }); }
  await frameCamp(); await shot('late-year21'); note('LATE21 ' + (await txt()).slice(0, 900));
  // domes: rich start, the build card
  await wizard({ region: 'Mountain West', difficulty: 'Standard', lotPick: 'first', mode: 'Free build', extra: {} });
  await page.evaluate(() => { window.__cb.game.getState().money(d => { d.money = 25_000_000; return null; }); });
  await page.getByRole('button', { name: /^Build/ }).first().click().catch(() => {}); await page.waitForTimeout(500);
  const sb = page.getByPlaceholder(/Search/).first(); if (await sb.count()) { await sb.fill('dome'); await page.waitForTimeout(600); }
  await shot('dome-build-search'); note('DOME SEARCH ' + (await txt()).slice(-900));
  const card = page.getByText(/geodesic|Geodesic/).first(); if (await card.count()) { await card.click({ force: true }).catch(() => {}); await page.waitForTimeout(800); await shot('dome-card'); note('DOME CARD ' + (await txt()).slice(-900)); }
}
