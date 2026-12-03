/** 30 days hands-on: a new Standard game, a house and a garden, the shop, one card answered; frames and screen text each ~10 days.
 *   flock /tmp/cb.lock node scripts/playQa.mjs thirty <outDir> [port] */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, stake, orderPlans, hireAll, run, click, frameCamp, scanText } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  await wizard({ difficulty: 'Standard' });
  await frameCamp(); await shot('01-start'); note('START ' + (await txt()).slice(0, 700));
  for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(300); }
  await click(/^Start$/); await page.mouse.move(640, 300);
  const placed = await stake([['timber_cabin', 0, 3], ['garden', -5, 6]]);
  note('stake: ' + placed.join(', ')); if (placed.some(p => p.includes('FAILED'))) issue('could not stake ' + placed.join(','));
  await frameCamp(); await shot('02-staked');
  // the shop
  await click(/Open food shelf/); await page.mouse.move(640, 300); await page.waitForTimeout(800); await shot('03-shop'); note('SHOP ' + (await txt()).slice(0, 900));
  if (!(await click(/Add everything I'?m missing/))) note('no add-everything button');
  await page.waitForTimeout(500); await shot('04-shop-filled'); note('SHOP2 ' + (await txt()).slice(0, 600));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.mouse.move(640, 300);
  await orderPlans(); note('hired ' + await hireAll());
  await shot('05-ordered'); note('AFTER ORDER ' + (await txt()).slice(0, 700));
  const policy = { stance: () => [/^(Hold on|Open the house|Parley|Trade)/] , shotGate: () => true };
  for (const target of [10, 20, 31]) {
    const s = await run({ until: x => x.day >= target, policy, step: 1, hook: async (s, it) => { if (it % 3 === 0) { await orderPlans(); if (s.built < s.planned) await hireAll(); } }, label: 'd' + target });
    await frameCamp(); await page.mouse.move(640, 300); await shot(`day${target}`); await scanText('day ' + target);
    note(`DAY ${target}: ` + JSON.stringify(s)); note('TEXT ' + (await txt()).slice(0, 800));
  }
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  await click(/^Family/); await page.waitForTimeout(500); await shot('family'); note('FAMILY ' + (await txt()).slice(0, 900));
  await click(/^Board/); await page.waitForTimeout(500); await shot('board'); note('BOARD ' + (await txt()).slice(0, 900));
}
