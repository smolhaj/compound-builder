/** Review: a mid-game year (about day 420 to 520) played by the goal button; then every panel at 1280 and 1920. */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, frameCamp, click, orderPlans, handleGate, out } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const hireAll = async () => {
    const ids = await page.evaluate(() => window.__cb.game.getState().game.structures.filter(s => s.finishedAt === null && !s.pre).map(s => s.id));
    let h = 0;
    for (const id of ids.slice(0, 4)) { await page.evaluate(i => window.__cb.game.getState().select(i), id); const b = page.getByRole('button', { name: /Hire a crew/ }); if (await b.count() && await b.first().isEnabled()) { await b.first().dispatchEvent('click'); h++; } }
    return h;
  };
  await wizard({ region: 'Upper Midwest', difficulty: 'Standard', lotPick: 'farmhouse', mode: 'Surprise' });
  await frameCamp();
  const primary = page.locator('[data-testid=goal-primary]');
  await click(/Lay out a starter compound/); await click(/^Place all$/);
  const policy = { stance: c => c.pendKind === 'arrival' || c.pendKind === 'refugees' ? [/^Take them in/, /^Open the house/] : [/^Defend/, /^Parley/, /^Hide(?! panels)/, /^Warn off/] };
  const kinds = [];
  for (let it = 0; it < 120; it++) {
    let s = await st();
    if (s.pending || s.cutscene || s.aftermath || s.card) { kinds.push(s.day + ':' + s.pendKind); await handleGate(s, policy); s = await st(); }
    if (s.ending && !s.continued) { note('ENDING ' + s.ending); break; }
    if (it % 2 === 0) { if (await primary.count()) await primary.first().click({ timeout: 1000 }).catch(() => {}); await orderPlans(); await hireAll(); }
    if (s.day >= 500) break;
    await page.evaluate(d => window.__cb.game.getState().advance(d), 10);
    if (it % 6 === 0) note(`day ${s.day} $${s.money} built ${s.built}/${s.planned} alive ${s.alive}/${s.total} ${s.dphase} mood ${s.morale} hunger ${s.hunger}`);
  }
  note('gates: ' + kinds.join(', '));
  const s = await st(); note('MID STATE ' + JSON.stringify(s).slice(0, 400));
  await frameCamp(); await shot('mid-overview');
  note('MID TEXT ' + (await txt()).slice(0, 1200));
  const names = ['Build', 'Projects', 'Supplies', 'Utilities', 'Land', 'Family', 'Outside', 'Defense', 'Years', 'Board', 'Log'];
  for (const w of [1280, 1920]) {
    await page.setViewportSize({ width: w, height: w === 1920 ? 1080 : 800 }); await page.waitForTimeout(500);
    for (const name of names) {
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
      const b = page.getByRole('button', { name: new RegExp('^' + name) }).first();
      if (!(await b.count())) { note('no button ' + name); continue; }
      await b.click({ timeout: 3000, force: true }).catch(e => note('click fail ' + name));
      await page.waitForTimeout(700); await shot(`p${w}-${name}`);
      const body = await txt(); const i = body.search(new RegExp(name + ' ?\\|')); note(`PANEL ${w} ${name}: ` + body.slice(0, 20) + ' ... ' + body.slice(-500));
    }
  }
  await page.keyboard.press('Escape');
  // settings menu, field guide, save menu
  await page.locator('[data-testid=top-menu]').click().catch(() => note('no top-menu')); await page.waitForTimeout(400); await shot('menu'); note('MENU ' + (await txt()).slice(-600));
  await page.keyboard.press('Escape'); await page.keyboard.press('i'); await page.waitForTimeout(600); await shot('fieldguide'); note('GUIDE ' + (await txt()).slice(0, 300));
}
