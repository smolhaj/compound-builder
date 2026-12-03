/** Review: new-game wizard sweep across regions, lots and difficulties; start cash and first frame of each. */
export async function play(A) {
  const { page, st, shot, note, wizard, frameCamp, out } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const combos = [
    ['Appalachia', 'Cozy', 'first', 1280], ['Mountain West', 'Standard', 'first', 1280], ['Desert Southwest', 'Hardcore', 'first', 1280],
    ['Pacific Northwest', 'Standard', 'poorest', 1920], ['Great Plains', 'Standard', 'priciest', 1280], ['New England', 'Cozy', 'farmhouse', 1280],
    ['Ozarks', 'Hardcore', 'steep', 1920], ['Texas Hill Country', 'Standard', 'first', 1280], ['Upper Midwest', 'Standard', 'first', 1280], ['Rust Belt', 'Standard', 'first', 1280],
  ];
  let i = 0;
  for (const [region, difficulty, lotPick, w] of combos) {
    i++;
    await page.setViewportSize({ width: w, height: w === 1920 ? 1080 : 800 });
    if (i === 1) { await page.goto(`http://localhost:${A.port}/?new&lowrender`); await page.getByText('1. Region').waitFor(); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/region-step-${w}.png` }); }
    await wizard({ region, difficulty, lotPick, mode: i % 3 === 0 ? 'Free build' : 'Surprise' });
    await frameCamp(); await page.waitForTimeout(500);
    const s = await st();
    note(`COMBO ${i} ${region}/${difficulty}/${lotPick}/${w}: start cash $${s.money} people ${s.people} planned ${s.planned}`);
    await shot(`c${i}-${region.replace(/ /g, '')}-${difficulty}-${w}`);
    note('TEXT ' + (await txt()).slice(0, 420));
    await page.screenshot({ path: `${out}/hud-${i}-${w}.png` });
  }
}
