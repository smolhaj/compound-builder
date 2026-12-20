/**
 * Card fix 75 frames (playthru 74 follow-up): first tip numbering, the illness alarm's order button, the year-of-food goal's order, the
 * loose-wiring row's cable button, the card staying up (as a chip) while a tool is armed, and the Supplies mark's hover reason.
 *   /tmp/cb.lock node scripts/playQa.mjs cardfix75 <outDir> [port]
 */
export async function play(A) {
  const { page, shot, wizard, note } = A;
  await page.setViewportSize({ width: 1280, height: 800 });
  const mut = fn => page.evaluate(async src => { const G = window.__cb.game, g = structuredClone(G.getState().game); await (new Function('g', 'return (async()=>{' + src + '})()'))(g); G.setState({ game: g }); }, fn);
  const cardText = () => page.evaluate(() => document.querySelector('[data-testid=todo-card],[data-testid=todo-chip]')?.innerText.replace(/\n+/g, ' | ') ?? null);
  await wizard({ region: process.env.R ?? 'Mountain West', difficulty: 'Standard', lotPick: process.env.LOT ?? 'first' });
  await page.mouse.move(640, 500); await page.waitForTimeout(1200);
  note('FIRST TIP: ' + await page.evaluate(() => document.querySelector('[data-testid=welcome]')?.innerText.replace(/\n+/g, ' | ')));
  await shot('01-first-tip');
  // a lot that already has a house: the tip opens on the food step, numbered from the step shown
  await mut("const k = await import('/src/sim/construction.ts'); for (let i = 0; i < 2; i++) { const st = k.planStructure(g, 'cottage', 30 + 12 * i, 30, 0); st.stage = 99; st.finishedAt = 0; }");
  await page.evaluate(() => { const s = window.__cb.game.getState(); s.setWelcome(false); setTimeout(() => s.setWelcome(true), 50); });
  await page.waitForTimeout(1500); note('HOUSE TIP: ' + await page.evaluate(() => document.querySelector('[data-testid=welcome]')?.innerText.replace(/\n+/g, ' | ')));
  await shot('01b-first-tip-with-house');
  await page.evaluate(() => { window.__cb.game.getState().setWelcome(false); });
  await mut("g.structures = g.structures.filter(x => x.kind !== 'cottage');");
  // peace, day 5: someone ill, no kit on the shelf
  await mut("g.clock.t = 5.5; g.disaster.phase = 'peace'; g.money = 120000; g.stock.meds = 0; g.personState[0].needs.hurt.push({ what: 'the flu', sev: 30 });");
  await page.waitForTimeout(1200); note('ILL: ' + await cardText()); await shot('02-ill-no-meds');
  // the first tier done: the year-of-food goal leads, the shelf about 55 days
  await page.evaluate(async () => { const m = await import('/src/store/feelStore.ts'); const ids = ['roof', 'water', 'food', 'power', 'drive', 'fence']; m.useFeelStore.setState({ goalMem: { seen: ids, done: ids } }); });
  await mut("g.personState[0].needs.hurt = []; g.stock.meds = 3; g.stock.canned = 0; g.stock.staples = 3;");
  await page.waitForTimeout(1200); note('PANTRY GOAL: ' + await cardText()); await shot('03-year-of-food-goal');
  // a finished house with no power
  await mut("g.utilities.grid = false; const k = await import('/src/sim/construction.ts'); const st = k.planStructure(g, 'cottage', 40, 40, 0); st.stage = 99; st.finishedAt = 0; g.stock.staples = 12;");
  await page.waitForTimeout(1200); note('WIRING: ' + await cardText()); await shot('04-loose-wiring');
  // arm the cable tool from the card
  const b = page.getByRole('button', { name: /Lay the power cable/ });
  if (await b.count()) { await b.first().click(); await page.waitForTimeout(900); note('TOOL ARMED, card: ' + await cardText()); await shot('05-tool-armed-chip'); await page.keyboard.press('Escape'); await page.mouse.move(640, 500); await page.waitForTimeout(1800); await shot('06-after-esc'); }
  else note('no cable button on the card');
  // the Supplies mark's hover
  await page.getByTestId('bar-supplies').hover(); await page.waitForTimeout(1200); await shot('07-supplies-hover');
}
