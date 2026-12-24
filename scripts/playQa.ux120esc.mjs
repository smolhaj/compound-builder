/** UX 120: does one Esc close the key cheat sheet (?) in each state: nothing open, a drawer open, a starter plan up, after Place all. */
export async function play(A) {
  const { page, note, wizard, click, frameCamp } = A;
  await wizard({ difficulty: 'Standard', lotPick: 'bare' });
  await frameCamp();
  const sheet = () => page.locator('[data-testid=keys-sheet]').count();
  const probe = async tag => { await page.keyboard.press('Shift+/'); await page.waitForTimeout(400); const up = await sheet(); await page.keyboard.press('Escape'); await page.waitForTimeout(400); note(`ESC ${tag}: opened=${up} after one Esc still up=${await sheet()} tool=${await page.evaluate(() => !!window.__cb.game.getState().tool)} plan=${await page.evaluate(() => window.__cb.game.getState().planOpen)} welcome=${await page.evaluate(() => window.__cb.game.getState().welcome)}`); if (await sheet()) await page.keyboard.press('Escape'); await page.waitForTimeout(300); };
  await probe('fresh (welcome tip up)');
  await page.keyboard.press('KeyB'); await page.waitForTimeout(500);
  await probe('Build drawer open');
  const primary = page.locator('[data-testid=todo-primary]');
  if (await primary.count()) { await primary.first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(900); }
  await probe('starter plan up');
  await click(/^Place all$/); await page.waitForTimeout(600);
  await probe('after Place all');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await probe('after Place all and one more Esc');
  // the Keys entry of the Field Guide, reached the way a player would: by asking
  const shot = A.shot;
  await page.keyboard.press('KeyI'); await page.waitForTimeout(600);
  await page.getByTestId('guide-search').fill('is there a shortcut'); await page.waitForTimeout(500); await page.mouse.move(640, 420); await shot('guide-ask-shortcut');
  const hit = page.locator('[data-testid=field-guide] button, [data-testid=field-guide] a').filter({ hasText: /Keys/ }).first();
  if (await hit.count()) { await hit.click(); await page.waitForTimeout(600); await page.mouse.move(640, 420); await shot('guide-keys-entry'); } else note('no Keys hit');
  note('KEYS ' + await page.evaluate(() => document.querySelector('[data-testid=field-guide]')?.innerText.slice(0, 500).replace(/\n+/g, ' | ')));
}
