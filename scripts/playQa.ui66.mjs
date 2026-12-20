/**
 * First-hour 66 before/after frames (VP=WxH): the same flow as fh52, shorter, then the bar, Projects, and the Lanes + Blueprint view.
 * First-hour pass: title, wizard, first view, first day, first build, first 2 game weeks, by buttons. Logs the goal card and threats each step.
 *   flock /tmp/cb.lock node scripts/playQa.mjs ui66 <outDir> [port]
 */
export async function play(A) {
  const { page, st, shot, note, click } = A;
  const [vw, vh] = (process.env.VP ?? '1280x800').split('x').map(Number);
  await page.setViewportSize({ width: vw, height: vh });
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const board = () => page.evaluate(async () => { const m = await import('/src/sim/compoundBoard.ts'); const g = window.__cb.game.getState().game;
    return { t: +g.clock.t.toFixed(3), threats: m.compoundBoard(g).threats.map(t => t.text), hurt: g.personState.map((p, i) => ({ n: g.people[i]?.first, h: Math.round(p.needs.health), hurt: p.needs.hurt })).filter(x => x.h < 60 || x.hurt.length) }; }).catch(e => 'n/a ' + e.message);
  await page.goto(`http://localhost:${A.port}/?lowrender&looktier=high`);
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.goto(`http://localhost:${A.port}/?lowrender&looktier=high`);
  await page.waitForTimeout(2500);
  await shot('title'); note('TITLE: ' + (await txt()).slice(0, 500));
  await page.getByRole('button', { name: /New game/ }).first().click();
  await page.getByText('1. Region').waitFor();
  for (let i = 0; i < 2; i++) { await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(500); await shot('wiz' + (i + 2)); note('WIZ: ' + (await txt()).slice(0, 700)); if (i === 0) { const cards = page.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ }); if (await cards.count()) await cards.first().click(); } }
  await page.getByRole('button', { name: 'Buy it and start' }).click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
  await page.waitForTimeout(1500);
  await shot('first-view'); note('FIRST: ' + (await txt()).slice(0, 900)); note('BOARD ' + JSON.stringify(await board()));
  for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-skip]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(400); await shot('tip' + i); note('TIP: ' + (await txt()).slice(0, 600)); }
  const primary = page.locator('[data-testid=todo-primary]');
  for (let k = 0; k < 4; k++) {
    note('PRIMARY count ' + await primary.count() + ' text ' + (await primary.count() ? await primary.first().innerText() : ''));
    if (!(await primary.count())) break;
    await primary.first().click({ timeout: 2000 }).catch(e => note('primary click failed ' + e.message.slice(0, 80)));
    await page.waitForTimeout(800); await shot('primary' + k); note('AFTER PRIMARY: ' + (await txt()).slice(0, 900));
    await click(/^Place all$/); await page.waitForTimeout(500);
  }
  await page.evaluate(() => window.__cb.game.getState().setSpeed(1));
  for (let h = 0; h < 9; h++) {
    await page.evaluate(() => window.__cb.game.getState().setSpeed(3)); await page.waitForTimeout(4000);
    const s = await st(); note(`DAY ${s.day} ${JSON.stringify(await board())} built ${s.built}/${s.planned} money ${s.money} card ${s.card}`);
    if (h === 0 || h === 8) { await shot('d' + h); note('TXT: ' + (await txt()).slice(0, 700)); }
  }
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await shot('bar-card'); note('BARTXT: ' + (await txt()).slice(0, 900));
  await page.locator('[data-testid=bar-projects]').click().catch(e => note('projects click failed')); await page.waitForTimeout(700);
  await shot('projects'); note('PROJECTS: ' + (await txt()).slice(0, 1400));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.locator('[data-testid=view-toggle]').click().catch(() => {}); await page.waitForTimeout(500);
  await page.getByRole('button', { name: /^Terrain$|Sun|Lanes/ }).first().click({ timeout: 1500 }).catch(() => {});
  await page.getByRole('button', { name: /^Blueprint$/ }).first().click({ timeout: 1500 }).catch(() => {});
  await page.waitForTimeout(900);
  await shot('lanes-blueprint');
  const labels = await page.evaluate(() => [...document.querySelectorAll('[data-testid=blueprint-labels] > div')].filter(e => e.style.visibility !== 'hidden').map(e => { const b = e.getBoundingClientRect(); return { t: e.innerText.split('\n')[0], l: Math.round(b.left), t0: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }; }));
  let ov = 0; for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) { const a = labels[i], c = labels[j]; if (a.l < c.r && c.l < a.r && a.t0 < c.b && c.t0 < a.b) { ov++; note(`LABEL OVERLAP ${a.t} / ${c.t}`); } }
  note(`LABELS ${labels.length} overlaps ${ov}`);
}
