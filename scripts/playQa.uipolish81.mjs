/** UI polish 81: the Defense row's words, and whether chips / Family person rows are really clipped at 1280x800 (measured, not guessed).
 *   flock /tmp/cb.lock node scripts/playQa.mjs uipolish81 <outDir> [port] */
export async function play(A) {
  const { page, shot, note, wizard, click } = A;
  await wizard({ region: 'Appalachia', difficulty: 'Standard', lotPick: 'poorest', kin: 2 });
  await page.mouse.move(640, 300);
  for (let i = 0; i < 4; i++) { const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]'); if (!(await nx.count())) break; await nx.first().click(); await page.waitForTimeout(300); }
  await click(/^Start( the clock)?$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  const clipped = () => page.evaluate(() => {
    const out = [];
    for (const e of document.querySelectorAll('[data-chip], [data-testid] *, button, span')) {
      const cs = getComputedStyle(e); if (cs.display === 'none' || !e.innerText?.trim()) continue;
      if (e.scrollWidth > e.clientWidth + 1 && (cs.overflowX !== 'visible' || cs.textOverflow === 'ellipsis')) out.push(`${e.scrollWidth}>${e.clientWidth} ${cs.textOverflow} "${e.innerText.trim().slice(0, 50)}"`);
    }
    return [...new Set(out)].slice(0, 12);
  });
  await shot('01-first'); note('CLIP first: ' + (await clipped()).join(' || '));
  await page.keyboard.press('b'); await page.waitForTimeout(600); await shot('02-build-defense-row');
  note('BUILD: ' + (await page.evaluate(() => document.querySelector('[data-testid=build-ops]')?.parentElement?.innerText.replace(/\n+/g, ' | ').slice(0, 500))));
  note('CLIP build: ' + (await clipped()).join(' || '));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.keyboard.press('f'); await page.waitForTimeout(700); await shot('03-family');
  note('CLIP family: ' + (await clipped()).join(' || '));
  await page.keyboard.press('Escape');
}
