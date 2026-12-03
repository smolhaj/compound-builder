/** Review: wizard at 1920, disaster starts, save/load via the menu, camera modes, quality tiers. */
import { readFileSync } from 'node:fs';
export async function play(A) {
  const { page, st, shot, note, issue, wizard, frameCamp, click, out, port } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  // 1. wizard at 1920 by hand (land and family steps, scrolled to the bottom too)
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`http://localhost:${port}/?new&lowrender`); await page.getByText('1. Region').waitFor();
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.screenshot({ path: `${out}/w1920-region.png` });
  await page.getByRole('button', { name: /Great Plains/ }).first().click(); await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/w1920-land.png` });
  const cards = page.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ });
  if (await cards.count()) { await cards.first().scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/w1920-listings.png` }); await cards.first().click(); }
  await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/w1920-family.png` });
  const opts = await page.evaluate(() => [...document.querySelectorAll('select option')].map(o => o.value + '=' + o.textContent.trim().slice(0, 30)));
  note('DISASTER OPTIONS ' + opts.join(' | '));
  // 2. disaster starts
  const kinds = opts.map(o => o.split('=')[0]).filter(k => k && k !== 'grid_down').slice(0, 6);
  let n = 0;
  for (const kind of ['grid_down', ...kinds.slice(0, 5)]) {
    n++;
    await page.setViewportSize({ width: 1280, height: 800 });
    await wizard({ region: n % 2 ? 'Appalachia' : 'Pacific Northwest', difficulty: 'Standard', lotPick: 'first', mode: 'Scenario', scenario: { kind, peace: '18 months' } });
    await frameCamp(); await page.waitForTimeout(400);
    note(`DISASTER ${kind}: ` + (await txt()).slice(0, 380));
    await shot(`d${n}-${kind}-start`);
    // run to a warning
    await page.evaluate(() => { const g = window.__cb.game.getState().game; window.__cb.game.getState().advance(Math.max(1, (g.disaster.warnAt ?? g.clock.t + 30) - g.clock.t + 1)); });
    const s = await st(); await page.waitForTimeout(500);
    note(`  after warning day ${s.day}: phase ${s.dphase} pending ${s.pendKind} card ${s.card} | ` + (await txt()).slice(0, 380));
    await shot(`d${n}-${kind}-warning`);
    await page.evaluate(() => { const g = window.__cb.game.getState().game; window.__cb.game.getState().advance(Math.max(1, (g.disaster.hitAt ?? g.clock.t + 30) - g.clock.t + 3)); });
    await page.waitForTimeout(600); const h = await st();
    note(`  after hit day ${h.day}: phase ${h.dphase} alive ${h.alive}/${h.total} mood ${h.morale} | ` + (await txt()).slice(0, 380));
    await shot(`d${n}-${kind}-hit`);
  }
  // 3. save / load via the real UI
  await page.setViewportSize({ width: 1280, height: 800 });
  await wizard({ region: 'Appalachia', difficulty: 'Standard', lotPick: 'first', mode: 'Scenario', scenario: { kind: 'grid_down', peace: '3 years' } });
  await page.evaluate(() => window.__cb.game.getState().advance(40));
  const before = await st(); note('SAVE before ' + JSON.stringify({ day: before.day, money: before.money, people: before.people }));
  await page.locator('[data-testid=top-menu]').click(); await page.waitForTimeout(300); await shot('save-menu');
  note('MENU ' + (await page.getByRole('button').allInnerTexts()).join(' / ').slice(0, 500));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), click(/^Save$/).then(() => page.waitForTimeout(300)).then(() => page.getByRole('button', { name: 'Export save' }).click().catch(() => note('no export button')))]);
  if (dl) { await dl.saveAs(`${out}/export.json`); note('exported bytes ' + readFileSync(`${out}/export.json`).length); }
  await page.waitForTimeout(2500);   // autosave
  await page.goto(`http://localhost:${port}/?lowrender`); await page.waitForTimeout(5000);
  await shot('after-reload'); note('RELOAD TEXT ' + (await txt()).slice(0, 500));
  const cont = await click(/Continue|Resume|Load/); note('clicked continue ' + cont);
  await page.waitForTimeout(3000); const after = await st().catch(() => null); note('SAVE after ' + JSON.stringify(after && { day: after.day, money: after.money, people: after.people }));
  await shot('after-continue');
  // 4. cameras
  const btns = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().top > 650).map(b => (b.getAttribute('aria-label') || b.title || b.innerText || '').trim()).filter(Boolean));
  note('BOTTOM BUTTONS ' + btns.join(' | '));
  await frameCamp(); await shot('cam-diorama');
  for (const [key, nm] of [['2', 'walk'], ['1', 'walkalt']]) { /* placeholder to keep order */ }
  for (const nm of ['Walk', 'Fly', 'Tour', 'Tour mode']) {
    const b = page.locator(`button[title*="${nm}"], button[aria-label*="${nm}"]`).first();
    if (await b.count()) { await b.click({ force: true }).catch(() => {}); await page.waitForTimeout(1500); await shot('cam-' + nm.replace(/ /g, '')); note('CAM ' + nm + ' text: ' + (await txt()).slice(0, 250)); await page.keyboard.press('Escape'); await page.waitForTimeout(500); }
    else note('no cam button ' + nm);
  }
  // 5. quality tiers: JS time of one renderNow per tier (software GL: relative only)
  for (const q of ['low', 'medium', 'high']) {
    await page.evaluate(q => window.__cb.store.getState().setQuality(q), q); await page.waitForTimeout(800);
    const ms = await page.evaluate(async () => { const t = performance.now(); for (let i = 0; i < 3; i++) await window.__cb.qa.renderNow(); return (performance.now() - t) / 3; });
    note(`QUALITY ${q}: renderNow avg ${Math.round(ms)} ms (software GL)`); await frameCamp(); await shot('q-' + q);
  }
}
