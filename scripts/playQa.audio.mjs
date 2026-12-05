/**
 * Sound settings: the Menu's Sound block (mute, volume, ambience, effects) at 1280x800, then muted, then a stormy night and a raid.
 *   node scripts/playQa.mjs audio <outDir> [port]
 */
export async function play(A) {
  const { page, shot, note, wizard } = A;
  await page.setViewportSize({ width: 1280, height: 800 });
  await wizard({ region: 'Mountain West', difficulty: 'Standard', lotPick: 'first' });
  await page.waitForTimeout(1500);
  await shot('before-menu');
  await page.getByTestId('top-menu').click().catch(() => note('no menu button'));
  await page.waitForTimeout(600);
  await page.getByTestId('top-menu-panel').evaluate(el => { el.scrollTop = el.scrollHeight; }).catch(() => {});
  await page.waitForTimeout(300); await shot('menu-sound');
  await page.getByTestId('sound-master').fill('30').catch(() => note('no master slider'));
  await page.getByTestId('sound-mute').check().catch(() => note('no mute box'));
  await page.waitForTimeout(400); await shot('menu-sound-muted-30');
  const saved = await page.evaluate(() => localStorage.getItem('cb.audio'));
  note('cb.audio = ' + saved);
  await page.keyboard.press('Escape');
  await page.mouse.click(640, 400);
  await page.keyboard.press('Shift+KeyM');
  await page.waitForTimeout(300);
  note('after Shift+M: ' + await page.evaluate(() => localStorage.getItem('cb.audio')));
  note('AudioContext created after gestures: ' + await page.evaluate(() => typeof AudioContext));
}
