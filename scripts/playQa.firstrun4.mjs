/**
 * First ten minutes, part 4: the View settings popover (jargon notes, Diorama hint), the "Where we left off" next steps, the Exposed chip tooltip.
 *   node scripts/playQa.mjs firstrun4 <outDir> [port]
 */
export async function play(A) {
  const { page, shot, note, wizard } = A;
  await page.setViewportSize({ width: 1280, height: 800 });
  await wizard({ region: 'Mountain West', difficulty: 'Standard', lotPick: 'first' });
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'View settings' }).first().click().catch(() => note('no View settings button'));
  await page.waitForTimeout(700); await shot('view-popover');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Threat:/ }).first().hover().catch(() => {});
  await page.waitForTimeout(900); await shot('exposed-hover');
  await page.getByRole('button', { name: /^Threat:/ }).first().click().catch(() => {});
  await page.waitForTimeout(700); await shot('exposed-card');
  await page.evaluate(async () => {
    const m = await import('/src/store/feelStore.ts'); const r = await import('/src/sim/resumeRecap.ts');
    m.useFeelStore.getState().setRecap(r.resumeRecap(window.__cb.game.getState().game), 1);
  }).catch(e => note('recap err ' + e));
  await page.waitForTimeout(700); await shot('recap');
}
