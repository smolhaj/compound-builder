/**
 * First hour: a brand-new player from the title screen to the end of the first day, by buttons, with frames and the visible text of every step.
 *   flock /tmp/cb.lock node scripts/playQa.mjs firsthour <outDir> [port]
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
  // the guide card (after this change: three tips; before: one welcome line), then the goal card's one big button
  for (let i = 0; i < 2; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(500); await shot(`tip${i + 2}`); await hdr(`TIP${i + 2}`); }
  const primary = page.locator('[data-testid=todo-primary]');
  note('todo-primary ' + await primary.count());
  if (await primary.count()) { await primary.first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(900); await shot('starter-proposal'); await hdr('STARTER'); }
  await click(/^Place all$/); await page.waitForTimeout(600); await shot('placed'); await hdr('PLACED');
  await page.evaluate(() => window.__cb.game.getState().setSpeed(1)); await page.waitForTimeout(1500); await shot('running'); await hdr('RUNNING');
  const s = await st(); note('state ' + JSON.stringify(s));
}
