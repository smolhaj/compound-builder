/** QA sweep 39: what sweep 31 did not cover. Phases (env PHASES, comma list; default all):
 *   night     later game: a few days at speed, then night and dawn, eye level and aerial, HUD on
 *   weather   rain, snow, storm, fog with the HUD on (the weather layer is driven the way scripts/sweepWeather.mjs does)
 *   raid      a raid through the real gate flow: encounter card, Watch prompt, cutscene captions, report
 *   save      export to JSON, import it, reload from IndexedDB; the HUD and world must match
 *   classic   Classic layout (Alt+L) and the High tier once each
 *   build     the Build flow: house, wall, gate, the ghost, the refusals, Esc
 *    flock /tmp/cb.lock node scripts/playQa.mjs qa39 <outDir> [port]      (env: PHASES=night,weather  REGION=Appalachia  VP=1280x800)
 * Frames per phase, notes.txt, issues.txt (clipped text, metric units, UK spelling, console noise, bad text). */
import { readFileSync, writeFileSync } from 'node:fs';
export async function play(A) {
  const { page, st, shot, note, issue, wizard, click, stake, run, scanText, out } = A;
  const [vw, vh] = (process.env.VP ?? '1280x800').split('x').map(Number);
  await page.setViewportSize({ width: vw, height: vh });
  const phases = (process.env.PHASES ?? 'night,weather,raid,cards,save,classic,build').split(',');
  page.on('console', m => { if (m.type() === 'warning' && !/GL Driver Message/.test(m.text())) issue('console warning: ' + m.text().slice(0, 200)); });
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const METRIC = /(\d\s?(km|kg|cm|mm|m²|m2|°C|ml)\b|\d\s?m\b(?!\w)|\blit(er|re)s?\b|\bmeters?\b|\bmetres?\b|\bkilo(gram|meter|metre)s?\b|\bhectares?\b)/i;
  const UK = /\b(colour|neighbour|centre|armour|metre|litre|favour|honour|labour|defence|grey|organis|realis|travell|cancell|programme|tyre|kerb)/i;
  const checks = async tag => {
    const r = await page.evaluate(() => {
      const out = [];
      const scrolls = el => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p); if (/auto|scroll/.test(o.overflowY) && p.scrollHeight > p.clientHeight) return true; } return false; };
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('canvas,svg')) continue;
        const b = el.getBoundingClientRect(); if (b.width < 4 || b.height < 4) continue;
        if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
        const clamp = cs.webkitLineClamp && cs.webkitLineClamp !== 'none';
        const clipX = el.scrollWidth > el.clientWidth + 2 && /hidden|clip/.test(cs.overflowX) && cs.textOverflow !== 'ellipsis';
        const clipY = !clamp && el.scrollHeight > el.clientHeight + 2 && /hidden|clip/.test(cs.overflowY);
        const off = (b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.left < -1) && !scrolls(el);
        if (clipX || clipY || off) out.push((clipX ? 'clipX ' : '') + (clipY ? 'clipY ' : '') + (off ? 'offscreen ' : '') + `[${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.width)}x${Math.round(b.height)}] ` + (el.textContent || '').replace(/\s+/g, ' ').slice(0, 70));
      }
      return out.slice(0, 12);
    });
    for (const x of r) issue(`${tag}: ${x}`);
    const t = await page.evaluate(() => document.body.innerText);
    const m = t.match(METRIC), u = t.match(UK);
    if (m) issue(`${tag}: metric text "${t.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\n/g, ' ')}"`);
    if (u) issue(`${tag}: UK spelling "${t.slice(Math.max(0, u.index - 30), u.index + 30).replace(/\n/g, ' ')}"`);
    await scanText(tag);
  };
  const eye = (dx = 3, dz = 3, face = 0.42) => page.evaluate(([dx, dz, face]) => { const cb = window.__cb, w = cb.world, c = w.camp; window.__cb.qa.pose = null; const [fx, fz] = w.openSpotNear(c.x + dx, c.z + dz, 0.6); w.qaFigure?.(fx, fz); const [ex, ez] = w.openSpotNear(fx - 2.4, fz + 1.4, 0.6); cb.cam.placeEye(ex, ez, fx, fz, face); }, [dx, dz, face]);
  const aerial = (r = 30, pitch = 0.75) => page.evaluate(([r, pitch]) => { const c = window.__cb.world.camp, cam = window.__cb.cam; window.__cb.qa.pose = null; cam.target.set(c.x, window.__cb.world.groundAt(c.x, c.z), c.z); cam.radius = r; cam.pitch = pitch; cam.yaw = 0.5; }, [r, pitch]);
  const hour = () => page.evaluate(() => { const t = window.__cb.game.getState().game.clock.t; return ((t - Math.floor(t)) * 24 + 6) % 24; });
  const toHour = async h => { const cur = await hour(); let d = (h - cur) / 24; if (d <= 0) d += 1; await page.evaluate(d => window.__cb.game.getState().advance(d), d); await page.waitForTimeout(600); note(`hour now ${(await hour()).toFixed(1)}`); };
  const finish = () => page.evaluate(() => { const G = window.__cb.game; G.setState(s => { const g = structuredClone(s.game); g.money = Math.max(g.money, 2_000_000); for (const x of g.structures) { x.stage = 99; x.done = 0; x.supplied = true; x.finishedAt = 0; x.permit = 'ok'; } return { game: g }; }); });
  const start = async (tag, extra = {}) => {
    await wizard({ region: process.env.REGION ?? 'Appalachia', difficulty: 'Standard', lotPick: 'first', mode: 'Surprise', ...extra });
    await page.waitForTimeout(600);
    for (let i = 0; i < 6; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(250); }
    await click(/^(Got it|Close|Skip)/); await page.keyboard.press('Escape');
    note(`${tag}: start ` + JSON.stringify(await stake([['timber_cabin', 0, 3], ['garden', -5, 6], ['workshop', 8, -2], ['chicken_coop', -8, -4]])));
    await finish();
    if (!process.env.KEEP_DRAWER) await page.getByTestId('drawer-close').first().click({ timeout: 1500 }).catch(() => {});
  };
  const phase = async (name, fn) => { if (!phases.includes(name)) return; try { note('=== PHASE ' + name); await fn(); } catch (e) { issue(`phase ${name} crashed: ${e.message.slice(0, 250)}`); await shot('crash-' + name).catch(() => {}); } };
  const hudHas = async (re, tag) => { const t = await txt(); if (!re.test(t)) issue(`${tag}: HUD text lacks ${re}`); };

  // ------------------------------------------------------------ night
  await phase('night', async () => {
    await start('night');
    await page.evaluate(() => window.__cb.game.getState().setSpeed(2));
    await run({ until: x => x.day >= 5, policy: { stance: () => [/^Hide(?! panels)/, /^Hold/] }, step: 0.5, label: 'night-days' });
    await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
    await eye(); await shot('day-eye'); await checks('day eye');
    for (const [h, tag] of [[20.5, 'dusk'], [23, 'midnight'], [3, 'deepnight'], [5.7, 'dawn'], [7, 'morning']]) {
      await toHour(h);
      await eye(); await shot(`${tag}-eye-hud`); await checks(`${tag} eye`);
      await aerial(); await shot(`${tag}-aerial-hud`); await checks(`${tag} aerial`);
      if (tag === 'midnight' || tag === 'dawn') { await page.evaluate(() => window.__cb.qa.hideHud(true)); await eye(); await shot(`${tag}-eye-nohud`); await aerial(26, 0.5); await shot(`${tag}-aerial-nohud`); await page.evaluate(() => window.__cb.qa.hideHud(false)); }
    }
    note('NIGHT text: ' + (await txt()).slice(0, 700));
  });

  // ------------------------------------------------------------ weather
  await phase('weather', async () => {
    await start('weather');
    await page.evaluate(() => { window.__cb.qa.weather = true; window.__cb.store.getState().setQuality('medium'); });
    for (const [wx, h] of [['rain', 15], ['snow', 14], ['storm', 17.5], ['fog', 9]]) {
      await page.evaluate(([wx, h]) => { const cb = window.__cb, s = cb.store.getState(); s.setSeasonMode(wx === 'snow' ? 'winter' : 'fall'); s.setWeatherMode(wx); s.setTimeOfDay(h); for (let i = 0; i < 16; i++) cb.weather?.sim?.update(5, wx === 'snow' ? 'winter' : 'fall', h, wx); cb.valley?.snap?.(); }, [wx, h]);
      for (let i = 0; i < 10; i++) await page.evaluate(() => window.__cb.qa.renderNow());
      await aerial(30, 0.65); await shot(`${wx}-aerial-hud`); await checks(`${wx} aerial`);
      await eye(); await shot(`${wx}-eye-hud`); await checks(`${wx} eye`);
      note(`WEATHER ${wx} text: ` + (await txt()).slice(0, 300));
    }
    await page.evaluate(() => { const s = window.__cb.store.getState(); s.setWeatherMode('storm'); s.setTimeOfDay(22); for (let i = 0; i < 16; i++) window.__cb.weather?.sim?.update(5, 'fall', 22, 'storm'); });
    await aerial(30, 0.65); await shot('storm-night-aerial-hud'); await eye(); await shot('storm-night-eye-hud');
  });

  // ------------------------------------------------------------ raid / disaster
  await phase('raid', async () => {
    await page.addInitScript(() => {
      const real = window.requestAnimationFrame.bind(window);
      window.__manual = false; window.__q = []; window.__fakeNow = 0;
      window.requestAnimationFrame = cb => { if (!window.__manual) return real(cb); window.__q.push(cb); return window.__q.length; };
      window.__pump = ms => { window.__fakeNow += ms; const q = window.__q; window.__q = []; for (const cb of q) cb(window.__fakeNow); };
    });
    for (const [hour0, tag] of [[2.25, 'night'], [14, 'day']]) {
      await start('raid-' + tag, { });
      const info = await page.evaluate(async ([hour0]) => {
        const cb = window.__cb, G = cb.game, c = cb.world.camp;
        const { planSiege } = await import('/src/sim/siege.ts');
        const g = structuredClone(G.getState().game);
        const SUB = 0.25 / 24, day = Math.floor(g.disaster.hitAt + 20);
        g.clock.t = Math.round((day - 0.25 + hour0 / 24) / SUB) * SUB; g.clock.ticks = Math.round(g.clock.t / SUB); g.clock.speed = 0;
        g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
        g.stock.canned = 20; g.stock.meds = 3; g.stock.dog = 1; g.armory.ammo['556'] = 2000;
        for (const [i, p] of g.people.entries()) if (!p.kid || p.age >= 15) { g.armory.guns.push({ id: `g${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 5; }
        let ed = 0;
        for (let d = 1; d < 3000; d++) { const p = planSiege({ kind: 'gang', size: 10, temper: 'hard', hour: hour0, seed: g.seed * 131 + d * 7 + 1, fought: true, fightSeconds: 90 }); if (p.scenes.length >= 4 && p.scenes.some(sc => sc.kind === 'fires')) { ed = d; break; } }
        g.gate.pending = { id: 'e9', kind: 'gang', day: ed, title: 'An armed crew', dossier: ["10 of them, organized, rifles. They've been working the farms east of town.", 'They know what they want, and they think you have it.'], size: 10, armed: true, strength: 120, wants: { canned: 8, fuel: 4 }, stances: ['hide', 'parley', 'defend', 'trade'], temper: 'hard' };
        G.getState().load(g); return { day: ed };
      }, [hour0]);
      note(`RAID ${tag}: staged ` + JSON.stringify(info)); await page.waitForTimeout(3500);
      await shot(`raid-${tag}-prompt`); await checks(`raid ${tag} prompt`); note('PROMPT text: ' + (await txt()).slice(0, 700));
      await page.getByRole('button', { name: /^Defend/ }).click().catch(() => issue('raid: no Defend button'));
      await page.waitForTimeout(600); await shot(`raid-${tag}-stance`); await checks(`raid ${tag} stance`);
      await page.getByRole('button', { name: 'Watch', exact: true }).click().catch(() => issue('raid: no Watch button'));
      await page.waitForTimeout(1500);
      await page.evaluate(() => { window.__manual = true; });
      await page.waitForFunction(() => window.__q.length > 0, null, { timeout: 20000, polling: 100 }).catch(() => issue('raid: rAF never re-queued'));
      await page.evaluate(() => { window.__fakeNow = performance.now(); window.__pump(16); window.__pump(16); });
      let phase = null, k = 0, taken = 0;
      for (let i = 0; i < 400 && taken < 14; i++) {
        phase = await page.evaluate(() => { for (let j = 0; j < 6; j++) window.__pump(100); return window.__cb.game.getState().cutscene?.phase ?? null; });
        if (phase !== 'playing' && phase !== 'prompt') break;
        if (i % 22 === 0) { await page.waitForTimeout(80); await shot(`raid-${tag}-play${String(taken).padStart(2, '0')}`); await checks(`raid ${tag} play ${taken}`); const cap = await page.evaluate(() => document.querySelector('[data-testid*=caption],[class*=caption]')?.textContent ?? ''); note(`play ${taken} caption: ${cap.slice(0, 120)} | ` + (await txt()).slice(0, 160)); taken++; }
      }
      note(`RAID ${tag} cutscene phase now ${phase}`);
      await page.evaluate(() => { window.__manual = false; window.__pump(16); });
      await page.waitForTimeout(1500);
      for (let i = 0; i < 6; i++) { const q = await st(); if (!q.cutscene && !q.pending && !q.card && !q.aftermath) break; if (q.cutscene === 'aftermath') { await shot(`raid-${tag}-report`); await checks(`raid ${tag} report`); note('REPORT: ' + (await txt()).slice(0, 700)); await click(/Pick up the pieces|See to the drive/); } else if (!(await click(/^Skip scene$/))) await click(/^(Continue|Carry on|Stay the course)/); await page.waitForTimeout(700); }
      await shot(`raid-${tag}-after`); await checks(`raid ${tag} after`);
      if (tag === 'night') { /* a fresh page for the day run */ await page.goto(`http://localhost:${A.port}/?new&lowrender`); await page.waitForFunction(() => window.__cb?.qa?.lowrender); }
    }
  });

  await phase('cards', async () => {
    await start('cards');
    // the disaster arriving: the felt decision card with the HUD up
    for (const kind of ['grid_down', 'wildfire']) {
      await page.evaluate(async kind => {
        const { triggerDisaster } = await import('/src/sim/disaster.ts'); const { feltCards } = await import('/src/sim/felt/cards.ts'); const { feltSpec } = await import('/src/sim/felt/registry.ts');
        window.__cb.game.setState(s => { const g = structuredClone(s.game); g.disaster.mode = 'god'; g.disaster.phase = 'peace'; g.disaster.fx = undefined; g.gate.pending = null; g.gate.card = null; triggerDisaster(g.disaster, g.clock.t, kind, g.seed, 0); g.clock.t = g.disaster.hitAt; g.clock.speed = 0; feltCards(g, { day: 0, r: () => 0.5, once: () => true }, feltSpec(kind)); return { game: g, resumeTo: null, dayCard: null }; });
      }, kind).catch(e => issue('felt card ' + kind + ': ' + e.message.slice(0, 120)));
      await page.waitForTimeout(1200); await shot(`disaster-${kind}-card`); await checks(`disaster ${kind} card`); note(`CARD ${kind}: ` + (await txt()).slice(0, 500));
      await click(/^(Carry on|Continue|Close|OK)/); await page.waitForTimeout(400);
    }
  });

  // ------------------------------------------------------------ save / load
  await phase('save', async () => {
    await start('save');
    await page.evaluate(() => window.__cb.game.getState().advance(4));
    const snap = () => page.evaluate(() => { const g = window.__cb.game.getState().game; return { day: Math.floor(g.clock.t), money: Math.round(g.money), structs: g.structures.length, people: g.personState.length, perim: g.perimeter.length, family: g.lineage.family }; });
    const before = await snap(); note('before ' + JSON.stringify(before));
    await eye(); await shot('before-hud'); const txtBefore = await txt();
    const saveBtn = page.getByRole('button', { name: /^Save$/ }).first();
    if (!(await saveBtn.count())) { note('no top-level Save button; looking for Menu'); await click(/^Menu|Settings|☰/); await page.waitForTimeout(300); await shot('menu-open'); }
    else { await saveBtn.click(); await page.waitForTimeout(400); await shot('save-menu'); await checks('save menu'); }
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.getByRole('button', { name: /^Export$/ }).first().click().catch(() => note('no Export button'))]);
    let path = null; if (dl) { path = `${out}/export.json`; await dl.saveAs(path); note('exported ' + dl.suggestedFilename() + ' bytes ' + readFileSync(path).length); } else issue('save: Export gave no download');
    if (path) {
      // change something so the import is visible, then import
      await page.evaluate(() => window.__cb.game.getState().advance(2)); note('changed to ' + JSON.stringify(await snap()));
      if (!(await page.getByRole('button', { name: /^Import$/ }).count())) { await page.getByRole('button', { name: /^Save$/ }).first().click().catch(() => {}); await page.waitForTimeout(300); }
      await page.locator('input[type=file]').first().setInputFiles(path); await page.waitForTimeout(600); await shot('import-confirm'); await checks('import confirm');
      await click(/^Replace$/); await page.waitForTimeout(2500);
      await page.waitForFunction(() => !window.__cb.game.getState().setupOpen, null, { timeout: 20000 }).catch(() => {});
      const after = await snap(); note('after import ' + JSON.stringify(after));
      for (const k of Object.keys(before)) if (before[k] !== after[k]) issue(`save: import changed ${k}: ${before[k]} -> ${after[k]}`);
      await eye(); await shot('after-import-hud'); await checks('after import');
      const txtAfter = await txt(); if (txtAfter.length < txtBefore.length * 0.6) issue('save: HUD text much shorter after import');
      // a bad file
      writeFileSync(`${out}/bad.json`, '{"not":"a save"'); await click(/^Save$/); await page.locator('input[type=file]').first().setInputFiles(`${out}/bad.json`); await page.waitForTimeout(500); await shot('import-bad'); note('BAD FILE text: ' + (await txt()).slice(0, 300)); await checks('bad import');
      await page.keyboard.press('Escape');
    }
    // slots dialog
    await click(/^Save$/); await page.getByTestId('save-slots-open').click().catch(() => note('no slots button')); await page.waitForTimeout(400);
    await page.getByTestId('slot-save-1').click().catch(() => {}); await page.waitForTimeout(300); await page.getByTestId('slots-confirm-yes').click().catch(() => {}); await page.waitForTimeout(800);
    await shot('slots'); await checks('slots'); note('SLOTS text: ' + (await txt()).slice(0, 400));
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    // wait for autosave then reload from IndexedDB
    await page.evaluate(() => window.__cb.game.getState().advance(0.5)); await click(/^Save$/); await page.getByTestId('save-now').click().catch(() => {}); await page.waitForTimeout(1500);
    const b2 = await snap(); await page.keyboard.press('Escape');
    await page.goto(`http://localhost:${A.port}/?lowrender`); await page.waitForTimeout(4000);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 60000 }).catch(() => {});
    await shot('reload-title'); note('RELOAD text: ' + (await txt()).slice(0, 600)); await checks('reload title');
    const cont = await click(/^(Continue|Resume|Load|Play)/); note('continue clicked ' + cont); await page.waitForTimeout(3000);
    const a2 = await snap().catch(() => null); note('after reload ' + JSON.stringify(a2) + ' expected ' + JSON.stringify(b2));
    if (a2) for (const k of Object.keys(b2)) if (b2[k] !== a2[k]) issue(`save: reload changed ${k}: ${b2[k]} -> ${a2[k]}`);
    await eye().catch(() => {}); await shot('after-reload-hud'); await checks('after reload');
  });

  // ------------------------------------------------------------ classic layout and High tier
  await phase('classic', async () => {
    await start('classic');
    await page.evaluate(() => window.__cb.game.getState().advance(2));
    await eye(); await shot('layoutA-eye'); await checks('layout A');
    await page.keyboard.press('Alt+l'); await page.waitForTimeout(800);
    note('layout now ' + await page.evaluate(() => window.__cb.store.getState().layout));
    await eye(); await shot('classic-eye'); await checks('classic'); note('CLASSIC text: ' + (await txt()).slice(0, 800));
    const labels = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent).map(b => (b.innerText || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter(Boolean));
    note('CLASSIC buttons: ' + labels.join(' / ').slice(0, 1200));
    let i = 0;
    for (const lab of [...new Set(labels)].slice(0, 30)) {
      if (/^(Hide panels|Skip|Next)/.test(lab)) continue;
      const b = page.getByRole('button', { name: lab, exact: true }).first();
      if (!(await b.count()) || !(await b.isEnabled().catch(() => false))) continue;
      const before = await page.evaluate(() => document.body.innerText.length);
      await b.click({ timeout: 2500 }).catch(() => {}); await page.waitForTimeout(300);
      const after = await page.evaluate(() => document.body.innerText.length);
      if (before === after) note(`CLASSIC NOCHANGE "${lab}"`);
      if (++i % 4 === 0) await shot(`classic-btn-${i}`);
      await checks(`classic after "${lab}"`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    }
    await page.keyboard.press('Alt+l'); await page.waitForTimeout(600);
    note('layout back ' + await page.evaluate(() => window.__cb.store.getState().layout));
    await page.evaluate(() => window.__cb.store.getState().setQuality('high', true)); await page.waitForTimeout(1500);
    await eye(); await shot('high-eye-hud'); await checks('high eye');
    await aerial(); await shot('high-aerial-hud'); await checks('high aerial');
    await toHour(22).catch(() => {}); await eye(); await shot('high-night-eye'); await aerial(); await shot('high-night-aerial');
    await page.evaluate(() => window.__cb.qa.hideHud(true)); await page.waitForTimeout(200);
    await shot('high-night-aerial-nohud', true); await page.evaluate(() => window.__cb.qa.hideHud(false));
  });

  // ------------------------------------------------------------ build flow
  await phase('build', async () => {
    await wizard({ region: process.env.REGION ?? 'Appalachia', difficulty: 'Standard', lotPick: 'first', mode: 'Surprise' });
    await page.waitForTimeout(600);
    for (let i = 0; i < 6; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(250); }
    await page.keyboard.press('Escape');
    await aerial(22, 0.9); await shot('build-0-start');
    await page.getByTestId('bar-build').first().click().catch(() => click(/^Build/)); await page.waitForTimeout(600);
    await shot('build-1-drawer'); await checks('build drawer'); note('BUILD drawer: ' + (await txt()).slice(0, 700));
    const cards = page.getByTestId('build-card'); note('build cards ' + await cards.count());
    // the first card by UI, hover over the map, ghost frames
    if (await cards.count()) { await cards.first().click(); await page.waitForTimeout(500); }
    const tool = await page.evaluate(() => ({ kind: window.__cb.tool._kind ?? null, problem: window.__cb.game.getState().toolProblem }));
    note('after card click ' + JSON.stringify(tool));
    const c = await page.evaluate(() => ({ x: window.__cb.world.camp.x, z: window.__cb.world.camp.z }));
    const place = async (kind, dx, dz, rot, tag) => {
      const r = await page.evaluate(([k, dx, dz, rot]) => { const cb = window.__cb, c = cb.world.camp; cb.tool.setKind(k); cb.tool.hoverAt(c.x + dx, c.z + dz, rot); return { problem: cb.game.getState().toolProblem, hint: document.querySelector('[data-testid=cursor-hint]')?.textContent ?? null }; }, [kind, dx, dz, rot]);
      note(`HOVER ${tag} ${kind} at (${dx},${dz}): ` + JSON.stringify(r)); await page.waitForTimeout(250); await shot(`build-${tag}-ghost`); await checks(`build ${tag} ghost`); return r;
    };
    await place('timber_cabin', 4, 4, 0, 'ok');
    await place('timber_cabin', 0, 0, 0, 'overcamp');   // on top of the camp: a refusal?
    await place('timber_cabin', 200, 200, 0, 'faraway');   // far outside the lot
    await page.evaluate(() => window.__cb.tool.setKind('timber_cabin')); await page.keyboard.press('r'); await page.waitForTimeout(200);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    note('after Esc tool ' + await page.evaluate(() => String(window.__cb.tool._kind ?? null)) + ' | ' + (await txt()).slice(0, 120));
    await page.evaluate(() => window.__cb.tool.setKind(null)); await shot('build-esc');
    // place the house for real, then the wall run and a gate with the perimeter tool
    const ok = await stake([['timber_cabin', 6, 6]]); note('stake ' + JSON.stringify(ok)); await page.waitForTimeout(500); await shot('build-placed'); await checks('build placed');
    note('structures ' + await page.evaluate(() => window.__cb.game.getState().game.structures.length) + ' toast: ' + (await txt()).slice(0, 200));
    const wallPts = await page.evaluate(([x, z]) => { const cb = window.__cb; cb.fence.setKind('stone_wall'); for (const p of [[x - 14, z + 14], [x + 14, z + 14], [x + 14, z - 14]]) cb.fence.addPoint(p[0], p[1]); cb.fence.addGateAt(x, z + 14); return cb.game.getState().toolProblem; }, [c.x, c.z]).catch(e => 'ERR ' + e.message.slice(0, 120));
    note('wall drawing (before finish) problem ' + wallPts); await page.waitForTimeout(400); await shot('build-wall-preview'); await checks('build wall preview'); note('WALL preview text: ' + (await txt()).slice(0, 300));
    const wall = await page.evaluate(() => { const cb = window.__cb; const before = cb.game.getState().game.perimeter.length; cb.fence.finish(); return { added: cb.game.getState().game.perimeter.length - before, problem: cb.game.getState().toolProblem }; }).catch(e => 'ERR ' + e.message.slice(0, 120));
    note('wall ' + JSON.stringify(wall)); await page.waitForTimeout(400); await shot('build-wall'); await checks('build wall');
    const gate = await page.evaluate(([x, z]) => { const cb = window.__cb; const out = {}; try { cb.fence.setKind('wrought_iron'); cb.fence.addPoint(x - 3, z - 20); cb.fence.addPoint(x + 3, z - 20); cb.fence.addGateAt(x, z - 20); const b = cb.game.getState().game.perimeter.length; cb.fence.finish(); out.added = cb.game.getState().game.perimeter.length - b; } catch (e) { out.err = String(e).slice(0, 200); } out.problem = cb.game.getState().toolProblem; return out; }, [c.x, c.z]);
    note('gate run ' + JSON.stringify(gate)); await page.waitForTimeout(400); await shot('build-gate'); await checks('build gate');
    await page.keyboard.press('Escape'); await page.evaluate(() => { try { window.__cb.fence.setKind(null); } catch {} });
    // a refusal: a wall through the cabin, and with no money
    const bad = await page.evaluate(([x, z]) => { const cb = window.__cb; const out = {}; try { cb.fence.setKind('stone_wall'); cb.fence.addPoint(x + 2, z + 2); cb.fence.addPoint(x + 12, z + 12); out.problem = cb.game.getState().toolProblem; cb.fence.finish(); out.after = cb.game.getState().toolProblem; cb.fence.setKind(null); } catch (e) { out.err = String(e).slice(0, 200); } return out; }, [c.x, c.z]);
    note('wall through house ' + JSON.stringify(bad)); await shot('build-refusal'); await checks('build refusal');
    await page.evaluate(() => window.__cb.game.setState(s => ({ game: { ...structuredClone(s.game), money: 50 } })));
    const poor = await page.evaluate(() => { const cb = window.__cb, c = cb.world.camp; cb.tool.setKind('stone_house'); cb.tool.hoverAt(c.x + 10, c.z - 10, 0); const a = cb.game.getState().toolProblem; cb.tool.placeHere(); return { hover: a, after: cb.game.getState().toolProblem, toast: cb.game.getState().toast ?? null }; });
    note('poor placement ' + JSON.stringify(poor)); await page.waitForTimeout(400); await shot('build-poor'); await checks('build poor');
    await page.keyboard.press('Escape'); await page.evaluate(() => window.__cb.tool.setKind(null));
    await aerial(28, 0.8); await shot('build-final-aerial'); await eye(); await shot('build-final-eye');
  });
  note('qa39 done');
}
