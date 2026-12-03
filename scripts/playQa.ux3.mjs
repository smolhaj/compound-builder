/**
 * UX polish 3 QA: wizard backdrop, first evening, Walk enter + W, save menu / autosave / Continue, first gate card.
 *   UX_W=1280 UX_H=800 flock /tmp/cb.lock node scripts/playQa.mjs ux3 <outDir> [port]
 */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, frameCamp, click, realTime, out, port } = A;
  const W = Number(process.env.UX_W ?? 1280), H = Number(process.env.UX_H ?? 800);
  const only = (process.env.UX_ONLY ?? 'wizard,evening,walk,save,gate').split(',');
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  page.setDefaultTimeout(180000); page.setDefaultNavigationTimeout(180000);   // (a shared, loaded machine)
  await page.setViewportSize({ width: W, height: H });

  if (only.includes('wizard')) {
    await page.goto(`http://localhost:${port}/?new&lowrender`);
    await page.getByText('1. Region').waitFor();
    await page.waitForFunction(() => window.__cb?.qa?.lowrender);
    await page.getByRole('button', { name: /Desert Southwest/ }).first().click();
    await page.waitForTimeout(600); await page.screenshot({ path: `${out}/wizard-1-region-desert-${W}.png` });
    await page.getByRole('button', { name: /Appalachia/ }).first().click();
    await page.waitForTimeout(400); await page.screenshot({ path: `${out}/wizard-1-region-appalachia-${W}.png` });
    await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/wizard-2-land-${W}.png` });
    // the live world behind (not under ?lowrender's blank frame): ask for a frame and shoot
    await page.evaluate(() => window.__cb.qa.renderNow()).catch(() => {}); await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/wizard-2-land-rendered-${W}.png` });
    await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/wizard-3-family-${W}.png` });
  }

  await wizard({ region: 'Appalachia', difficulty: 'Standard', lotPick: process.env.UX_LOT ?? 'bare', mode: 'Scenario', scenario: { kind: 'grid_down', peace: '3 years' }, extra: process.env.UX_LOT === 'any' ? undefined : { wish: ['Raw land'] } });
  await page.setViewportSize({ width: W, height: H });
  for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(250); }
  await page.evaluate(() => window.__cb.game.getState().setWelcome(false));
  await frameCamp(); await page.waitForTimeout(400);

  const hourNow = () => page.evaluate(() => { const t = window.__cb.game.getState().game.clock.t, f = ((t % 1) + 1) % 1; return (f * 24 + 6) % 24; });
  const setT = h => page.evaluate(hh => { const G = window.__cb.game, g = structuredClone(G.getState().game); g.clock.t = Math.floor(g.clock.t + 0.25) + (hh - 6) / 24; G.setState({ game: g }); }, h);
  // the fire catches over ~60 frames and the harness draws one frame per request (a frame costs seconds on software GL): a few frames show whether the fire is aimed to light (lit rises from 0), then it is set to its settled value
  const settle = async () => { const r = await page.evaluate(async () => { const fp = window.__cb.world.atmos.firePit; fp._lit = 0; for (let i = 0; i < 5; i++) await window.__cb.qa.renderNow(); const rising = fp.lit; fp._lit = rising > 0.02 ? 0.85 : 0; await window.__cb.qa.renderNow(); return rising; }); note('FIRE lit after 5 frames from cold: ' + r.toFixed(3) + (r > 0.02 ? ' (aimed to burn)' : ' (aimed out)')); };
  const eye = (yaw = 0.6) => page.evaluate(y => { const c = window.__cb.world.camp, cam = window.__cb.cam; cam.target.set(c.x, 0.2, c.z); cam.radius = 7; cam.pitch = 0.18; cam.yaw = y; }, yaw);

  if (only.includes('evening')) {
    await setT(17.3);
    await page.evaluate(() => window.__cb.game.getState().setSpeed(3));
    let h = 17.3, cards = [];
    for (let i = 0; i < 4000 && h < 22; i++) {
      await page.evaluate(() => { const G = window.__cb.game; for (let k = 0; k < 4; k++) G.getState().tick(0.016); });
      h = await hourNow(); cards = await page.evaluate(() => window.__feel.getState().cards.map(c => c.id + ': ' + c.title));
      if (cards.length) break;
    }
    note(`EVENING hour ${h.toFixed(2)} cards ${JSON.stringify(cards)}`);
    await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
    // the card holds about 12 s of real time; a frame costs longer than that on software GL, so shoot the DOM first
    await page.waitForTimeout(300);
    const card = await page.locator('[data-testid=milestone-card]').first().innerText().catch(() => null);
    note('EVENING CARD ' + JSON.stringify(card));
    await page.screenshot({ path: `${out}/evening-card-dom-${W}.png` }).catch(() => {});
    await frameCamp(); await page.waitForTimeout(500); await shot(`evening-card-aerial-${W}`);
    note('EVENING TEXT ' + (await txt()).slice(0, 600));
    // dismiss the card, then dusk and later at the camp
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    const dismiss = page.getByRole('button', { name: /Got it|Continue|Close|OK|Dismiss|×/ }); if (await dismiss.count()) await dismiss.first().click({ timeout: 1000 }).catch(() => {});
    for (const [hh, yaw] of [[19.6, 0.15], [21.5, 0.15], [21.5, 0.6], [2.7, 0.15]]) { await setT(hh); await eye(yaw); await settle(); await shot(`night-eye-${String(hh).replace('.', '_')}-yaw${yaw}-${W}`); }
    await setT(21.5); await frameCamp(); await page.waitForTimeout(500); await shot(`night-aerial-21_5-${W}`);
    await setT(21.5); await page.evaluate(() => window.__cb.world.camp && window.__cb.cam);
  }

  if (only.includes('walk')) {
    await setT(10); await frameCamp(); await page.waitForTimeout(400);
    const wb = page.locator('button[title*="Walk"], button[aria-label*="Walk"]').first();
    await wb.click({ force: true }); await page.waitForTimeout(1500);
    const pose = () => page.evaluate(() => { const c = window.__cb.world.camp, p = window.__cb.ws.camera.position; return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +p.y.toFixed(2), toCamp: +Math.hypot(p.x - c.x, p.z - c.z).toFixed(2) }; });
    const p0 = await pose(); note('WALK enter ' + JSON.stringify(p0));
    await page.evaluate(() => window.__cb.qa.renderNow()); await shot(`walk-1-enter-${W}`);
    // W for 2 s at 60 fps through the controller (the harness draws on request only, so real key-hold time would not tick it)
    const dist = await page.evaluate(() => { const T = window.__cb.tour, cam = window.__cb.ws.camera; const a = cam.position.clone(); T._keys.add('KeyW'); for (let i = 0; i < 120; i++) T.update(1 / 60); T._keys.delete('KeyW'); return +cam.position.distanceTo(a).toFixed(2); }).catch(e => 'n/a ' + e.message);
    note('WALK 2 s of W at 60 fps moved (world units; 1 unit = 20 ft) ' + dist + ' = ' + (typeof dist === 'number' ? Math.round(dist * 20 / 2) : '?') + ' ft/s');
    const p1 = await pose(); note('WALK after W ' + JSON.stringify(p1));
    await page.evaluate(() => window.__cb.qa.renderNow()); await shot(`walk-2-forward-${W}`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  }

  if (only.includes('save')) {
    await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
    await page.locator('[data-testid=top-menu]').click(); await page.waitForTimeout(400); await shot(`save-menu-before-${W}`);
    note('MENU before: ' + (await page.locator('[data-testid=top-menu-panel]').innerText()).replace(/\n+/g, ' | ').slice(0, 400));
    const idb = () => page.evaluate(() => new Promise(res => { const r = indexedDB.open('compound_builder_saves'); r.onsuccess = () => { const g = r.result.transaction('saves').objectStore('saves').get('autosave'); g.onsuccess = () => { r.result.close(); const v = g.result; res(v ? { savedAt: v.savedAt, t: v.state.clock.t } : null); }; }; r.onerror = () => res(null); }));
    // an advance() jump: never saved by the old code
    await page.evaluate(() => window.__cb.game.getState().advance(3));
    const t1 = await page.evaluate(() => window.__cb.game.getState().game.clock.t);
    const before = await idb(); note('IDB before Save now ' + JSON.stringify(before) + ' game t ' + t1);
    await page.locator('[data-testid=save-now]').click(); await page.waitForTimeout(800);
    const after = await idb(); note('IDB after Save now ' + JSON.stringify(after));
    if (!after || Math.abs(after.t - t1) > 1e-9) issue('Save now did not store the current clock');
    note('SAVED LINE: ' + await page.locator('[data-testid=saved-ago]').innerText()); await shot(`save-menu-after-${W}`);
    await page.keyboard.press('Escape');
    // timed autosave: dirty the clock (a tick), wait just over a minute of wall time
    await page.evaluate(() => { const G = window.__cb.game; G.getState().setSpeed(1); G.getState().tick(2); });
    const a1 = await idb(); const w0 = Date.now();
    let landed = null;
    for (let i = 0; i < 20 && !landed; i++) { await page.waitForTimeout(5000); const c = await idb(); if (c && c.savedAt !== a1.savedAt) landed = { after: Date.now() - w0, ...c }; }
    note('TIMED AUTOSAVE ' + JSON.stringify(landed) + ' (game t now ' + await page.evaluate(() => window.__cb.game.getState().game.clock.t) + ')');
    if (!landed) issue('no timed autosave within 100 s');
    // tab hide: advance, hide, the save follows at once
    await page.evaluate(() => window.__cb.game.getState().advance(2));
    const tH = await page.evaluate(() => window.__cb.game.getState().game.clock.t);
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(800); const h = await idb(); note('IDB after tab hide ' + JSON.stringify(h) + ' vs game t ' + tH);
    if (!h || h.t < tH - 1e-9) issue('tab hide did not save (the store held a later clock than the record; the sim may tick on, so the record is allowed to be newer)');
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); });
    // reload + Continue: the card shows the saved wall-clock time
    await page.goto(`http://localhost:${port}/?lowrender`); await page.waitForTimeout(5000);
    await shot(`title-${W}`);
    await click(/Continue/); await page.waitForTimeout(2500);
    await shot(`recap-${W}`);
    const rec = await page.locator('[data-testid=recap-saved]').innerText().catch(() => null);
    note(`RECAP saved line ${rec}; IDB savedAt ${new Date(h.savedAt).toString()}`);
    note('RECAP ' + (await txt()).slice(0, 500));
    await click(/Keep going/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  }

  if (only.includes('gate')) {
    const { handleGate } = A;
    const policy = { stance: c => c.pendKind === 'arrival' || c.pendKind === 'refugees' ? [/^Take them in/, /^Open the house/] : [/^Defend/, /^Parley/, /^Hide(?! panels)/, /^Warn off/] };
    let s = await st(), raid = false;
    for (let it = 0; it < 120 && !raid; it++) {
      if (s.pending || s.cutscene || s.aftermath || s.card) {
        raid = await page.evaluate(() => { const e = window.__cb.game.getState().game.gate.pending; return !!(e && (e.wave || e.armed) && e.strength > 0); });
        if (raid) break;
        await handleGate(s, policy);
      }
      await page.evaluate(() => window.__cb.game.getState().advance(15)); s = await st();
    }
    note('GATE day ' + s.day + ' raid ' + raid + ' pending ' + s.pending + ' cutscene ' + s.cutscene + ' kind ' + s.pendKind);
    await page.waitForTimeout(1500); await shot(`gate-card-${W}`);
    const sc = await page.evaluate(() => { const e = document.querySelector('[data-testid=raid-card-scroll]'); return e ? { sh: e.scrollHeight, ch: e.clientHeight } : null; });
    const cue = await page.locator('[data-testid=scroll-cue]').count();
    note('GATE scroll ' + JSON.stringify(sc) + ' more-below cue ' + cue);
    const stances = await page.locator('[data-testid=stance-buttons] button').evaluateAll(bs => bs.map(b => { const r = b.getBoundingClientRect(); return b.innerText.split('\n')[0] + '@' + Math.round(r.top) + '-' + Math.round(r.bottom); }));
    note('GATE stance buttons ' + stances.join(' ') + ' viewport ' + H);
    const talk = await page.locator('[data-testid=talk-card] button').evaluateAll(bs => bs.map(b => { const r = b.getBoundingClientRect(); return b.innerText.split('\n')[0] + '@' + Math.round(r.top) + '-' + Math.round(r.bottom); }));
    note('GATE talk options ' + talk.join(' '));
    const f = page.locator('[data-testid=odds-fold]'); if (await f.count()) { await f.click(); await page.waitForTimeout(400); await shot(`gate-card-odds-open-${W}`); }
  }
}
