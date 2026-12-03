/**
 * QA of the Bedrooms / zoning / food nudge / famine card screens, HUD included.
 *   flock /tmp/cb.lock node scripts/newSystemsQa.mjs --out /tmp/qa/ns [--w 1280 --h 800] [--only quarters,zoning,food,famine]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5341)), outDir = resolve(opt('--out', 'shots/ns')), W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
const only = opt('--only', 'quarters,zoning,food,famine').split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(30000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const frames = async (n) => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(k => window.__cb.qa.frames >= k, f0 + n, { polling: 200 }); };
const shot = async (name) => { await page.evaluate(() => window.__cb.qa.renderNow()); await frames(2); await page.mouse.move(W - 5, H - 5); await page.screenshot({ path: `${outDir}/${W}-${name}.png` }); console.error('shot', name); };
const boot = async () => {
  await page.goto(`http://localhost:${port}/?lowrender=0.6&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  await page.evaluate(() => { window.__cb.store.getState().setQuality('low'); window.__cb.game.getState().setSpeed(0); });
};
try {
  if (only.includes('quarters')) try {
    await boot();
    await page.evaluate(() => { const cb = window.__cb, c = cb.world.camp, G = cb.game.getState();
      for (const [k, dx, dz] of [['log_house', 0, 0], ['guest_house', 14, 6], ['cottage', -14, 6]]) { const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0); if (sp) G.plan(k, sp[0], sp[1], 0); }
      G.money(d => { for (const st of d.structures) { st.stage = 99; st.finishedAt = 0; st.supplied = true; }
        const mk = (id, age, o) => ({ id, first: id, last: 'Moreno', age, kid: age < 18, body: 'f', skills: { builder: 0, gardener: 0, medic: 0, mechanic: 0, hunter: 0, negotiator: 0, teacher: 0, radio: 0 }, shirt: 0x3b5b8c, ...o });
        const add = (p) => { d.people.push(p); d.personState.push({ id: p.id, task: 'idle', target: null, needs: JSON.parse(JSON.stringify(d.personState[0].needs)) }); };
        add(mk('Rosa', 41, { origin: { kind: 'neighbor', from: 'n1', since: 2 } })); add(mk('Leo', 9, { kid: true, origin: { kind: 'neighbor', from: 'n1', since: 2 } }));
        add(mk('Abuela', 72, { elder: true, rel: { role: 'grandmother', of: d.people[0].id } })); return null; });
      G.advance(1); });
    await frames(3);
    await page.getByRole('button', { name: /^Family/ }).first().click(); await frames(2);
    if (await page.getByTestId('page-chip-home').count()) await page.getByTestId('page-chip-home').click();
    await page.getByText(/^▸ Quarters/).first().scrollIntoViewIfNeeded(); await page.getByText(/^▸ Quarters/).first().click();
    await shot('q1-fold');
    const bd = page.getByText(/^▸ Bedrooms/).first();
    if (await bd.count()) { await bd.scrollIntoViewIfNeeded(); await bd.click(); await shot('q2-bedrooms'); } else console.error('NO Bedrooms group');
    await page.getByRole('button', { name: /^Projects/ }).first().click();
    await page.evaluate(() => { const G = window.__cb.game.getState(); G.select(G.game.structures[0].id); });
    await shot('q3-drawer');
    await page.evaluate(() => { const G = window.__cb.game.getState(); G.select(G.game.structures[1].id); });
    await shot('q4-drawer-guest');
  } catch (e) { console.error('STAGE FAIL', e.message.split('\n')[0]); await page.screenshot({ path: `${outDir}/${W}-FAIL.png` }).catch(() => {}); }
  if (only.includes('zoning')) try {
    await boot();
    const info = await page.evaluate(async () => {
      const cb = window.__cb, G = cb.game, c = cb.world.camp;
      const RP = await import('/src/sim/roadPlan.ts'), RS = await import('/src/sim/roadState.ts');
      const dr = RP.driveLine(RS.roadPlanOf(G.getState().game)); const p0 = dr[0];
      // a forge 2 units in from the entrance, to one side
      const sp = cb.tool.findSpot('forge', p0[0] + 2, p0[1] + 2, 0, 20);
      cb.tool.setKind('forge'); if (sp) { cb.tool.hoverAt(sp[0], sp[1], 0); }
      return { drive: dr.length, p0, sp, camp: [c.x, c.z] };
    });
    console.error(JSON.stringify(info));
    await shot('z1-forge-ghost');
    await page.evaluate(() => { const cb = window.__cb; cb.tool._place(false, true); });
    await shot('z2-forge-staked-note');
    // hall far from the road
    await page.evaluate(() => { const cb = window.__cb, c = cb.world.camp, sp = cb.tool.findSpot('meeting_hall', c.x - 8, c.z - 8, 0, 40); cb.tool.setKind('meeting_hall'); if (sp) { cb.tool.hoverAt(sp[0], sp[1], 0); cb.tool._place(false, true); } });
    await shot('z3-hall-staked-note');
    // (the hover snap put the forge off the drive in the run above: move it to the entrance, as a player who clicked there would)
    await page.evaluate(async () => { const RP = await import('/src/sim/roadPlan.ts'), RS = await import('/src/sim/roadState.ts'), G = window.__cb.game.getState(); const p0 = RP.driveLine(RS.roadPlanOf(G.game))[0]; G.money(d => { const f = d.structures.find(x => x.kind === 'forge'); f.x = p0[0] - 3; f.z = p0[1] + 3; return null; }); });
    // finish both, permits cleared, then the board
    await page.evaluate(() => { const G = window.__cb.game.getState(); G.money(d => { for (const st of d.structures) { st.stage = 99; st.finishedAt = 0; st.supplied = true; st.permit = 'ok'; } return null; }); G.advance(1); });
    await frames(2);
    await page.getByRole('button', { name: /^Board/ }).first().click();
    await shot('z4-board');
    console.error('zoning eval:', JSON.stringify(await page.evaluate(async () => { const Z = await import('/src/sim/zoning.ts'), B = await import('/src/sim/compoundBoard.ts'); const g = window.__cb.game.getState().game; const RP = await import('/src/sim/roadPlan.ts'), RS = await import('/src/sim/roadState.ts'), C = await import('/src/sim/construction.ts'); return { st: g.structures.map(x => [x.kind, x.stage, C.isFinished(x), x.unplaced, Math.round(x.x), Math.round(x.z)]), d0: RP.driveLine(RS.roadPlanOf(g))[0], line: Z.zoningLine(g), read: Z.zoningOf(g).findings, decisions: B.compoundBoard(g).decisions.map(d => d.id + ':' + d.text.slice(0, 50)) }; })));
    console.error('board text:', (await page.evaluate(() => document.body.innerText)).match(/Zoning[^\n]*/g));
  } catch (e) { console.error('STAGE FAIL', e.message.split('\n')[0]); await page.screenshot({ path: `${outDir}/${W}-FAIL.png` }).catch(() => {}); }
  if (only.includes('food')) try {
    await boot();
    const board = async (name) => { await page.getByRole('button', { name: /^Board/ }).first().click(); await shot(name); console.error(name, (await page.evaluate(() => document.body.innerText)).match(/Food[^\n]*\n[^\n]*/g)); await page.keyboard.press('Escape'); };
    await page.evaluate(() => { const cb = window.__cb, c = cb.world.camp, G = cb.game.getState();
      const sp = cb.tool.findSpot('field', c.x + 6, c.z, 0, 30); if (sp) G.plan('field', sp[0], sp[1], 0);
      G.money(d => { d.stock.canned = 40; d.stock.staples = 0; d.stock.fresh = 0; d.stock.frozen = 0; d.money = 30000; for (const st of d.structures) { st.permit = 'ok'; } return null; }); G.advance(0.1); });
    await frames(3);
    await shot('f1-hud'); await board('f1-board-crew-row');
    await page.evaluate(() => { const G = window.__cb.game.getState(); G.money(d => { for (const st of d.structures) if (st.kind === 'field') { st.stage = 99; st.finishedAt = 0; st.supplied = true; } d.stock.canned = 12; return null; }); G.advance(0.1); });
    await frames(3);
    await shot('f2-hud'); await board('f2-board-shelf-row');
    const btn = page.getByRole('button', { name: /Stock some food/ }).first();
    if (await btn.count()) { await btn.click(); await shot('f3-shop-food'); } else console.error('NO Stock some food button');
  } catch (e) { console.error('STAGE FAIL', e.message.split('\n')[0]); await page.screenshot({ path: `${outDir}/${W}-FAIL.png` }).catch(() => {}); }
  if (only.includes('famine')) try {
    await boot();
    await page.evaluate(async () => {
      const SC = await import('/src/sim/survivalCards.ts'), SE = await import('/src/sim/regions.ts'), CL = await import('/src/sim/climate.ts'), ST = await import('/src/sim/state.ts');
      const G = window.__cb.game; const g = structuredClone(G.getState().game);
      g.disaster.kind = 'drought'; g.disaster.hitAt = g.clock.t - 1600; g.utilities.storedL = 0;
      const doy = ST.calendarOf(g.clock).doy; g.clock.t += (SE.seasons(CL.regionFor ? CL.regionFor(g.site) : g.site).harvest[0] - 30 - doy + 365) % 365;
      g.stock.staples = 0; g.stock.canned = 4; g.stock.fresh = 0; g.stock.frozen = 0; g.gate.pending = null;
      SC.survivalDay(g); G.setState({ game: g });
      window.__famine1 = SC.survivalOf(g)?.card?.kind;
    });
    console.error('card1', await page.evaluate(() => window.__famine1));
    await frames(3); await shot('d1-famine-first');
    await page.evaluate(async () => {
      const SC = await import('/src/sim/survivalCards.ts'), G = window.__cb.game; const g = structuredClone(G.getState().game);
      SC.closeCard(g); g.clock.t += SC.FAMINE_AGAIN_DAYS + 1; g.stock.canned = 1; SC.survivalDay(g); G.setState({ game: g });
      window.__famine2 = SC.survivalOf(g)?.card?.kind;
    });
    console.error('card2', await page.evaluate(() => window.__famine2));
    await frames(3); await shot('d2-famine-second');
  } catch (e) { console.error('STAGE FAIL', e.message.split('\n')[0]); await page.screenshot({ path: `${outDir}/${W}-FAIL.png` }).catch(() => {}); }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
