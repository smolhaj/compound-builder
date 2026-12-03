/** Review: a new player's first hour, first night and first month, by buttons; tracks persistent nags. */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, frameCamp, click, orderPlans, handleGate, out } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const todo = async () => { const t = await txt(); const m = t.match(/WHAT TO DO NOW(.*?)(Run the place|Get operational[^|]*)/); return (m ? m[1] : t.slice(0, 300)).slice(0, 420); };
  await page.setViewportSize({ width: 1920, height: 1080 });
  await wizard({ region: 'Appalachia', difficulty: 'Standard', lotPick: 'first', mode: 'Surprise' });
  await frameCamp(); await page.waitForTimeout(600);
  note('START cash ' + (await st()).money);
  await shot('01-start-1920');
  // tips
  for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) { note('no welcome-next at ' + i); break; } await nx.click(); await page.waitForTimeout(400); await shot('02-tip' + (i + 2)); note('TIP ' + (await txt()).slice(0, 300)); }
  await click(/^Start$/);
  const s0 = await st(); note('after Start: speed ' + s0.speed);
  // first action: the goal button
  await click(/Lay out a starter compound/); await page.waitForTimeout(800); await frameCamp(); await shot('03-starter-preview'); note('PREVIEW ' + (await txt()).slice(0, 700));
  await click(/^Place all$/); await page.waitForTimeout(600); await shot('04-placed');
  note('TODO after place: ' + await todo());
  // shop
  await click(/Open food shelf|Shop & money/); await page.waitForTimeout(800); await shot('05-shop'); note('SHOP ' + (await txt()).slice(0, 700));
  await click(/Add everything I'?m missing/); await page.waitForTimeout(500); await shot('06-shop-filled'); note('SHOP2 ' + (await txt()).slice(0, 500));
  for (const re of [/^Buy/, /Check out/, /Pay/]) { if (await click(re)) { note('clicked ' + re); break; } }
  await page.waitForTimeout(500); await page.keyboard.press('Escape');
  note('ordered ' + await orderPlans());
  await page.getByRole('button', { name: 'Projects' }).first().click().catch(() => {}); await page.waitForTimeout(500); await shot('07-projects'); note('PROJECTS ' + (await txt()).slice(0, 900));
  const hb = page.getByRole('button', { name: /Hire a crew/ }); note('hire-crew buttons ' + await hb.count());
  if (await hb.count()) { await hb.first().click().catch(() => {}); await page.waitForTimeout(400); }
  note('TODO after hire: ' + await todo());
  // run the clock like a player: 1x for a few real seconds
  await page.keyboard.press('Escape'); await page.evaluate(() => window.__cb.game.getState().setSpeed(2)); await page.waitForTimeout(6000);
  note('2x for 6 s real -> ' + JSON.stringify(await st()).slice(0, 200)); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  // first day by hours
  const hours = [3, 6, 4, 3, 2];
  let k = 0;
  for (const h of hours) {
    await page.evaluate(h => window.__cb.game.getState().advance(h / 24), h); k++;
    const s = await st(); await frameCamp(); await page.waitForTimeout(300);
    await shot(`08-day1-h${k}`); note(`DAY1 +${h}h t=${s.day} ` + await todo());
    if (s.pending || s.card) await handleGate(s, { stance: () => [/^Take them in/, /^Carry on/] });
  }
  // first night: dusk to night frames
  await page.evaluate(() => { const G = window.__cb.game, g = structuredClone(G.getState().game); g.clock.t = Math.floor(g.clock.t) + 0.85; G.setState({ game: g }); G.getState().advance(0.0125); });
  await frameCamp(); await shot('09-first-night'); note('NIGHT ' + await todo());
  // 30 days, log the to-do every 3 days
  const nags = [];
  for (let d = 0; d < 10; d++) {
    await page.evaluate(() => window.__cb.game.getState().advance(3));
    let s = await st();
    if (s.pending || s.cutscene || s.aftermath || s.card) { note('GATE at day ' + s.day + ' ' + s.pendKind); await handleGate(s, { stance: () => [/^Take them in/, /^Defend/, /^Hide(?! panels)/, /^Parley/] }); s = await st(); }
    const t = await todo(); nags.push(t); note(`D${s.day} $${s.money} built ${s.built}/${s.planned} alive ${s.alive} | ${t}`);
    if (d === 4 || d === 9) { await frameCamp(); await shot('10-day' + s.day); }
  }
  // panels tour
  for (const name of ['Build', 'Supplies', 'Utilities', 'Land', 'Family', 'Outside', 'Defense', 'Years', 'Board', 'Log']) {
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name, exact: true }).first().click({ timeout: 2000 }).catch(() => note('no button ' + name));
    await page.waitForTimeout(600); await shot('11-panel-' + name); note(`PANEL ${name}: ` + (await txt()).slice(0, 350));
  }
}
