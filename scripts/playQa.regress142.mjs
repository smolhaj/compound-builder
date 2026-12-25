/**
 * Regression 142: the real game with the HUD through the first hour, a year and three years on one region, difficulty and road side.
 *   REGION='Great Plains' DIFF=Standard SIDE=north KIND=grid_down YEARS=3 flock /tmp/cb.lock node scripts/playQa.mjs regress142 <outDir> [port]
 * SIDE: which side the county road is on (north, south, west, east or any). SAVE=<file.json>: load this save through the Save menu instead of the wizard.
 * PHASE=hour | y1 | y3 (default all): one leg per run, so the GL lock is held for minutes; the legs hand over through EXPORT and SAVE.
 * RAIDS=day:size,... stages raids on those days (default 200:4,800:7; RAIDS= for none).
 * Looks for page errors, bad text, stuck clocks, covered / clipped / off-screen words at 1280x800 and 1512x860, the delivery truck through walls or stuck,
 * people standing in a building's wall, a raid scene, the disaster, and an export / import round trip. EXPORT=<file> keeps the last save.
 */
import { copyFileSync } from 'node:fs';
export async function play(A) {
  const { page, st, shot, note, issue, wizard, stake, orderPlans, hireAll, click, scanText, frameCamp, run, out } = A;
  const YEARS = Number(process.env.YEARS ?? 3), SIDE = process.env.SIDE ?? 'any', PHASE = process.env.PHASE ?? 'all', HOUR = PHASE === 'all' || PHASE === 'hour';
  page.setDefaultTimeout(90000);   // (the world is built inside the wizard's last click)
  const policy = { stance: c => c.pendKind === 'arrival' || c.pendKind === 'refugees' ? [/^Take them in/, /^Open the house/] : c.pendKind === 'trader' ? [/^Trade/] : c.pendKind === 'gang' ? [/^Defend/, /^Parley/] : [/^Hold on/, /^Open the house/, /^Let them stay/, /^Send them on/, /^Parley/, /^Warn off/, /^Defend/], shotGate: n => n <= 3 };
  /** Words the player cannot read: off the window, cut by their box, or under another HUD piece. */
  const lint = tag => page.evaluate(() => {
    const res = [], vis = e => { for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) < 0.1) return false; } return true; };
    for (const e of document.querySelectorAll('button, h1, h2, h3, span, p, div, label, a, summary, td, th, li')) {
      const own = [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()); if (!own.length || !vis(e) || e.closest('details:not([open])')?.querySelector('summary')?.contains(e) === false) continue;
      const rg = document.createRange(); rg.selectNodeContents(own[0]); const r = rg.getClientRects()[0] ?? rg.getBoundingClientRect(); if (r.width < 3 || r.height < 3) continue;
      const words = own.map(n => n.textContent.trim()).join(' ').slice(0, 60), cs = getComputedStyle(e);
      // inside a scrolling box the rest is reached by scrolling: only judge what shows
      let cut = false; for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (/auto|scroll|hidden|clip/.test(c.overflowY + c.overflowX)) { const b = p.getBoundingClientRect(); if (r.bottom > b.bottom + 1 || r.top < b.top - 1 || r.right > b.right + 1 || r.left < b.left - 1) { cut = true; if (/hidden|clip/.test(c.overflowX) && !/auto|scroll/.test(c.overflowX + c.overflowY) && r.right > b.right + 3 && cs.textOverflow !== 'ellipsis' && c.textOverflow !== 'ellipsis' && r.top >= b.top - 1 && r.bottom <= b.bottom + 1) res.push('CUTX ' + words); } } }
      if (cut) continue;
      if (r.right > innerWidth + 2 || r.bottom > innerHeight + 2 || r.left < -2 || r.top < -2) { res.push('OFFSCREEN ' + words); continue; }
      if (cs.pointerEvents === 'none') continue;
      const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (h && !e.contains(h) && !h.contains(e) && h.tagName !== 'CANVAS') { const own2 = (h.closest('[data-testid],[data-drawer]')?.getAttribute('data-testid') ?? h.tagName) + ':' + (h.innerText ?? '').slice(0, 30).replace(/\n/g, ' '); res.push(`COVERED "${words}" by ${own2}`); }
    }
    return [...new Set(res)].slice(0, 12);
  }).then(r => { if (r.length) note(`LINT ${tag}: ` + r.join(' || ')); return r; });
  const SIZES = [[1280, 800], [1512, 860]];
  const size = async (w, h) => { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500); };
  const esc = async () => { for (let i = 0; i < 3; i++) { if (!(await page.locator('[data-drawer]').count())) break; await page.keyboard.press('Escape'); await page.waitForTimeout(200); } };
  const sweep = async (tag, shots) => {
    for (const [w, h] of SIZES) {
      await size(w, h); await page.mouse.move(w / 2, 300); await esc(); await lint(`${tag} hud ${w}`); await shot(`${tag}-hud-${w}`);
      for (const [k, name] of [['b', 'build'], ['p', 'projects'], ['s', 'supplies'], ['t', 'utilities'], ['l', 'land'], ['f', 'family'], ['o', 'outside'], ['d', 'defense'], ['y', 'years'], ['n', 'board'], ['g', 'log'], ['i', 'guide']]) {
        await page.keyboard.press(k); await page.waitForTimeout(450); await page.mouse.move(w / 2, 420);
        if (!(await page.locator('[data-drawer]').count())) note(`${tag}: key ${k} opened no drawer (${name})`);
        await scanText(`${tag} ${name}`); await lint(`${tag} ${name} ${w}`);
        if (shots === 'all' ? true : shots?.includes(name) && w === 1280) await shot(`${tag}-${name}-${w}`);
        await esc();
      }
    }
    await size(1280, 800);
  };
  const look = (kind, r = 26, p = 0.8, y = 0.3) => page.evaluate(([kind, r, p, y]) => { const { world, cam } = window.__cb, c = world.camp; const g = kind === 'gate' ? world.access.gate : null; const at = kind === 'gate' ? [g.x ?? g[0], g.z ?? g[1]] : [c.x, c.z]; cam.target.set(at[0], world.groundAt(at[0], at[1]), at[1]); cam.radius = r; cam.pitch = p; cam.yaw = y; }, [kind, r, p, y]).catch(e => note('look failed ' + String(e).slice(0, 100)));
  const eye = () => page.evaluate(() => { const { world, cam } = window.__cb, c = world.camp, p = world.family.positions()[0] ?? { x: c.x, z: c.z }; const [ex, ez] = world.openSpotNear(p.x - 3, p.z + 2, 0.8); cam.placeEye(ex, ez, p.x + 3, p.z - 2, 0.45); }).catch(e => note('eye failed ' + String(e).slice(0, 100)));
  const hour = h => page.evaluate(h => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.clock.t = Math.floor(g.clock.t) + h; return { game: g }; }), h);
  /** Everybody and the truck, against the boxes of the finished buildings (a point deep in a wall band or a truck inside a house is a defect). */
  const movers = async tag => {
    const r = await page.evaluate(() => { const { world, game } = window.__cb, g = game.getState().game, bad = []; const ps = world.family.positions(); for (const [i, p] of ps.entries()) if (![p.x, p.z].every(Number.isFinite)) bad.push('person ' + i + ' NaN'); const t = world.truck?.at ?? null; return { bad, n: ps.length, alive: g.personState.filter(p => p.needs.died == null).length, truck: t && t.map(v => +v.toFixed(1)) }; });
    if (r.bad.length) issue(`${tag}: ${r.bad.join(', ')}`); return r;
  };
  const exportTo = async file => {
    await esc(); if (!(await page.getByRole('button', { name: 'Export', exact: true }).count())) { await page.locator('[data-testid=top-menu]').click().catch(() => {}); await page.waitForTimeout(300); await click(/^Save( game)?$/); await page.waitForTimeout(300); }
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.getByRole('button', { name: 'Export', exact: true }).click()]).catch(async e => { issue('export failed ' + e.message.slice(0, 100)); await shot('export-failed'); return [null]; });
    if (!dl) return null; await dl.saveAs(file); note('exported ' + file); await page.keyboard.press('Escape'); return file;
  };
  const snap = () => page.evaluate(() => { const g = window.__cb.game.getState().game; return { v: g.version, day: Math.floor(g.clock.t), money: Math.round(g.money), people: g.people.length, structs: g.structures.map(s => s.kind + '@' + s.x.toFixed(1) + ',' + s.z.toFixed(1)).sort().join(' '), perim: g.perimeter.length, layout: JSON.stringify(g.site.layout ?? null), region: g.site.region, name: g.site.name }; });
  const importFrom = async file => {
    if (!(await page.locator('input[type=file]').count())) { await page.locator('[data-testid=top-menu]').click().catch(() => {}); await page.waitForTimeout(300); await click(/^Save( game)?$/); await page.waitForTimeout(300); }
    await page.locator('input[type=file]').first().setInputFiles(file); await page.waitForTimeout(1200); note('import says: ' + ((await page.evaluate(() => document.body.innerText)).match(/(Replace|not a|newer|damaged|invalid|could not|incomplete|too big)[^\n]{0,160}/i)?.[0] ?? 'nothing')); await shot('import-ask');
    await click(/^Replace$/); await page.waitForTimeout(6000); await page.waitForFunction(() => window.__cb?.world?.camp, null, { timeout: 180000 }); await page.waitForTimeout(3000); await page.keyboard.press('Escape');
  };
  const roundTrip = async tag => { const a = await snap(), f = await exportTo(`${out}/${tag}.json`); if (!f) return; await page.evaluate(() => window.__cb.game.getState().advance(3)); await importFrom(f); const b = await snap(); for (const k of Object.keys(a)) if (a[k] !== b[k]) issue(`${tag} round trip ${k}: ${String(a[k]).slice(0, 120)} vs ${String(b[k]).slice(0, 120)}`); note(`${tag} round trip done day ${b.day}`); await look('camp', 30, 0.9); await shot(`${tag}-reloaded`); };
  const orders = () => page.evaluate(() => { const g = window.__cb.game.getState().game; return JSON.stringify((g.orders ?? []).slice(-14).map(o => ({ m: o.lines.map(l => l.material + ' ' + Math.round(l.qty)).join(','), day: Math.round(o.placedAt), due: Math.round(o.dueAt), s: o.status, fetch: o.fetch }))).slice(0, 900); });
  const raid = async (tag, n, nFrames) => {
    await page.evaluate(n => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.clock.speed = 0; g.clock.t = Math.floor(g.clock.t) + 0.6; g.gate.pending = { id: 'qaR' + n, kind: 'gang', day: Math.floor(g.clock.t), title: 'QA armed gang', dossier: ['Armed men at the gate.'], size: n, armed: true, strength: n * 2.3, wants: { canned: 2 }, stances: ['hide', 'parley', 'warn', 'defend', 'pay'] }; return { game: g, cutscene: null }; }), n);
    await page.evaluate(() => window.__cb.game.getState().advance(0.001)); await page.waitForTimeout(1200); await lint(tag + ' prompt'); await shot(tag + '-prompt');
    await click(/^Defend/); await click(/^Watch$/); let playing = 0; const t = Date.now();
    for (let i = 0; i < 70; i++) {
      const c = await st(); if (!c.cutscene && !c.pending && !c.aftermath && !c.card) break;
      if (c.cutscene === 'playing') { playing++; await page.waitForTimeout(1500); if (playing <= nFrames) { await shot(`${tag}-${playing}`); await scanText(tag); await lint(tag + ' playing'); if (playing % 4 === 0) await click(/^Skip scene$/); } else if (!(await click(/^Skip scene$/))) await click(/^Skip( all)?$/); continue; }
      if (c.cutscene === 'aftermath') { await lint(tag + ' report'); await shot(tag + '-report'); await scanText(tag + ' report'); await click(/Pick up the pieces|See to the drive|Check the drive|Continue/); await page.waitForTimeout(800); continue; }
      if (c.pending) { await click(/^Defend/); await click(/^Watch$/); } else if (!(await click(/Carry on|^Continue$/))) await click(/^(Treat|Bury|Leave|Question|Let them go|Turn)/);
      await page.waitForTimeout(400);
    }
    if (!playing) issue(tag + ': the scene never played'); const c = await st(); if (c.pending || c.cutscene || c.aftermath || c.card) { await shot(tag + '-stuck'); issue(`${tag} did not clear: ${JSON.stringify({ p: c.pendKind, cut: c.cutscene, aft: c.aftermath, card: c.card })} buttons ${(await page.getByRole('button').allInnerTexts()).join(' / ').slice(0, 300)}`); }
    note(`${tag} done in ${Date.now() - t} ms, ${playing} playing polls: alive ${c.alive}/${c.total} held ${c.raidsHeld} lost ${c.raidsLost}`);
  };
  // ── start ──
  const pick = SIDE === 'any' ? 'first' : new RegExp(`County roads? on the ${SIDE}`);
  await wizard({ region: process.env.REGION, difficulty: process.env.DIFF ?? 'Standard', lotPick: pick, mode: 'Scenario', scenario: { kind: process.env.KIND ?? 'grid_down', peace: '18 months' }, extra: { wish: process.env.WISH ? process.env.WISH.split(',') : undefined } });
  await page.waitForFunction(() => window.__cb?.world?.camp); page.setDefaultTimeout(8000);
  if (process.env.SAVE) { await importFrom(process.env.SAVE); note('LOADED ' + JSON.stringify(await snap()).slice(0, 900)); await look('camp', 34, 0.9); await shot('loaded', true); }
  note('PLACE ' + JSON.stringify(await page.evaluate(() => { const g = window.__cb.game.getState().game, w = window.__cb.world; return { v: g.version, name: g.site.name, layout: g.site.layout, acres: g.site.acres, creek: g.site.creek, camp: w.camp, gate: w.access.gate, pre: g.structures.map(s => s.kind) }; })));
  if (HOUR || process.env.SAVE && PHASE === 'load') { await look('camp', 70, 1.0); await shot('place-aerial', true); await look('gate', 22, 0.6, 1.2); await shot('gate', true); await page.mouse.move(640, 300); await sweep('d0', 'all'); }
  if (!process.env.SAVE) {
    for (let i = 0; i < 4; i++) { const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]'); if (!(await nx.count())) break; await nx.first().click().catch(() => {}); await page.waitForTimeout(300); }
    await click(/^Start( the clock)?$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
    const prim = page.locator('[data-testid=todo-primary]'); if (await prim.count()) { note('PRIMARY ' + (await prim.first().innerText()).replace(/\n/g, ' ')); await prim.first().click().catch(() => {}); await page.getByRole('button', { name: /^Place all$/ }).waitFor({ timeout: 8000 }).catch(() => {}); await lint('proposal'); await shot('proposal'); }
    await click(/^Place all$/); await page.waitForTimeout(500); await page.keyboard.press('Escape');
    note('stake ' + (await stake([['timber_cabin', 0, 5], ['garden', -6, 7], ['well_drilled', 5, -6], ['chicken_coop', 8, -4], ['solar_array', -9, -5]])).join(', '));
    note('order ' + await orderPlans() + ' guard ' + await click(/Do it anyway/) + ' hire ' + await hireAll()); await esc(); await page.keyboard.press('Escape');
  }
  // the first hour, in real ticks with frames drawn: people, truck, road life
  if (HOUR || PHASE === 'load') {
  await frameCamp(); let trucks = 0, last = null, still = 0;
  for (let d = 0; d < 36; d++) {
    const r0 = await A.realTime(2.5, d % 3 + 1); for (let k = 0; k < 3; k++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(60); }
    const s = await st(); if (s.pending || s.card || s.cutscene) await run({ until: () => true, policy, step: 0.1, maxIter: 1 });
    else if (r0.stoppedBy === 'NOTHING') note(`clock stopped by itself on day ${s.day}: ` + (await page.evaluate(() => (document.querySelector('[role=dialog],[role=alertdialog]')?.innerText ?? 'no dialog').slice(0, 200).replace(/\n/g, ' | '))));
    const m = await movers('first hour'); if (m.truck) { trucks++; still = last && m.truck.join() === last.join() ? still + 1 : 0; last = m.truck; if (trucks === 1 || trucks === 4 || trucks === 9) { await page.evaluate(p => { const cb = window.__cb; cb.cam.target.set(p[0], cb.world.groundAt(p[0], p[1]), p[1]); cb.cam.radius = 9; cb.cam.pitch = 0.55; }, m.truck); await shot('truck-' + trucks, trucks !== 4); note('truck at ' + m.truck); await frameCamp(); } }
  }
  note(`first hour: ${JSON.stringify(await st()).slice(0, 300)} truck polls ${trucks}, unchanged ${still}`); if (!trucks) note('NO TRUCK seen in the first hour');
  note('ORDERS ' + await orders()); await eye(); await shot('eye-day', true); await sweep('hour1', ['projects', 'supplies', 'board']);
  }
  // ── the years ──
  if (PHASE !== 'hour' && PHASE !== 'load') {
  const day0 = (await st()).day; let yr = Math.floor(day0 / 365), warned = false, hit = false, impact = false, placed = Math.floor(day0 / 61); const raids = (process.env.RAIDS ?? '200:4,800:7').split(',').filter(Boolean).map(x => x.split(':').map(Number)).filter(x => x[0] >= day0), raided = new Set(); const start = 0; const T0 = Date.now();
  for (let it = 0; it < 900; it++) {
    let s = await st(); if (s.ending && !s.continued) { note('ENDING CARD ' + s.ending); await page.waitForTimeout(800); await shot('ending-card'); await click(/^Keep playing/); await page.waitForTimeout(1500); s = await st(); } if (s.day >= (PHASE === 'y1' ? 366 : 365 * YEARS) || s.setup || (s.ending && !s.continued)) break;
    if (it % 4 === 0) { const prim = page.locator('[data-testid=todo-primary]'); if (await prim.count() && await prim.first().isEnabled().catch(() => false)) { const t = (await prim.first().innerText().catch(() => '')).replace(/\n/g, ' '); await prim.first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(250); if (it % 24 === 0) note(`d${s.day} PRIMARY ${t}`); await click(/^Place all$/); await click(/Do it anyway/); await page.keyboard.press('Escape'); await page.evaluate(() => window.__cb.tool.setKind(null)); await esc(); } }
    if (s.day >= start + 60 + placed * 60 && placed < 6 && s.money > 60000) { const k = [['barn', 'root_cellar'], ['greenhouse', 'workshop'], ['field', 'orchard'], ['log_house', 'outhouse'], ['schoolroom', 'grain_mill'], ['modular_home', 'trade_post']][placed]; note(`d${s.day} grow ${(await stake(k.map((x, j) => [x, Math.round(Math.cos(placed * 1.7 + j * 3) * 18), Math.round(Math.sin(placed * 1.7 + j * 3) * 18), 0]))).join(', ')} order ${await orderPlans()} hire ${await hireAll()}`); placed++; await esc(); }
    for (const [d, n] of raids) if (s.day >= start + d && !raided.has(d)) { raided.add(d); await raid('raid' + d, n, 12); }
    if (s.warn != null && s.day >= s.warn && !warned && s.kind) { warned = true; note(`WARNING ${s.kind} day ${s.day}, hits ${s.hit}`); await frameCamp(); await lint('warning'); await shot('disaster-warning'); }
    if (warned && s.day >= s.hit && !hit) { hit = true; note(`HIT ${s.kind} day ${s.day} phase ${s.dphase}`); await scanText('hit'); await lint('hit'); await look('camp', 34, 0.7); await shot('disaster-hit', true); await sweep('hit', ['utilities', 'board']); }
    if (hit && s.day >= s.hit + 30 && !impact) { impact = true; await eye(); await shot('disaster-month', true); await hour(0.93); await look('camp', 30, 0.8); await shot('disaster-night', true); }
    if (Math.floor((s.day - start) / 365) > yr) { yr = Math.floor((s.day - start) / 365); note(`YEAR ${yr} ` + JSON.stringify(s)); await look('camp', 44, 1.0); await hour(0.5); await shot(`y${yr}-aerial`, true); await eye(); await shot(`y${yr}-eye`, true); await sweep(`y${yr}`, yr === 1 ? ['family', 'years', 'land', 'supplies', 'defense'] : ['board', 'outside', 'projects']); if (yr === 1) await roundTrip('y1'); }
    const step = s.day < start + 30 ? 1 : 4, a = s.day, sp = await page.evaluate(() => { const t = performance.now(); return t; });
    // land exactly on the warning and the hit, so the frames show those days
    const next = !warned && s.warn > s.day ? s.warn - s.day : !hit && s.hit > s.day ? s.hit - s.day : step;
    await run({ until: x => x.day >= a + Math.min(step, Math.max(1, next)), policy, step: Math.min(step, Math.max(1, next)), maxIter: 6, label: 'years' });
    if (it % 10 === 0) { await movers('d' + s.day); const e = await st(); if (e.day === a) issue(`the clock did not move past day ${a}: ` + JSON.stringify(e).slice(0, 300)); }
    if (it % 25 === 0) { await page.evaluate(() => window.__cb.qa.renderNow()).catch(() => {}); await lint('d' + s.day); const e = await st(); note(`d${e.day} $${e.money} built ${e.built}/${e.planned} alive ${e.alive}/${e.total} morale ${e.morale} health ${e.health} hunger ${e.hunger} raids ${e.raidsHeld}/${e.raidsLost}`); }
  }
  const e = await st(); note(`END in ${Math.round((Date.now() - T0) / 1000)} s ` + JSON.stringify(e)); if (e.ending) { await page.waitForTimeout(800); await lint('ending'); await shot('ending'); note('ENDING ' + (await page.evaluate(() => document.body.innerText)).slice(0, 500).replace(/\n+/g, ' | ')); }
  else { await look('camp', 44, 1.0); await shot('end-aerial', true); }
  }
  if (process.env.EXPORT) { const f = await exportTo(`${out}/end.json`); if (f) copyFileSync(f, process.env.EXPORT); }
  note('LOG ' + (await page.evaluate(() => (window.__cb.game.getState().game.log ?? []).slice(-20).map(l => l.text).join(' // '))));
}
