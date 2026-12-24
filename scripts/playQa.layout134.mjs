/**
 * A week on a place whose road is not on the east (docs/layout/variety.md): the wizard with its plans, a starter stake, an order and the truck on the drive, the trip to town,
 * traffic, a staged raid through the real cutscene, the neighbors.
 *   flock /tmp/cb.lock node scripts/playQa.mjs layout134 <outDir> [port]
 */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, stake, orderPlans, hireAll, click, scanText } = A;
  // QA_REGION, QA_NOWALL=1 (an open place: the crew comes in and there is a fight)
  await wizard({ region: process.env.QA_REGION ?? 'Ozarks', difficulty: 'Standard', lotPick: /County roads? on the (north|south|west)[^\n]*creek (between|slantwise|behind)/, mode: 'Surprise', extra: { wish: ['40', 'Creek'] } });
  const walled = !process.env.QA_NOWALL;
  const lay = await page.evaluate(() => { const g = window.__cb.game.getState().game, w = window.__cb.world; return { layout: g.site.layout, acres: g.site.acres, creek: g.site.creek, camp: w.camp, gate: w.access.gate, side: !!w.county.side, yaw: window.__cb.cam.yaw, parcels: g.land.parcels.slice(0, 4).map(p => p.name) }; });
  note('LAYOUT ' + JSON.stringify(lay));
  if ((lay.layout?.facing ?? 'E') === 'E') issue('the start is on an east road');
  await shot('open', true);
  note('stake ' + (await stake([['timber_cabin', 0, 4], ['garden', -5, 6], ['outhouse', -4, -3], ['well_drilled', 4, -5], ['chicken_coop', 7, -3], ['solar_array', -7, -4], ['battery_shed', -9, 1]])).join(', '));
  note('order ' + await orderPlans() + ' hire ' + await hireAll());
  // a week in real ticks: people, the truck and the road life run on the frame clock too
  let sawTruck = false, sawCar = false, cars = 0;
  for (let d = 0; d < 28; d++) {
    await page.evaluate(() => window.__cb.game.getState().advance(0.25));
    for (let k = 0; k < 3; k++) await page.evaluate(() => window.__cb.qa.renderNow());
    const s = await st();
    if (s.pending || s.card || s.cutscene) { note('gate ' + s.pendKind); await A.handleGate(s, { stance: () => [/^Hold on/, /^Warn off/, /^Trade/, /^Turn them away/, /^Hide/] }); }
    const r = await page.evaluate(() => { const w = window.__cb.world; return { truck: w.truck?.at ?? null, road: w.roadLife?.stats?.parties ?? 0 }; });
    if (r.truck && !sawTruck) { sawTruck = true; note('truck at ' + r.truck.map(v => v.toFixed(1))); await page.evaluate(p => { const cb = window.__cb; cb.cam.target.set(p[0], cb.world.groundAt(p[0], p[1]), p[1]); cb.cam.radius = 12; cb.cam.pitch = 0.5; }, r.truck); await shot('truck', true); }
    if (r.road) { cars++; sawCar = true; }
  }
  const w1 = await st(); note('week ' + JSON.stringify({ day: w1.day, built: w1.built, planned: w1.planned, money: w1.money, alive: w1.alive, sawTruck, sawCar, cars }));
  await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.structures.forEach(x => { if (x.finishedAt === null) x.finishedAt = g.clock.t; }); return { game: g }; }));
  if (walled) {
  const r = await page.evaluate(() => { const cb = window.__cb, geo = cb.store.getState().siteGeo ?? {}; try { return cb.game.getState().fortifyRing(geo, { scope: 'core', shape: 'irregular', wall: 'stone_wall', towers: 2, towerKind: 'watchtower_wood' }); } catch (e) { return String(e); } });
  note('fortify ' + JSON.stringify(r).slice(0, 200));
  await page.evaluate(() => { window.__cb.game.setState(s => { const g = structuredClone(s.game); g.perimeter.forEach(p => { if (p.finishedAt == null) { p.finishedAt = g.clock.t; p.done = p.hours; p.supplied = true; } }); return { game: g }; }); });
  }
  await page.evaluate(() => window.__cb.game.getState().advance(1));
  await page.evaluate(() => { const cb = window.__cb, c = cb.world.camp; cb.cam.target.set(c.x, cb.world.groundAt(c.x, c.z), c.z); cb.cam.radius = 30; cb.cam.pitch = 0.75; });
  await shot(walled ? 'walled' : 'open-place', true);
  // the raid, through the real prompt and cutscene
  await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.clock.speed = 0; g.gate.pending = { id: 'qaR', kind: 'gang', day: Math.floor(g.clock.t), title: 'QA armed gang', dossier: ['Armed men at the gate.'], size: 4, armed: true, strength: 9, wants: { canned: 2 }, stances: ['hide', 'parley', 'warn', 'defend', 'pay'] }; return { game: g, cutscene: null }; }));
  await page.evaluate(() => window.__cb.game.getState().advance(0.001));
  await page.waitForTimeout(1200); await shot('prompt');
  await click(/^Defend/); await click(/^Watch$/);
  let playing = 0;
  for (let i = 0; i < 40; i++) {
    const c = await st();
    if (!c.cutscene && !c.pending) break;
    if (c.cutscene === 'playing') { playing++; await page.waitForTimeout(3000); if (playing <= 10) await shot('raid-' + playing, playing % 3 === 1); await scanText('raid'); if (playing > 10) await click(/^Skip scene$/); continue; }
    if (c.cutscene === 'aftermath') { await shot('report'); await click(/Pick up the pieces|See to the drive|Check the drive|Continue/); await page.waitForTimeout(1500); continue; }
    if (c.pending) { await click(/^Defend/); await click(/^Watch$/); }
    if (c.card || c.aftermath) await click(/Carry on|^Continue$|Treat|Bury|Leave/);
    await page.waitForTimeout(400);
  }
  if (!playing) issue('the raid scene never played');
  const b = await page.evaluate(() => { const g = window.__cb.game.getState().game; return { pending: !!g.gate.pending, held: g.gate.raidsHeld, lost: g.gate.raidsLost, log: g.log.slice(-6).map(l => l.text ?? l) }; });
  note('after the raid ' + JSON.stringify(b).slice(0, 700));
  for (let d = 0; d < 6; d++) { await page.evaluate(() => window.__cb.game.getState().advance(0.5)); const s = await st(); if (s.pending || s.card || s.cutscene) await A.handleGate(s, { stance: () => [/^Hold on/, /^Warn off/, /^Turn them away/, /^Hide/] }); }
  // a neighbor's place and the plans of the land next door
  const f = await page.evaluate(() => { const { world, cam } = window.__cb, f = world.farms[0]; if (!f) return null; cam.target.set(f.x, world.groundAt(f.x, f.z), f.z); cam.radius = 34; cam.pitch = 0.5; return [f.x, f.z]; });
  if (f) await shot('neighbor', true); else issue('no neighbor farm');
  note('END ' + JSON.stringify(await st()).slice(0, 400));
}
