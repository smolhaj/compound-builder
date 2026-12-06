/**
 * Save / Load dialog frames at 1280x800: title screen, empty list, saving into slots (confirm), a full list, overwrite / delete / load
 * confirms, a corrupt slot, the game-over card and its Load list, plus Esc layering and a load round trip (asserted, not just shot).
 *   node scripts/saveSlotShots.mjs <worktree> <outDir> [port]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const [root, out, portArg = '5931'] = process.argv.slice(2);
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
mkdirSync(out, { recursive: true });
const port = Number(portArg);
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0;
const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (!ok) fails++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  const shot = async name => { await page.evaluate(() => window.__cb?.qa?.renderNow?.()); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
  const dlg = () => page.getByTestId('save-slots-dialog');

  // 1. title screen with nothing saved, then its Load list (empty)
  await page.goto(`http://localhost:${port}/?lowrender`);
  await page.getByTestId('title-screen').waitFor();
  await page.waitForTimeout(2500);
  await shot('01-title');
  await page.getByTestId('title-load').click();
  await dlg().waitFor(); await page.waitForTimeout(400);
  await shot('02-title-load-empty');
  check(await page.getByTestId('slot-row-1').innerText().then(t => /Empty/.test(t) && !/Save here/.test(t)), 'title list: slots empty, no save buttons');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  check(!(await dlg().count()), 'Esc closes the dialog from the title screen');

  // 2. into a game (start fresh: ?seed=7 skips the title)
  await page.goto(`http://localhost:${port}/?lowrender&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  await page.evaluate(() => { window.__cb.store.getState().setQuality('low'); window.__cb.game.getState().setSpeed(0); });
  await page.waitForTimeout(500);
  await page.getByTestId('top-menu').click();
  await page.getByTestId('save-slots-open').click();
  await dlg().waitFor(); await page.waitForTimeout(400);
  check(!(await page.getByTestId('top-menu-panel').count()), 'opening the dialog puts the menu away');
  await shot('03-game-empty');

  // 3. save into slot 1 (named), slot 2 later
  await page.getByTestId('slot-save-1').click();
  await shot('04-save-confirm');
  await page.getByTestId('slots-name').fill('Day one, before the well');
  await page.getByTestId('slots-confirm-yes').click();
  await page.getByTestId('slot-title-1').waitFor();
  check((await page.getByTestId('slot-title-1').innerText()) === 'Day one, before the well', 'slot 1 saved with its name');
  // play on 6 days, save slot 2
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await page.evaluate(() => window.__cb.game.getState().advance(6));
  await page.getByTestId('top-menu').click(); await page.getByTestId('save-slots-open').click(); await dlg().waitFor();
  await page.getByTestId('slot-save-2').click(); await page.getByTestId('slots-confirm-yes').click();
  await page.getByTestId('slot-title-2').waitFor();
  const day2 = await page.evaluate(() => window.__cb.game.getState().game.clock.t);
  await shot('05-two-slots');

  // 4. rename, overwrite confirm, delete confirm
  await page.getByTestId('slot-rename-2').click();
  await page.getByTestId('slot-name-2').fill('Week one');
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  check((await page.getByTestId('slot-title-2').innerText()) === 'Week one', 'rename works');
  await page.getByTestId('slot-overwrite-1').click();
  await shot('06-overwrite-confirm');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  check((await dlg().count()) === 1 && !(await page.getByTestId('slots-confirm').count()), 'Esc closes the confirm first, dialog stays');
  await page.getByTestId('slot-delete-2').click();
  await shot('07-delete-confirm');
  await page.getByRole('button', { name: 'Cancel' }).click();

  // 5. corrupt slots written straight to IndexedDB
  await page.evaluate(() => new Promise((res, rej) => {
    const r = indexedDB.open('compound_builder_saves', 1);
    r.onsuccess = () => { const tx = r.result.transaction('saves', 'readwrite'), s = tx.objectStore('saves');
      s.put({ savedAt: 3, state: { version: 1, nonsense: true } }, 'slot.3');
      s.put({ name: 'Broken', date: 'Jan 1, Year 1, 6:00 AM', days: 3, alive: 4, difficulty: 'Standard', region: 'Plains', family: 'X', savedAt: 3 }, 'slot.3.meta');
      s.put({ savedAt: 1, state: 'garbage' }, 'slot.4');
      tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); };
    r.onerror = () => rej(r.error);
  }));
  await page.getByTestId('slots-close').click(); await page.getByTestId('top-menu').click(); await page.getByTestId('save-slots-open').click(); await dlg().waitFor(); await page.waitForTimeout(500);
  await shot('08-corrupt-slots');
  check(/Damaged/.test(await page.getByTestId('slot-row-3').innerText()) && !(await page.getByTestId('slot-load-3').count()), 'a slot whose game cannot be read shows Damaged, with no Load');
  check(/Damaged/.test(await page.getByTestId('slot-row-4').innerText()), 'meta-less garbage slot shows as damaged');
  await page.getByTestId('slot-export-3').waitFor();
  await shot('09-corrupt-rows-detail');
  const before = await page.evaluate(() => window.__cb.game.getState().game.clock.t);
  check(before === day2, 'the running game was not touched by the failed load');

  // 6. load slot 1 (confirm), verify the clock went back and the clock is paused
  await page.getByTestId('slot-load-1').click(); await page.waitForTimeout(400);
  await shot('10-load-confirm');
  await page.getByTestId('slots-confirm-yes').click(); await page.waitForTimeout(1200);
  const after = await page.evaluate(() => ({ t: window.__cb.game.getState().game.clock.t, speed: window.__cb.game.getState().game.clock.speed }));
  check(after.t < day2 && after.speed === 0, `loaded slot 1: clock went back (${after.t} < ${day2}) and is paused`);
  check(!(await dlg().count()), 'dialog closes after a load');
  await shot('11-after-load-recap');

  // 7. game-over card and its Load list
  await page.evaluate(() => { const G = window.__cb.game, g = structuredClone(G.getState().game); g.ending = { kind: 'wipe', day: Math.floor(g.clock.t), continued: false }; G.setState({ game: g }); });
  await page.evaluate(() => { try { window.__cb.feel?.getState?.().setRecap?.(null); } catch {} });
  await page.waitForTimeout(800);
  await shot('12-game-over-card');
  await page.getByTestId('report-load').click(); await dlg().waitFor(); await page.waitForTimeout(500);
  await shot('13-game-over-load-list');
  check(!(await page.getByTestId('slot-overwrite-1').count()), 'game-over list offers no Overwrite');
  await page.getByTestId('slot-load-1').click(); await page.waitForTimeout(1200);
  check(await page.evaluate(() => !window.__cb.game.getState().game.ending), 'loading from the game-over card replaces the ended run');
  await shot('14-after-gameover-load');
} finally { await browser.close(); vite.kill(); }
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
