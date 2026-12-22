/**
 * Placement frustration sweep (playthru 109): per scene (region x lot kind) boot the place, then
 *  A) lay the real starter plan (what "Place all" does) and report what the plan could not site,
 *  B) on a fresh boot, put the typical build order through the real placement tool: for every piece aim the ghost at 40 spots round the camp
 *     (5 rings x 8 bearings, as a player would hover), log the share the tool shows green and the words it shows on the red ones
 *     (toolProblem), then stake it at the nearest legal spot (findSpot, 30 u then 60 u) and carry on with that piece standing,
 *  C) a woven-wire fence ring round the camp, the way the harness does.
 * Output: one JSON line per scene in <out>/frustration.jsonl.
 *   flock /tmp/cb.lock node scripts/placeFrustration109.mjs --scenes mountain_west:hillside --out /tmp/claude-0/playthru109/pf --port 5871
 *   scene syntax region:lot[:acres][:creek] ; lot "classic" = the regional forty with no lot archetype
 */
import { spawn } from 'node:child_process';
import { mkdirSync, appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5871)), outDir = resolve(opt('--out', '/tmp/claude-0/playthru109/pf')), seed = opt('--seed', '7');
const scenes = opt('--scenes', 'appalachia:hillside').split(',');
const skipStarter = args.includes('--nostarter');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--in-process-gpu', '--num-raster-threads=1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
const ORDER = ['log_house', 'well_hand', 'solar_array', 'garden', 'field', 'barn', 'chicken_coop', 'workshop', 'root_cellar', 'sheep_barn', 'guest_house', 'greenhouse', 'metal_garage', 'outhouse', 'travel_trailer', 'modular_home', 'cottage'];
const queryOf = (sc) => { const [region, lot, acres, creek] = sc.split(':'); return `seed=${seed}&region=${region}` + (lot && lot !== 'classic' ? `&lot=${lot}&lotseed=${seed}&relief=8&acres=${acres || 40}&elev=1800` : '') + (creek ? '&lotcreek' : ''); };
async function boot(sc) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message.slice(0, 200)));
  await page.goto(`http://localhost:${port}/?lowrender=0.9&looktier=low&clean&firsthour&${queryOf(sc)}`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender && window.__cb?.tool, null, { timeout: 1200000 });
  await page.evaluate(() => { window.__cb.game.getState().setSpeed(0); window.__cb.game.setState(s => ({ game: { ...s.game, money: 5e7 } })); });
  return page;
}
const starter = async (page) => page.evaluate(async () => {
  const cb = window.__cb, G = cb.game;
  const { useWorldStore } = await import('/src/store/worldStore.ts');
  const { planStarter } = await import('/src/sim/starterCompound.ts');
  const w = useWorldStore.getState();
  const plan = planStarter(G.getState().game, { query: w.siteQuery, geo: w.siteGeo });
  const now = plan.pieces.filter(p => !p.later);
  const n = G.getState().layStarter(now, plan.yard && !plan.yard.later ? plan.yard.plan : null, w.siteGeo);
  return { planned: plan.pieces.length, now: now.length, laid: n, home: plan.pieces.find(p => p.key === 'home' && !p.later) ? 1 : 0, later: plan.pieces.filter(p => p.later).map(p => p.key), keys: now.map(p => p.key), siting: plan.siting ? JSON.stringify(plan.siting).slice(0, 200) : null, structures: G.getState().game.structures.length };
});
const order = async (page, kinds) => page.evaluate(async (kinds) => {
  const cb = window.__cb, c = cb.world.camp, G = cb.game, T = cb.tool, out = [];
  const { KIT, snapCenter } = await import('/src/game/buildkit/kit.ts');
  const prob = () => G.getState().toolProblem;
  for (let ki = 0; ki < kinds.length; ki++) {
    const kind = kinds[ki];
    if (!KIT[kind]) { out.push({ kind, missing: true }); continue; }
    const rec = { kind, aims: 0, ok: 0, reasons: {}, first: null, spot: null, placed: false };
    const sweep = (rot) => {
      for (const r of [5, 9, 13, 18, 24]) for (let a = 0; a < 8; a++) {
        const x = c.x + Math.cos(a * Math.PI / 4 + 0.3) * r, z = c.z + Math.sin(a * Math.PI / 4 + 0.3) * r;
        T.setKind(kind); T.hoverAt(x, z, rot);
        rec.aims++;
        if (T._ok) rec.ok++; else { const w = prob() ?? '(no text)'; rec.reasons[w] = (rec.reasons[w] ?? 0) + 1; if (!rec.first) rec.first = w; }
      }
      T.setKind(null);
    };
    sweep(0);
    let sp = T.findSpot(kind, c.x, c.z, 0, 30), far = false;
    if (!sp) { sp = T.findSpot(kind, c.x, c.z, 0, 70); far = !!sp; }
    if (sp) {
      rec.spot = [Math.round(sp[0] - c.x), Math.round(sp[1] - c.z), far ? 'far' : 'near', Math.round(Math.hypot(sp[0] - c.x, sp[1] - c.z))];
      const before = G.getState().game.structures.length;
      T.setKind(kind); T.hoverAt(sp[0], sp[1], 0); T.placeHere(); T.setKind(null);
      rec.placed = G.getState().game.structures.length > before;
      if (!rec.placed) { rec.why = [prob(), T._ok, G.getState().toast ?? G.getState().message ?? null, !!G.getState().spendAsk, JSON.stringify(Object.keys(G.getState()).filter(k => /ask|toast|flash/i.test(k)))]; }
    }
    out.push(rec);
    if (kind === 'well_hand' && !rec.placed) kinds.splice(kinds.indexOf(kind) + 1, 0, 'well_drilled');   // (too deep to dig by hand is a water rule, not a siting one: the player drills)
  }
  return out;
}, kinds);
// D) a joiner's home the way the sim stakes it (sim/joinerHome autoSpot, then the world re-checks the spot once: GameCanvas `spotted` -> world.siteImprovements): where it ends up and whether the kit still calls that spot legal
const joiners = async (page) => page.evaluate(async () => {
  const cb = window.__cb, G = cb.game, out = [];
  const { autoSpot } = await import('/src/sim/joinerHome.ts');
  const { siteProblem } = await import('/src/game/buildkit/underground.ts');
  const { KIT, placementProblem } = await import('/src/game/buildkit/kit.ts');
  for (const kind of ['modular_home', 'cottage', 'travel_trailer', 'modular_home']) {
    const g = structuredClone(G.getState().game), sp = autoSpot(g, kind);
    if (!sp) { out.push({ kind, auto: null }); continue; }
    const id = 's' + g.nextId++;
    g.structures.push({ id, kind, x: sp.x, z: sp.z, rot: sp.rot, stage: 0, done: 0, supplied: false, finishedAt: null, joiner: { ids: [], kind: 'modular', spotted: false } });
    G.setState({ game: g });
    await new Promise(r => setTimeout(r, 400));
    const gm = G.getState().game, st = gm.structures.find(q => q.id === id);
    const others = gm.structures.filter(q => q.id !== id);
    out.push({ kind, auto: [Math.round(sp.x), Math.round(sp.z)], final: [Math.round(st.x), Math.round(st.z)], spotted: !!st.joiner?.spotted, moved: Math.hypot(st.x - sp.x, st.z - sp.z) > 0.01, problem: siteProblem(KIT[kind], st.x, st.z, st.rot, cb.tool._site, others), plain: placementProblem(KIT[kind], st.x, st.z, st.rot, cb.tool._site, others), inflated: placementProblem({ ...KIT[kind], cellsX: KIT[kind].cellsX + 2, cellsZ: KIT[kind].cellsZ + 2 }, st.x, st.z, st.rot, cb.tool._site, others), rot: st.rot, built: cb.world._built?.size });
  }
  return out;
});
const fence = async (page) => page.evaluate(() => { const cb = window.__cb, G = cb.game, c = cb.world.camp, o = {}; const pts = [[c.x - 15, c.z - 13], [c.x + 15, c.z - 13], [c.x + 15, c.z + 15], [c.x - 15, c.z + 15], [c.x - 15, c.z - 13]]; const before = G.getState().game.perimeter.length; try { cb.fence.setKind('woven_wire'); for (const p of pts) cb.fence.addPoint(p[0], p[1]); cb.fence.finish(); cb.fence.setKind(null); } catch (e) { o.err = String(e).slice(0, 120); } o.added = G.getState().game.perimeter.length - before; o.problem = G.getState().toolProblem; return o; });
for (const sc of scenes) {
  try {
    const rec = { scene: sc, seed };
    let page = await boot(sc);
    rec.site = await page.evaluate(() => { const g = window.__cb.game.getState().game; return { acres: g.site.acres, lot: g.site.lot?.kind ?? null, creek: g.site.creek ?? null, camp: [Math.round(window.__cb.world.camp.x), Math.round(window.__cb.world.camp.z)], stream: !!window.__cb.world.parcel.hasStream }; });
    if (!skipStarter) { try { rec.starter = await starter(page); } catch (e) { rec.starter = { err: String(e).slice(0, 160) }; } await page.close(); page = await boot(sc); }
    rec.order = await order(page, ORDER);
    try { rec.joiners = await joiners(page); } catch (e) { rec.joiners = [{ err: String(e).slice(0, 160) }]; }
    try { rec.fence = await fence(page); } catch (e) { rec.fence = { err: String(e).slice(0, 120) }; }
    await page.close();
    appendFileSync(`${outDir}/frustration.jsonl`, JSON.stringify(rec) + '\n');
    lap(`${sc}: starter ${rec.starter ? rec.starter.laid + '/' + rec.starter.now : '-'} placed ${rec.order.filter(o => o.placed).length}/${rec.order.length}`);
  } catch (e) { lap(`ERR ${sc}: ${String(e).slice(0, 200)}`); }
}
await browser.close(); vite.kill(); process.exit(0);
