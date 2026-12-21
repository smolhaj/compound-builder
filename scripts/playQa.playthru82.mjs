/**
 * New-player year (playthru 82): the charter by its buttons, then a first year by the HUD's own buttons only
 * (goal card primary, order what the plans need, hire a crew, weekly ask, decision cards), logging card/top bar text each fortnight
 * with a clipped-text lint, and frames at day 0, 1, 7, 30, 90 ... 365 (hour varies).
 *   S=small|big flock /tmp/cb.lock node scripts/playQa.mjs playthru82 <outDir> [port]
 */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, run, click, scanText, frameCamp } = A;
  const S = process.env.S ?? 'small';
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
  const cfg = S === 'cozy'
    ? { region: 'Mountain West', difficulty: 'Cozy', lotPick: 'first', kin: 0 }
    : { region: 'Appalachia', difficulty: 'Hardcore', lotPick: 'poorest', kin: 0 };
  const YEARS = Number(process.env.YEARS ?? 3);
  await wizard(cfg);
  await page.mouse.move(640, 300);
  await shot('day0-first-view'); note('FIRST: ' + (await txt()).slice(0, 1200)); await clipLint('first');
  for (let i = 0; i < 4; i++) {
    const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]'); if (!(await nx.count())) break;
    note('TIP: ' + (await q('welcome'))); await nx.first().click(); await page.waitForTimeout(300);
  }
  await click(/^Start( the clock)?$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  await page.keyboard.press('i'); await page.waitForTimeout(700); await shot('fieldguide'); note('GUIDE: ' + (await txt()).slice(0, 800)); await clipLint('guide');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const seen = new Set();
  const player = async s => {
    const c = await q('todo-card'); if (c && !seen.has(c)) { seen.add(c); note(`d${s.day} CARD: ${c.slice(0, 700)}`); }
    const prim = page.locator('[data-testid=todo-primary]');
    if (await prim.count()) { const t = await prim.first().innerText().catch(() => ''); if (await prim.first().isEnabled().catch(() => false)) { await prim.first().click({ timeout: 2000 }).catch(() => {}); note(`d${s.day} PRIMARY: ${t.replace(/\n/g, ' ')}`); await page.waitForTimeout(500); } }
    await click(/^Place all$/);
    if (await page.evaluate(() => !!window.__cb.game.getState().tool)) { note(`d${s.day} TOOL still armed after the card's button: Esc (a player cancels it)`); await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
    if (await page.getByText(/Esc to cancel/).count()) { note(`d${s.day} TOOL ARMED after primary: ${(await txt()).slice(0, 120)}; pressing Esc (a player would finish the line or cancel)`); await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
    for (const re of [/Order what the plans need|Order and hire a crew/, /^Hire a crew/, /^Fix the basics/]) {
      const b = page.getByRole('button', { name: re });
      if (await b.count() && await b.first().isEnabled().catch(() => false)) {
        const t = await b.first().innerText(); await b.first().click().catch(() => {}); await page.waitForTimeout(400); note(`d${s.day} CLICK ${t.replace(/\n/g, ' ')}`);
        const go = page.locator('[data-testid=fix-basics-go]'); if (await go.count()) await go.first().click().catch(() => {});
        const d = page.getByRole('button', { name: /Do it anyway/ }); if (await d.count()) { note(`d${s.day} GUARD: ${(await txt()).slice(0, 300)}`); await shot(`d${s.day}-guard`); }
      }
    }
    const wa = page.locator('[data-testid=week-ask]'); if (await wa.count()) { const t = (await wa.first().innerText()).replace(/\n+/g, ' | '); if (!seen.has(t)) { seen.add(t); note(`d${s.day} WEEKASK: ${t.slice(0, 400)}`); } }
  };
  let lastDead = 0;
  const marks = [1, 7, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 365, 400, 450, 500, 550, 600, 650, 700, 730, 780, 830, 880, 930, 980, 1030, 1095]; let mi = 0, lastLog = -1;
  const policy = { stance: c => c.pendKind === 'arrival' || c.pendKind === 'refugees' ? [/^Take them in/, /^Open the house/] : c.pendKind === 'trader' ? [/^Trade/] : c.pendKind === 'gang' ? [/^Defend/, /^Parley/] : [/^Hold on/, /^Open the house/, /^Let them stay/, /^Send them on/, /^Parley/, /^Warn off/, /^Defend/], shotGate: () => true };
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  for (let it = 0; it < 500; it++) {
    const s = await st(); if (s.day >= 365 * YEARS + 1 || (s.ending && !s.continued)) break;
    await player(s);
    if (s.dead > lastDead) { lastDead = s.dead; note(`DEATH d${s.day} (dead ${s.dead}): LOG ` + (await page.evaluate(() => (window.__cb.game.getState().game.log ?? []).slice(-8).map(l => l.text).join(' // ')))); await shot(`d${s.day}-death`); }
    if (s.day - lastLog >= 21) {
      lastLog = s.day; await page.mouse.move(640, 300);
      note(`STATE d${s.day} $${s.money} built ${s.built}/${s.planned} alive ${s.alive}/${s.total} morale ${s.morale} health ${s.health} hunger ${s.hunger} dead ${s.dead} left ${s.left} gate ${s.pendKind}`);
      const tb = await q('top-bar-a'); note('TOPBAR ' + (tb ?? (await txt()).slice(0, 300)));
      await clipLint('d' + s.day); await scanText('d' + s.day);
    }
    if (s.day >= 40 && !globalThis.__pk1) { globalThis.__pk1 = 1; for (const [id, k] of [['Supplies', 's'], ['Family', 'f'], ['Projects', 'p']]) { await page.keyboard.press(k); await page.waitForTimeout(600); await shot(`d${s.day}-${id}`); note(`d${s.day} ${id.toUpperCase()}: ` + (await txt()).slice(0, 1100)); await clipLint('open-' + id); await page.keyboard.press('Escape'); await page.waitForTimeout(300); } }
    if (s.day >= 120 && !globalThis.__fort) { globalThis.__fort = 1;
      const r = await page.evaluate(() => { const cb = window.__cb, G = cb.game, c = cb.world.camp, out = {};
        for (const [kind, pts] of [['woven_wire', [[c.x - 16, c.z - 12], [c.x + 16, c.z - 12], [c.x + 16, c.z + 14], [c.x - 16, c.z + 14], [c.x - 16, c.z - 12]]], ['moat', [[c.x - 10, c.z + 20], [c.x + 10, c.z + 20]]]]) {
          const before = G.getState().game.perimeter.length;
          try { cb.fence.setKind(kind); for (const p of pts) cb.fence.addPoint(p[0], p[1]); cb.fence.finish(); cb.fence.setKind(null); } catch (e) { out[kind + 'Err'] = String(e).slice(0, 160); }
          out[kind] = G.getState().game.perimeter.length - before; out[kind + 'Problem'] = G.getState().toolProblem; }
        return out; });
      note('DEFENSE ' + JSON.stringify(r)); await frameCamp(); await shot('d' + s.day + '-defense'); }
    if (s.day >= 420 && !globalThis.__law) { globalThis.__law = 1; await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.disaster.tracks.law = 0.05; g.gate.next = Math.floor(g.clock.t) + 3; return { game: g }; })); note('QA LEVER: law track 0.05 so raids come'); }
    if (process.env.RAID && s.day >= Number(process.env.RAID) && !globalThis.__raid) { globalThis.__raid = 1;
      await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.clock.speed = 0; g.gate.pending = { id: 'qaR', kind: 'gang', day: Math.floor(g.clock.t), title: 'QA armed gang', dossier: ['Armed men at the gate.'], size: 3, armed: true, strength: 8, wants: { canned: 2 }, stances: ['hide', 'parley', 'warn', 'defend', 'pay'] }; return { game: g, cutscene: null }; }));
      await page.evaluate(() => window.__cb.game.getState().advance(0.001)); note('RAID PROMPT: ' + (await txt()).slice(0, 900)); }
    if (mi < marks.length && s.day >= marks[mi]) { mi++; await page.mouse.move(640, 300); await frameCamp(); await shot(`d${s.day}`); note(`d${s.day} FULLTEXT ${(await txt()).slice(0, 1000)}`); }
    const adv = s.day < 40 ? 1 : s.day < 100 ? 2 : 3;
    const r = await run({ until: x => x.day >= s.day + adv, policy, step: adv > 1 ? 2 : 0.9, maxIter: 8, label: 'y' });
    if (r.setup) break;
  }
  const f = await st(); note('END ' + JSON.stringify(f));
  note('LOG ' + (await page.evaluate(() => (window.__cb.game.getState().game.log ?? []).slice(-25).map(l => l.text).join(' // '))));
  await shot('end');
}
