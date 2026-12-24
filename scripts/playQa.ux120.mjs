/**
 * UX 120 frames: the first hour on a desktop window, the key cheat sheet and panel keys, the Field Guide, and an idle clock.
 *   DIFF=Cozy|Standard|Hardcore REGION=Plains ACRES=40 PW_W=1512 PW_H=860 flock /tmp/cb.lock node scripts/playQa.mjs ux120 <outDir> [port]
 * Frames: day 0 (welcome tip), the starter proposal, the key cheat sheet (?), P S T L F O D N each opened by its key, the Field Guide
 * (I) at its first page and at Keys, then the clock left running with nothing done (day 3, day 12) to see what the card nags about.
 */
export async function play(A) {
  const { page, st, shot, note, wizard, click, frameCamp } = A;
  const card = () => page.evaluate(() => document.querySelector('[data-testid="todo-card"]')?.innerText.replace(/\n+/g, ' | ') ?? null);
  const wish = process.env.ACRES ? [`${process.env.ACRES}`] : undefined;
  await wizard({ region: process.env.REGION || undefined, difficulty: process.env.DIFF || 'Standard', lotPick: process.env.LOT || 'bare', extra: wish ? { wish } : undefined });
  await frameCamp(); await page.waitForTimeout(400);
  await shot('day0'); note('CARD day0 ' + await card());
  const tip = () => page.evaluate(() => document.querySelector('[data-testid=welcome-next]')?.closest('div')?.innerText.replace(/\n+/g, ' | ') ?? null);
  note('TIP ' + await tip());
  const primary = page.locator('[data-testid=todo-primary]');
  if (await primary.count()) { await primary.first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(900); }
  await page.mouse.move(640, 300); await shot('proposal'); note('CARD proposal ' + await card());
  await click(/^Place all$/); await page.waitForTimeout(600);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.mouse.move(640, 400);
  await page.keyboard.press('Shift+/'); await page.waitForTimeout(500); await shot('cheatsheet');
  note('CHEAT ' + await page.evaluate(() => document.body.innerText.match(/Keys[\s\S]{0,900}/)?.[0].replace(/\n+/g, ' | ') ?? null));
  const sheet = () => page.locator('[data-testid=keys-sheet]').count();
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  note('ESC after ? : sheet still up = ' + await sheet() + ' welcome=' + await page.evaluate(() => window.__cb.game.getState().welcome) + ' drawer=' + await page.evaluate(() => document.querySelector('[data-drawer]')?.getAttribute('data-drawer')) + ' active=' + await page.evaluate(() => document.activeElement?.tagName + ':' + (document.activeElement?.getAttribute('data-testid') ?? '')));
  if (await sheet()) { await page.keyboard.press('Escape'); await page.waitForTimeout(400); note('ESC 2 : sheet still up = ' + await sheet()); }
  for (const [k, name] of [['KeyP', 'projects'], ['KeyS', 'supplies'], ['KeyT', 'utilities'], ['KeyL', 'land'], ['KeyF', 'family'], ['KeyO', 'outside'], ['KeyD', 'defense'], ['KeyN', 'board']]) {
    await page.keyboard.press(k); await page.waitForTimeout(700); await page.mouse.move(640, 420);
    await shot('key-' + name);
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  }
  await page.keyboard.press('KeyI'); await page.waitForTimeout(700); await shot('guide-open');
  for (const chip of ['first-hour', 'hud', 'where', 'starting']) {
    const c = page.getByTestId('guide-chip-' + chip);
    if (!(await c.isVisible().catch(() => false))) { await page.getByText(/^All \d+ sections/).click().catch(() => note('no sections summary')); await page.waitForTimeout(250); }
    if (await c.isVisible().catch(() => false)) { await c.click(); await page.waitForTimeout(400); await page.mouse.move(640, 420); await shot('guide-' + chip); } else note('chip not visible ' + chip);
  }
  // the Keys table inside Reading the screen, and a plain-words search
  await page.getByTestId('guide-search').fill('').catch(() => {});
  if (!(await page.getByTestId('guide-chip-hud').isVisible().catch(() => false))) { await page.getByText(/^All \d+ sections/).click().catch(() => {}); await page.waitForTimeout(250); }
  await page.getByTestId('guide-chip-hud').click().catch(() => note('hud chip click failed')); await page.waitForTimeout(400);
  await page.getByRole('heading', { name: 'Keys' }).first().scrollIntoViewIfNeeded().catch(() => note('no Keys heading')); await page.waitForTimeout(400); await page.mouse.move(640, 420); await shot('guide-keys');
  await page.getByTestId('guide-search').fill('how do I start').catch(() => {}); await page.waitForTimeout(500); await page.mouse.move(640, 420); await shot('guide-search-start');
  note('SEARCH ' + await page.evaluate(() => document.querySelector('[data-testid=field-guide]')?.innerText.slice(0, 600).replace(/\n+/g, ' | ')));
  const chips = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="guide-chip-"]')].map(e => e.getAttribute('data-testid')));
  note('CHIPS ' + chips.join(' '));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  // idle: the clock runs and nothing is done (each day advanced through the store, then the card and the frame)
  for (const day of [3, 12]) {
    await page.evaluate(d => { while (window.__cb.game.getState().game.clock.t < d) window.__cb.game.getState().advance(1); }, day);
    await page.mouse.move(640, 420); await page.waitForTimeout(500);
    await shot('idle-day' + day); note('CARD idle ' + day + ' ' + await card());
  }
}
