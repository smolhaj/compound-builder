/**
 * Long-game pass 111 (a copy of playthru 92 with DIFF/REGION/LOT env, a per-year JSON row (YEAR lines) and day/night eye + aerial frames at years 6, 10, 15, 20, optional DOME=1 dome try).
 * Long-game pass (playthru 92): years 4 to 20 on one Standard start, by the HUD's own buttons (goal card primary, order, hire, week ask,
 * decision cards, raid stances), time only moved by the store's advance(). Logs the card and top bar every 30 days with a clipped-text lint,
 * a frame each quarter (hour varies), cost per sim day and heap each year, a save/export and reload at YEAR_SAVE, a raid of rising size at
 * RAIDS=day:size,... and the Established / Founded cards.
 *   YEARS=21 RAIDS=1500:3,3000:6,4500:10 flock /tmp/cb.lock node scripts/playQa.mjs playthru92 <outDir> [port]
 */
import { appendFileSync } from 'node:fs';
export async function play(A) {
  const { page, st, shot, note, issue, wizard, run, click, scanText, frameCamp, stake } = A;
  let placedN = 0; page.setDefaultTimeout(Number(process.env.PW_TIMEOUT) || 4000);
  const YEARS = Number(process.env.YEARS ?? 21);
  const RAIDS = (process.env.RAIDS ?? '1500:3,3000:6,4500:10').split(',').filter(Boolean).map(x => x.split(':').map(Number));
  const FAM = new RegExp(process.env.FAMILY ?? 'two parents, two kids|a kid and both grandparents|two parents, one kid', 'i');
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const q = id => page.evaluate(i => document.querySelector(`[data-testid="${i}"]`)?.innerText.replace(/\n+/g, ' | ') ?? null, id);
  const clipLint = tag => page.evaluate(() => {
    const out = [];
    for (const e of document.querySelectorAll('button, [data-testid], h1, h2, h3, span, p, div')) {
      if (e.children.length > 0 && e.tagName === 'DIV') continue;
      const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
      if (r.right > innerWidth + 2 || r.bottom > innerHeight + 2 || r.left < -2) { if (e.innerText?.trim()) out.push('OFFSCREEN ' + e.innerText.trim().slice(0, 50)); continue; }
      if ((cs.overflowX === 'hidden' || cs.textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 3 && e.innerText?.trim()) out.push('CLIPX ' + e.innerText.trim().slice(0, 60));
    }
    return [...new Set(out)].slice(0, 8);
  }).then(r => { if (r.length) note(`LINT ${tag}: ` + r.join(' || ')); return r; });
  await wizard({ region: process.env.REGION ?? 'Appalachia', difficulty: process.env.DIFF ?? 'Standard', lotPick: process.env.LOT ?? 'first', kin: Number(process.env.KIN ?? 0), mode: process.env.MODE ?? 'Free build', extra: { family: FAM } });
  await page.mouse.move(640, 300);
  for (let i = 0; i < 4; i++) { const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]'); if (!(await nx.count())) break; await nx.first().click(); await page.waitForTimeout(300); }
  await click(/^Start( the clock)?$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  note('START ' + JSON.stringify(await st()));

  const yearRow = async (yr, s) => {
    const row = await page.evaluate(() => {
      const cb = window.__cb, gs = cb.game.getState(), g = gs.game, alive = g.personState.filter(p => p.needs.died == null);
      const avg = k => Math.round(alive.reduce((a, p) => a + (p.needs[k] ?? 0), 0) / Math.max(1, alive.length));
      let c = null; try { c = cb.census(); } catch {}
      const card = document.querySelector('[data-testid="todo-card"]');
      return { money: Math.round(g.money), foodDaysLeft: g.food?.daysLeft, foodNeed: Math.round(g.food?.needKcal ?? 0), morale: avg('morale'), health: avg('health'), people: alive.length, structs: g.structures.length, built: g.structures.filter(x => x.finishedAt !== null).length,
        pendingGate: g.gate.pending?.kind ?? null, card: card?.innerText.replace(/\n+/g, ' | ').slice(0, 600) ?? null, cardButtons: card ? [...card.querySelectorAll('button')].map(b => b.innerText.trim() + (b.disabled ? ' (disabled)' : '')) : [],
        blockerRows: document.querySelectorAll('[data-testid^="blocker"], [data-testid="goal-row"], [data-testid^="todo-row"]').length, census: c ? JSON.stringify(c).slice(0, 400) : null };
    });
    note('YEAR ' + JSON.stringify({ year: yr, day: s.day, ...row }));
    appendFileSync(`${A.out}/years.jsonl`, JSON.stringify({ year: yr, day: s.day, ...row }) + '\n');
  };
  const setHour = h => page.evaluate(hh => window.__cb.game.setState(st => { const gg = structuredClone(st.game); gg.clock.t = Math.floor(gg.clock.t) + hh; return { game: gg }; }), h);
  const yearFrames = async yr => {
    for (let k = 0; k < 3; k++) { await page.keyboard.press('Escape'); const cl = page.getByRole('button', { name: /^(Close|✕|×)$/ }); if (await cl.count()) await cl.first().click({ timeout: 1500 }).catch(() => {}); }   // (a drawer left open by the year's panels covered the frames)
    const t0 = await page.evaluate(() => window.__cb.game.getState().game.clock.t);
    for (const [tag, h] of [['day', 0.5], ['night', 0.93]]) {
      await setHour(h); await page.mouse.move(640, 300);
      for (const [vname, fn] of [
        ['aerial', () => { const c = window.__cb.world.camp, cam = window.__cb.cam; cam.target.set(c.x, 0, c.z); cam.radius = 44; cam.pitch = 1.1; cam.yaw = 0.6; }],
        ['camp', () => { const c = window.__cb.world.camp, cam = window.__cb.cam; cam.target.set(c.x, 0, c.z); cam.radius = 22; cam.pitch = 0.75; cam.yaw = 2.4; }],
        ['eye', () => { const { world, cam } = window.__cb, c = world.camp; const p = world.family.positions()[0] ?? { x: c.x, z: c.z }; const [ex, ez] = world.openSpotNear(p.x - 4, p.z + 3, 0.8); cam.placeEye(ex, ez, p.x + 4, p.z - 2, 0.45); }],
      ]) {
        await page.evaluate(fn).catch(e => note('pose ' + vname + ' failed ' + String(e).slice(0, 80)));
        const t1 = Date.now(); await shot(`y${yr}-${tag}-${vname}`); note(`FRAMETIME y${yr} ${tag} ${vname} ${Date.now() - t1} ms (software GL, incl. screenshot)`);
      }
    }
    await frameCamp(); await page.evaluate(t => window.__cb.game.setState(st => { const gg = structuredClone(st.game); gg.clock.t = t; return { game: gg }; }), t0);
  };
  const seen = new Set();
  const player = async s => {
    const c = await q('todo-card'); if (c && !seen.has(c)) { seen.add(c); note(`d${s.day} CARD: ${c.slice(0, 500)}`); }
    const prim = page.locator('[data-testid=todo-primary]');
    if (await prim.count()) { const t = await prim.first().innerText().catch(() => ''); if (await prim.first().isEnabled().catch(() => false)) { await prim.first().click({ timeout: 2000 }).catch(() => {}); note(`d${s.day} PRIMARY: ${t.replace(/\n/g, ' ')}`); await page.waitForTimeout(400); } }
    await click(/^Place all$/);
    const armed = await page.evaluate(() => window.__cb.game.getState().tool);
    if (armed) {
      const ang = placedN * 2.4, rad = 16 + 3 * (placedN % 9);
      const res = typeof armed === 'string' ? await stake([[armed, Math.round(Math.cos(ang) * rad), Math.round(Math.sin(ang) * rad), 0]]).catch(e => ['ERR ' + String(e).slice(0, 60)]) : ['n/a'];
      placedN++; note(`d${s.day} STAKE armed tool ${JSON.stringify(armed)}: ${res.join(',')}`);
      await page.evaluate(() => window.__cb.game.getState().tool && window.__cb.tool.setKind(null)); await page.keyboard.press('Escape');
    }
    for (const re of s.money > 100000 ? [/Order what the plans need|Order and hire a crew/, /^Hire a crew/, /^Fix the basics/] : [/^Hire a crew/]) {
      const b = page.getByRole('button', { name: re });
      if (await b.count() && await b.first().isEnabled().catch(() => false)) { const t = await b.first().innerText(); await b.first().click().catch(() => {}); await page.waitForTimeout(300); note(`d${s.day} CLICK ${t.replace(/\n/g, ' ')}`);
        const go = page.locator('[data-testid=fix-basics-go]'); if (await go.count()) await go.first().click().catch(() => {});
        const d = page.getByRole('button', { name: /Do it anyway/ }); if (await d.count()) { note(`d${s.day} GUARD: ${(await txt()).slice(0, 300)}`); await d.first().click().catch(() => {}); } }
    }
    // a thoughtful player taps every one-tap button the card offers (orders, hires, tree marking), not only the first one (the 92 harness stopped there and the log house waited 20 years)
    if (!process.env.PRIMARYONLY && s.day - (globalThis.__allbtn ?? -99) >= 9) { globalThis.__allbtn = s.day;
      const card = page.locator('[data-testid=todo-card]'); const bs = card.getByRole('button', { name: /^(Order|Mark trees|Hire|Stock)/ });
      const n = await bs.count();
      for (let i = 0; i < n; i++) { const b = bs.nth(i); if (!(await b.isEnabled().catch(() => false))) continue; const t = (await b.innerText().catch(() => '')).replace(/\n/g, ' ');
        await b.click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(250); note(`d${s.day} CARDBTN ${t}`);
        const d = page.getByRole('button', { name: /Do it anyway/ }); if (await d.count()) { await d.first().click().catch(() => {}); note(`d${s.day} CARDBTN guard: do it anyway`); }
        const tool = await page.evaluate(() => window.__cb.game.getState().tool); if (tool) { note(`d${s.day} CARDBTN armed tool ${JSON.stringify(tool)} (escaped)`); await page.keyboard.press('Escape'); } }
    }
    const wa = page.locator('[data-testid=week-ask]'); if (await wa.count()) { const t = (await wa.first().innerText()).replace(/\n+/g, ' | '); if (!seen.has(t)) { seen.add(t); note(`d${s.day} WEEKASK: ${t.slice(0, 300)}`); } }
  };
  // standing orders: steward, by the real Schedule panel buttons if one is on screen, else say so
  const steward = async () => {
    await page.keyboard.press('n'); await page.waitForTimeout(500); await click(/^Daily/); await page.waitForTimeout(300);
    if (await click(/^Steward$/)) { note('STEWARD set via Board > Daily'); await shot('steward-set'); await page.keyboard.press('Escape'); return true; }
    note('BOARD TABS: ' + (await page.getByRole('button').allInnerTexts()).join(' / ').slice(0, 400)); await page.keyboard.press('Escape');
    for (const k of ['s', 'f', 'p']) { await page.keyboard.press(k); await page.waitForTimeout(400); if (await click(/^Steward$/)) { note('STEWARD set via drawer ' + k); await page.keyboard.press('Escape'); return true; } await page.keyboard.press('Escape'); }
    note('STEWARD button not found in S/F/P drawers'); return false;
  };
  const landStep = async tag => {
    await page.keyboard.press('l'); await page.waitForTimeout(500); await click(/^Next door$/); await page.waitForTimeout(400);
    note(`LAND ${tag}: ` + (await q('land-ladder') ?? '(no ladder yet)') + ' // ' + (await txt()).slice(-900)); await shot(`land-${tag}`);
    const b = page.getByRole('button', { name: /^Buy \d+/ }); const n = await b.count(); note(`LAND ${tag} buy buttons: ${n}`);
    for (let i = 0; i < n; i++) { if (await b.nth(i).isEnabled().catch(() => false)) { await b.nth(i).click(); await page.waitForTimeout(300); await shot(`land-${tag}-confirm`); note('LAND confirm: ' + (await page.locator('[role=alertdialog]').first().innerText().catch(() => '?')).replace(/\n+/g, ' | ')); await click(/^Buy it for/); await page.waitForTimeout(500); note('LAND bought; toast ' + (await txt()).slice(0, 160)); break; } }
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  };
  const yearsTabs = async tag => {
    await page.keyboard.press('y'); await page.waitForTimeout(500);
    for (const t of [/^Eras & milestones$/, /^Album$/, /^Chronicle$/]) { await click(t); await page.waitForTimeout(400); await shot(`years-${tag}-${t.source.replace(/[^a-z]/gi, '').slice(0, 8)}`); note(`YEARSTAB ${tag} ${t.source}: ` + (await txt()).slice(-1500)); await clipLint('yt' + tag); }
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  };
  const policy = { stance: c => c.pendKind === 'arrival' || c.pendKind === 'refugees' ? [/^Take them in/, /^Open the house/] : c.pendKind === 'trader' ? [/^Trade/] : c.pendKind === 'gang' ? [/^Defend/, /^Parley/] : [/^Hold on/, /^Open the house/, /^Let them stay/, /^Send them on/, /^Parley/, /^Warn off/, /^Defend/], shotGate: n => n <= 40 };
  let lastDead = 0, lastLog = -99, lastQ = -99, lastYear = 0, deaths = [], stewardDone = false, saved = false, perf = [];
  const milestones = new Set();
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  for (let it = 0; it < 4000; it++) {
    const s = await st(); if (s.day >= 365 * YEARS + 1 || (s.ending && !s.continued)) break;
    if (s.day < 30 || s.day - (globalThis.__lp ?? -99) >= 9) { globalThis.__lp = s.day; await player(s); }
    if (s.day >= 100 && !globalThis.__fence) { globalThis.__fence = 1; const r = await page.evaluate(() => { const cb = window.__cb, G = cb.game, c = cb.world.camp, out = {}; for (const [kind, pts] of [['woven_wire', [[c.x - 15, c.z - 13], [c.x + 15, c.z - 13], [c.x + 15, c.z + 15], [c.x - 15, c.z + 15], [c.x - 15, c.z - 13]]]]) { const before = G.getState().game.perimeter.length; try { cb.fence.setKind(kind); for (const p of pts) cb.fence.addPoint(p[0], p[1]); cb.fence.finish(); cb.fence.setKind(null); } catch (e) { out.err = String(e).slice(0, 160); } out[kind] = G.getState().game.perimeter.length - before; out.problem = G.getState().toolProblem; } return out; }); note('FENCE ' + JSON.stringify(r)); }
    if (!process.env.NOGROW && s.day >= 90 && s.day < 365 * 14 && s.money > 300000 && s.day - (globalThis.__gw ?? -999) >= 120) { globalThis.__gw = s.day;
      const kinds = ['log_house', 'modular_home', 'barn', 'greenhouse', 'workshop', 'root_cellar', 'chicken_coop', 'smokehouse', 'garden', 'field', 'stone_house', 'schoolroom', 'grain_mill', 'trade_post'];
      const pick = [kinds[(placedN) % kinds.length], kinds[(placedN + 5) % kinds.length]];
      const list = pick.map((k, j) => [k, Math.round(Math.cos(placedN * 1.7 + j * 3) * (18 + 3 * (placedN % 8))), Math.round(Math.sin(placedN * 1.7 + j * 3) * (18 + 3 * (placedN % 8))), 0]);
      placedN += 2; note(`d${s.day} GROWTH ${(await stake(list).catch(e => ['ERR ' + String(e).slice(0, 80)])).join(',')}`);
      await A.orderPlans().catch(() => {}); note(`d${s.day} hired ${await A.hireAll().catch(() => 'err')}`); await page.keyboard.press('Escape');
    }
    if (process.env.LEVER) for (const yr of [12, 20]) if (s.day >= 365 * yr + 2 && !milestones.has('sf' + yr)) { milestones.add('sf' + yr);
      await page.evaluate(() => window.__cb.game.setState(st => { const g = structuredClone(st.game); g.lineage.selfFedDays = Math.max(g.lineage.selfFedDays, 400); const need = Math.max(1, g.food.needKcal); g.lineage.fedNeed = need * 400; g.lineage.fedGrown = need * 400 * 1.5; return { game: g }; })); note(`QA LEVER y${yr}: lineage.selfFedDays raised to 400 with a matching year-long average, so the streak holds (the harness does not farm; this is the one state edit, so the Established / Founded cards can be seen)`); }
    if (process.env.DOME && s.day >= 365 * 3 && s.money > 250000 && !milestones.has('dome')) { milestones.add('dome'); const r = await stake([['dome_earthen_4', 28, 0, 0]]).catch(e => ['ERR ' + String(e).slice(0, 80)]); note(`d${s.day} DOME try: ${r.join(',')} money ${s.money} problem ${await page.evaluate(() => window.__cb.game.getState().toolProblem)}`); await A.orderPlans().catch(() => {}); note(`d${s.day} dome hired ${await A.hireAll().catch(() => 'err')}`); }
    if (!stewardDone && s.day >= 20) { stewardDone = true; await steward(); }
    if (s.dead > lastDead) { lastDead = s.dead; const lg = await page.evaluate(() => (window.__cb.game.getState().game.log ?? []).slice(-6).map(l => l.text).join(' // ')); note(`DEATH d${s.day} (dead ${s.dead}): LOG ` + lg); await shot(`d${s.day}-death`); }
    if (s.day - lastLog >= 30) {
      lastLog = s.day; await page.mouse.move(640, 300);
      const y = await page.evaluate(() => { const g = window.__cb.game.getState().game; return JSON.stringify({ ages: g.people.map(p => `${p.first}:${p.age}${p.gen != null ? 'g' + p.gen : ''}`).slice(0, 14), era: g.lineage?.era, founded: !!g.lineage?.founded, parcels: g.parcels?.length ?? g.land?.parcels?.length ?? null }); });
      note(`STATE d${s.day} y${(s.day / 365).toFixed(1)} $${s.money} built ${s.built}/${s.planned} alive ${s.alive}/${s.total} morale ${s.morale} health ${s.health} hunger ${s.hunger} dead ${s.dead} left ${s.left} era ${s.era} raids ${s.raidsHeld}/${s.raidsLost} ${y}`);
      note('CREWS ' + await page.evaluate(() => { const g = window.__cb.game.getState().game; return JSON.stringify({ crews: (g.crews ?? []).map(c => `${c.target}:${Math.round(c.hours)}h/$${Math.round(c.paid)}`).slice(0, 8), nCrews: (g.crews ?? []).length, orders: (g.orders ?? []).filter(o => o.status === 'ordered').length, hurt: g.personState.filter(p => p.needs.died == null && (p.needs.injury || p.needs.ill)).length }); }));
      const tb = await q('top-bar-a'); note('TOPBAR ' + (tb ?? (await txt()).slice(0, 300)));
      await clipLint('d' + s.day); await scanText('d' + s.day);
    }
    if (s.day - lastQ >= 91) { lastQ = s.day; await page.mouse.move(640, 300); await frameCamp(); await page.evaluate(h => { const g = window.__cb.game; g.setState(st => { const gg = structuredClone(st.game); gg.clock.t = Math.floor(gg.clock.t) + h; return { game: gg }; }); }, (Math.floor(s.day / 91) % 2) ? 0.5 : 0.92); await shot(`d${s.day}`); note(`d${s.day} FULLTEXT ${(await txt()).slice(0, 700)}`); }
    if (Math.floor(s.day / 365) > lastYear) { lastYear = Math.floor(s.day / 365);
      await yearRow(lastYear, s);
      if ([6, 10, 15, 20].includes(lastYear)) await yearFrames(lastYear);
      if ([4, 9, 14].includes(lastYear)) await landStep('y' + lastYear);
      if ([6, 12, 13, 20].includes(lastYear)) await yearsTabs('y' + lastYear);
      const m = await page.evaluate(() => { const t0 = performance.now(), G = window.__cb.game; G.getState().advance(1); const ms = performance.now() - t0; return { msPerDay: Math.round(ms), heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), structs: G.getState().game.structures.length, people: G.getState().game.people.length, saveKB: Math.round(JSON.stringify(G.getState().game).length / 1024) }; });
      perf.push({ year: lastYear, ...m }); note('PERF ' + JSON.stringify({ year: lastYear, ...m }));
      const dc = await page.evaluate(() => { try { return JSON.stringify(window.__cb.census()).slice(0, 160); } catch (e) { return 'n/a'; } }); note('CENSUS ' + dc);
      for (const [id, k] of [['Years', 'y'], ['Family', 'f'], ['Land', 'l']]) { if (lastYear % 3 && id !== 'Years') continue; await page.keyboard.press(k); await page.waitForTimeout(600); await shot(`y${lastYear}-${id}`); note(`y${lastYear} ${id.toUpperCase()}: ` + (await txt()).slice(0, 1400)); await clipLint('open-' + id + lastYear); await page.keyboard.press('Escape'); await page.waitForTimeout(250); }
    }
    for (const [d, size] of RAIDS) if (s.day >= d && !milestones.has('raid' + d)) { milestones.add('raid' + d);
      await page.evaluate(sz => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.clock.speed = 0; g.gate.pending = { id: 'qaR' + sz, kind: 'gang', day: Math.floor(g.clock.t), title: 'QA armed gang ' + sz, dossier: ['Armed men at the gate.'], size: sz, armed: true, strength: sz * 2.5, wants: { canned: 2 }, stances: ['hide', 'parley', 'warn', 'defend', 'pay'] }; return { game: g, cutscene: null }; }), size);
      await page.evaluate(() => window.__cb.game.getState().advance(0.001)); note(`RAID size ${size} PROMPT: ` + (await txt()).slice(0, 600)); }
    if (s.day >= 365 * (Number(process.env.YEAR_SAVE ?? 10)) && !saved) { saved = true; await saveReload(); }
    const adv = s.day < 30 ? 2 : 5;
    const r = await run({ until: x => x.day >= s.day + adv, policy, step: adv, maxIter: 8, label: 'y' });
    if (r.setup) break;
    if (r.ending && !r.continued) { note('ENDING ' + r.ending); await page.waitForTimeout(800); await shot('ending-' + (JSON.parse(r.ending).kind)); note('ENDING CARD: ' + (await txt()).slice(0, 1200)); const b = page.getByRole('button', { name: /Retire and continue|Keep playing|Carry on/ }); if (await b.count()) { const t = await b.first().innerText(); await b.first().click(); await page.waitForTimeout(600); note('clicked ' + t + '; ending now ' + JSON.stringify((await st()).ending)); } else note('ENDING: NO CONTINUE BUTTON'); }
  }
  async function saveReload() {
    const before = await page.evaluate(() => { const g = window.__cb.game.getState().game; return JSON.stringify({ t: Math.round(g.clock.t * 100), money: Math.round(g.money), people: g.people.length, structs: g.structures.length, era: g.lineage?.era, perim: g.perimeter.length, log: g.log?.length, chron: g.lineage?.chronicle?.length }); });
    note('SAVE before ' + before);
    const snap = () => page.evaluate(() => { const g = window.__cb.game.getState().game; return JSON.stringify({ t: Math.round(g.clock.t * 100), money: Math.round(g.money), people: g.people.length, structs: g.structures.length, era: g.lineage?.era, perim: g.perimeter.length, log: g.log?.length, chron: g.lineage?.chronicle?.length }); });
    const menu = async () => { await page.getByTestId('top-menu').click().catch(() => note('no top-menu')); await page.waitForTimeout(300); };
    await menu(); await shot('save-menu'); note('MENU ' + (await q('top-menu-panel')));
    await page.getByTestId('save-now').click().catch(() => note('no save-now')); await page.waitForTimeout(2000); note('SAVEDAGO ' + (await q('saved-ago')));
    await page.getByTestId('save-slots-open').click().catch(() => note('no slots-open')); await page.waitForTimeout(500);
    await page.getByTestId('slot-save-1').first().click().catch(() => note('no slot-save-1')); await page.waitForTimeout(300);
    await page.getByTestId('slots-confirm-yes').click().catch(() => {}); await page.waitForTimeout(1500); await shot('slots-saved'); note('SLOTS ' + (await q('save-slots-dialog')));
    await page.getByTestId('slots-close').click().catch(() => {});
    await page.evaluate(() => window.__cb.game.getState().advance(40)); note('SAVE diverged ' + await snap());
    await menu(); await page.getByTestId('save-slots-open').click().catch(() => {}); await page.waitForTimeout(400);
    await page.getByTestId('slot-load-1').first().click().catch(() => note('no slot-load-1')); await page.waitForTimeout(400); await page.getByTestId('slots-confirm-yes').click().catch(() => {}); await page.waitForTimeout(3000);
    await page.getByTestId('slots-close').click().catch(() => {});
    note('SAVE after slot load ' + await snap()); await shot('after-slot-load');
    // a real browser reload of the game URL (no ?new), then the title's Continue
    await page.goto(`http://localhost:${A.port}/?lowrender`); await page.waitForTimeout(5000); note('RELOAD text ' + (await txt()).slice(0, 400)); await shot('reloaded');
    const cont = page.getByRole('button', { name: /^(Continue|Resume|Load)/ }); if (await cont.count()) { note('RELOAD button ' + (await cont.first().innerText())); await cont.first().click().catch(() => {}); await page.waitForTimeout(4000); }
    await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 30000 }).catch(() => note('no __cb after reload'));
    note('SAVE after reload ' + await snap().catch(e => 'ERR ' + e.message.slice(0, 80))); await shot('after-reload');
  }
  const f = await st(); note('END ' + JSON.stringify(f));
  note('PERF TABLE ' + JSON.stringify(perf));
  note('LOG ' + (await page.evaluate(() => (window.__cb.game.getState().game.log ?? []).slice(-25).map(l => l.text).join(' // '))));
  await shot('end');
}
