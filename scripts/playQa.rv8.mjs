/** Review 2: April-12 ground on a Desert Southwest and an Appalachia start (aerial + eye level), then Walk camera on a started game. */
export async function play(A) {
  const { page, st, shot, note, wizard, frameCamp, click, out } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const eye = () => page.evaluate(() => { const c = window.__cb.world.camp, cam = window.__cb.cam; cam.target.set(c.x, 0.2, c.z); cam.radius = 7; cam.pitch = 0.18; cam.yaw = 0.6; });
  for (const [w, h, regions] of [[1280, 800, ['Desert Southwest']], [1920, 1080, ['Desert Southwest', 'Appalachia']]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const region of regions) {
      await wizard({ region, difficulty: 'Standard', lotPick: 'first', mode: 'Surprise' });
      for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(250); }
      await click(/^Start$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0)); await page.mouse.move(640, 300);
      await frameCamp(); await page.waitForTimeout(500); await shot(`ground-${region.replace(/ /g, '')}-${w}-aerial`);
      await eye(); await page.waitForTimeout(400); await shot(`ground-${region.replace(/ /g, '')}-${w}-eye`);
      note(`GROUND ${region} ${w}: ` + (await txt()).slice(0, 300));
    }
  }
  // Walk camera on the last game (Appalachia 1920)
  await frameCamp();
  const btns = await page.evaluate(() => [...document.querySelectorAll('button')].map(b => (b.getAttribute('aria-label') || b.title || '').trim()).filter(Boolean));
  note('TITLED BUTTONS ' + btns.join(' | ').slice(0, 900));
  const wb = page.locator('button[title*="Walk"], button[aria-label*="Walk"]').first();
  note('walk button count ' + await wb.count());
  await wb.click({ force: true }).catch(e => note('walk click fail ' + e.message.slice(0, 80)));
  await page.waitForTimeout(1500); await shot('walk-1-enter'); note('WALK TEXT ' + (await txt()).slice(0, 500));
  await page.keyboard.down('w'); await page.waitForTimeout(1200); await page.keyboard.up('w');
  await page.evaluate(() => window.__cb.qa.renderNow()); await shot('walk-2-forward');
  await page.mouse.move(900, 400); await page.keyboard.down('d'); await page.waitForTimeout(800); await page.keyboard.up('d'); await shot('walk-3-strafe');
  // walk with the compound placed: starter compound, then a walk near it
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  await click(/Lay out a starter compound/); await click(/^Place all$/); await page.waitForTimeout(500);
  await page.evaluate(() => window.__cb.game.getState().advance(40)); await page.waitForTimeout(500);
  await wb.click({ force: true }).catch(() => {}); await page.waitForTimeout(1500); await shot('walk-4-day40');
  note('WALK day40: ' + JSON.stringify(await st()).slice(0, 160));
}
