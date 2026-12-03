/** Start-of-run season check: the April 12 start in several regions, aerial and eye level, with the drawn season params logged.
 *    REGIONS="Desert Southwest,Ozarks" node scripts/playQa.mjs startseason <outDir> [port] */
export async function play(A) {
  const { page, shot, note, wizard, frameCamp } = A;
  const regions = (process.env.REGIONS ?? 'Desert Southwest,Ozarks,Appalachia,New England,Mountain West').split(',');
  for (const region of regions) {
    await wizard({ region, difficulty: 'Standard', lotPick: 'first', mode: 'Free build' });
    await frameCamp(); await page.waitForTimeout(800);
    const info = await page.evaluate(() => {
      const w = window.__cb.world, g = window.__cb.game.getState().game;
      const p = { ...w.seasons.params };
      for (const k in p) p[k] = +p[k].toFixed(2);
      return { t: g.clock.t, climate: w.climate, frost: +w.atmos.frost.toFixed(2), mud: +w.atmos.mud.toFixed(2), p };
    });
    note(`SEASON ${region}: ${JSON.stringify(info)}`);
    const tag = region.replace(/ /g, '');
    await shot(`${tag}-aerial`);
    await page.evaluate(() => { const cam = window.__cb.cam; cam.radius = 6; cam.pitch = 0.18; });
    await page.waitForTimeout(300);
    await shot(`${tag}-eye`);
  }
}
