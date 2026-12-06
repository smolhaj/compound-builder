/**
 * Calm day-one chips: first frame (Getting set up), after day one (real readout, neutral), a forced real threat (red).
 *   node scripts/playQa.mjs calmchip <outDir> [port]
 */
export async function play(A) {
  const { page, shot, wizard } = A;
  await page.setViewportSize({ width: 1280, height: 800 });
  await wizard({ region: 'Mountain West', difficulty: 'Standard', lotPick: 'first' });
  await page.waitForTimeout(1500);
  await shot('first-frame');
  await page.getByRole('button', { name: /^Threat:/ }).first().hover().catch(() => {});
  await page.waitForTimeout(900); await shot('first-frame-hover');
  await page.mouse.move(640, 600);
  await page.evaluate(() => { const G = window.__cb.game, g = structuredClone(G.getState().game); g.clock.t += 1.2; G.setState({ game: g }); });
  await page.waitForTimeout(800); await shot('after-day-one');
  await page.getByRole('button', { name: /^Threat:/ }).first().hover().catch(() => {});
  await page.waitForTimeout(900); await shot('after-day-one-hover');
  await page.mouse.move(640, 600);
  await page.evaluate(async () => {
    const d = await import('/src/sim/disaster.ts'); const G = window.__cb.game, g = structuredClone(G.getState().game);
    d.triggerDisaster(g.disaster, g.clock.t, 'grid_down', g.seed, 10); g.clock.t = g.disaster.warnAt + 0.5; G.setState({ game: g });
  });
  await page.waitForTimeout(800); await shot('real-threat');
}
