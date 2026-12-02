export async function play(A) {
  const { page, st, note, issue, wizard } = A;
  await wizard({ region: 'Mountain West', difficulty: 'Standard', lotPick: 'first', mode: 'Surprise' });
  const sp = async () => (await st()).speed;
  for (const sel of ['[data-testid=top-clock] ~ * button >> nth=1', 'button:has-text("2×")', 'button:has-text("1×")', '[data-testid=top-menu]']) {
    await page.locator(sel).first().click().catch(e => note('click fail ' + sel));
    const a = await sp(); await page.keyboard.press('Space'); await page.waitForTimeout(250); const b = await sp();
    note(`after click ${sel}: speed ${a} -> Space -> ${b}`);
    await page.keyboard.press('Escape');
  }
  const f = await page.evaluate(() => document.activeElement?.tagName + ':' + (document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.textContent?.slice(0, 10)));
  note('focus ' + f);
}
