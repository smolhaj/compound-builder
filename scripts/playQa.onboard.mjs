/**
 * Onboarding: the three-step opening, the Field Guide strip, search by need, a lesson card.
 *   flock /tmp/cb.lock node scripts/playQa.mjs onboard <outDir> [port]
 * Frames are numbered; notes.txt holds the screen text so wording problems can be read without opening the image.
 */
export async function play(A) {
  const { page, st, shot, note, issue, click, frameCamp } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const hdr = async tag => note(`${tag}: ` + (await txt()).slice(0, 900));
  await page.goto(`http://localhost:${A.port}/?lowrender&looktier=high`);
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.goto(`http://localhost:${A.port}/?lowrender&looktier=high`);
  await page.waitForTimeout(2500);
  await shot('title'); await hdr('TITLE');
  await page.getByRole('button', { name: /New game/ }).first().click();
  await page.getByText('1. Region').waitFor(); await page.waitForTimeout(600);
  await shot('wiz1-region'); await hdr('WIZ1');
  await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(600);
  await shot('wiz2-land'); await hdr('WIZ2');
  const cards = page.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ });
  if (await cards.count()) await cards.first().click();
  await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(600);
  await shot('wiz3-family'); await hdr('WIZ3');
  await page.getByRole('button', { name: 'Buy it and start' }).click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
  await page.waitForTimeout(1500);
  await shot('day0-first-view'); await hdr('DAY0');
  note('speed at start ' + (await st()).speed);
  await shot('step1-roof');
  const primary = page.locator('[data-testid=todo-primary]');
  if (await primary.count()) { await primary.first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(900); }
  await click(/^Place all$/); await page.waitForTimeout(900); await shot('step2-after-house'); await hdr('AFTER HOUSE');
  await page.keyboard.press('s'); await page.waitForTimeout(700); await shot('supplies-open'); await hdr('SUPPLIES');
  await page.keyboard.press('s'); await page.waitForTimeout(700); await shot('step3-start'); await hdr('STEP3');
  // the guide opened from a drawer page keeps its context
  await page.keyboard.press('t'); await page.waitForTimeout(700);
  const link = page.locator('[data-testid=page-chips] >> text=Water'); if (await link.count()) await link.first().click();
  await page.waitForTimeout(400); await shot('utilities-water');
  const g = page.locator('[data-testid=page-guide]'); note('page-guide buttons ' + await g.count());
  if (await g.count()) await g.first().click(); else await page.keyboard.press('i');
  await page.waitForTimeout(800); await shot('guide-in-the-game-now'); await hdr('GUIDE NOW');
  const q = page.locator('[data-testid=guide-search]');
  await q.fill('someone has a fever'); await page.waitForTimeout(500); await shot('guide-search-fever'); await hdr('FEVER');
  await q.fill('my water is bad'); await page.waitForTimeout(500); await shot('guide-search-water');
  await q.fill(''); await page.evaluate(() => { const d = document.querySelector('[data-testid=guide-sections-fold]'); if (d) d.open = true; });
  await page.locator('[data-testid=guide-chip-by-need]').click(); await page.waitForTimeout(500); await shot('guide-by-need');
  await page.locator('[data-testid=guide-chip-how-it-teaches]').click(); await page.waitForTimeout(500); await shot('guide-how-it-teaches'); await hdr('TEACHES');
  await page.keyboard.press('Escape');
  // a lesson: hurt someone, roll a day
  await page.evaluate(() => { const gs = window.__cb.game.getState(); const g = structuredClone(gs.game); g.personState[0].needs.hurt.push({ what: 'a deep cut', sev: 30 }); gs.load ? 0 : 0; window.__lessonTest = g; });
  await page.evaluate(() => { const s = window.__cb.game; const g = s.getState().game; s.setState({ game: { ...g, personState: g.personState.map((p, i) => i === 0 ? { ...p, needs: { ...p.needs, hurt: [{ what: 'a deep cut', sev: 30 }] } } : p), clock: { ...g.clock, t: g.clock.t + 1.01 } } }); });
  await page.waitForTimeout(1200); await shot('lesson-card'); await hdr('LESSON');
}
