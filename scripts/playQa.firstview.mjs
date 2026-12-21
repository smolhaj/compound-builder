/** First-view check: new game start, View box open, overlay on, per region.
 *    flock /tmp/cb.lock node scripts/playQa.mjs firstview <outDir> [port]      (env: CFGS="Appalachia:Standard,Mountain West:Hardcore", VP=1512x860) */
export async function play(A) {
  const { page, st, shot, note, wizard } = A;
  const [vw, vh] = (process.env.VP ?? '1280x800').split('x').map(Number);
  await page.setViewportSize({ width: vw, height: vh });
  const cfgs = (process.env.CFGS ?? 'Appalachia:Standard').split(',').map(s => s.split(':'));
  for (const [region, diff] of cfgs) try {
    const tag = `${region.replace(/ /g, '')}-${diff}-${vw}`;
    await wizard({ region, difficulty: diff, lotPick: 'first', mode: 'Surprise' });
    await page.waitForTimeout(1200);
    await shot(tag + '-1start');
    await page.locator('[data-testid=view-toggle]').click(); await page.waitForTimeout(500);
    await shot(tag + '-2view');
    await page.getByRole('button', { name: /^Terrain$|Sun|Lanes/ }).first().click({ timeout: 1500 }).catch(() => {});
    await page.getByRole('button', { name: /^Blueprint$/ }).first().click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(800);
    await shot(tag + '-3overlay');
    const box = await page.evaluate(() => { const e = document.querySelector('[data-view-box]'); const b = e && e.getBoundingClientRect(); return b && [b.left, b.top, b.width, b.height].map(Math.round); });
    note(`${tag} view box ${JSON.stringify(box)}`);
    await page.locator('[data-testid=view-toggle]').click(); await page.waitForTimeout(300);
    for (const k of ['2', '3', '4', '1']) { await page.keyboard.press(k); await page.waitForTimeout(150); note(`${tag} key ${k} speed ${(await st()).speed}`); }
  } catch (e) { note('ERR ' + e.message.slice(0, 200)); }
}
