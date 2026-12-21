// In-world livestock shots (docs/DECISIONS.md, "Realistic livestock"): a person beside the herd at eye level (scale), the pasture from above,
// the barn yard at dawn / noon / dusk / night, the chicken coop run. The real game, not the animal viewer.
//   flock /tmp/cb.lock node scripts/restPoseShots.mjs <outDir> [port=5961] [quality=high] [only]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5961), quality = process.argv[4] || 'high', only = process.argv[5] || '', maxSlope = Number(process.argv[6] || 0.9);   // (argv[6]: the steepest patch the steep-cow frames may use; 0.42 is the most a cow lies on in the game)
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${port}/?seed=7&lowrender=1&clean`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  await page.evaluate(q => window.__cb.store.getState().setQuality(q), quality);
  const frames = async () => { await page.evaluate(() => window.__cb.qa.renderNow()); };
  const run = (n, h = 11) => page.evaluate(([n, h]) => { const { world, game } = window.__cb, g = game.getState().game; for (let i = 0; i < n; i++) { world.updatePeople(0.1, g, h, 1); world.updateLivestock(0.1, g, h, 1); } }, [n, h]);
  const shot = async (name) => { if (only && !name.includes(only)) return; await frames(); await frames(); await page.screenshot({ path: `${out}/${name}.png` }); lap(name); };
  await page.evaluate(async () => {
    const cb = window.__cb, G = cb.game; G.getState().setSpeed(0);
    const c = cb.world.camp;
    const g = structuredClone(G.getState().game);
    g.structures = g.structures.filter(x => Math.hypot(x.x - c.x, x.z - c.z) > 16);
    const B = [['farmhouse', -3, -4], ['barn', -10, -7.5], ['sheep_barn', 8, -7], ['chicken_coop', -8, 1.5], ['barnyard', 3, 5]];
    for (const [kind, dx, dz] of B) g.structures.push({ id: 'cb' + kind, kind, x: c.x + dx, z: c.z + dz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
    g.stock.goat = 4; g.stock.cow = 5; g.stock.steer = 3; g.stock.sheep = 6; g.stock.pig = 4; g.stock.rabbit = 3;
    g.clock.t = Math.floor(g.clock.t) + 0.46;
    g.gate.next = 1e9; g.gate.pending = null; g.gate.card = null;
    G.setState({ game: g });
    G.getState().advance(0.01);
    const st = cb.store.getState();
    st.setHudHidden(true); st.setTimeOfDay(11); st.setDayOfYear(172); st.setSeasonMode('summer'); st.setWeatherMode('clear');
  });
  await frames(); await run(60);
  await page.evaluate(() => { window.__cb.store.getState().setTimeOfDay(11); });
  await run(400);
  console.error('herd', await page.evaluate(() => window.__cb.world.livestock.animals().map(a => `${a.kind}@${a.x.toFixed(1)},${a.z.toFixed(1)}${a.inside ? 'i' : ''}`).join(' ')));
  // camera helpers. `look(tx, tz, dist, h, pref)`: of 16 bearings (starting with `pref`, alternating either side) the first spot `dist` away on open
  // ground from which the ground does not rise between the eye and the target (no hill in the shot, no wall), and the eye stands there at height `h`
  const look = (tx, tz, dist, h, pref = 0.4, ty = 0.12) => page.evaluate(([tx, tz, dist, h, pref, ty]) => {
    const { cam, world } = window.__cb, G = (x, z) => world.groundAt(x, z);
    let pick = null;
    for (let k = 0; k < 16 && !pick; k++) {
      const b = pref + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 8;
      const [ex, ez] = world.openSpotNear(tx + Math.cos(b) * dist, tz + Math.sin(b) * dist, 0.3);
      if (Math.hypot(ex - tx, ez - tz) < dist * 0.6 || Math.hypot(ex - tx, ez - tz) > dist * 1.5) continue;
      const ey = G(ex, ez) + Math.max(h, 0.25), gy = G(tx, tz) + ty;
      let ok = true;
      for (let i = 1; i < 14; i++) { const t = i / 14, x = ex + (tx - ex) * t, z = ez + (tz - ez) * t; if (G(x, z) > ey + (gy - ey) * t - 0.02) { ok = false; break; } }
      if (ok) pick = [ex, ez];
    }
    if (!pick) pick = world.openSpotNear(tx + Math.cos(pref) * dist, tz + Math.sin(pref) * dist, 0.3);
    window.__cb.qa.pose = null; cam.placeEye(pick[0], pick[1], tx, tz, h);
    return pick;
  }, [tx, tz, dist, h, pref, ty]);
  const centroid = (kinds) => page.evaluate(kinds => {
    const an = window.__cb.world.livestock.animals().filter(a => !a.inside && kinds.includes(a.kind));
    return an.length ? [an.reduce((s, a) => s + a.x, 0) / an.length, an.reduce((s, a) => s + a.z, 0) / an.length] : null;
  }, kinds);
  const eye = async (kinds, dist, bearing, h) => { const c = await centroid(kinds); if (!c) return false; await look(c[0], c[1], dist, h, bearing); return true; };
  const person = (kind, dx, dz) => page.evaluate(([kind, dx, dz]) => {
    const { world, game } = window.__cb, g = game.getState().game, b = world.livestock.animals().find(a => a.kind === kind && !a.inside);
    const id = g.people.find(p => !p.kid).id, a = world.family._agents.get(id);
    if (b && a) { a.x = b.x + dx; a.z = b.z + dz; a.via = []; a.wait = 99; }
    world.updatePeople(0.01, g, 11, 1);
  }, [kind, dx, dz]);
  const aerial = (kinds, radius, pitch, yaw) => page.evaluate(([kinds, radius, pitch, yaw]) => {
    const { cam, world } = window.__cb, an = world.livestock.animals().filter(a => !a.inside && kinds.includes(a.kind));
    const cx = an.length ? an.reduce((s, a) => s + a.x, 0) / an.length : world.camp.x, cz = an.length ? an.reduce((s, a) => s + a.z, 0) / an.length : world.camp.z;
    window.__cb.qa.pose = null; cam.target.set(cx, world.groundAt(cx, cz) + 0.1, cz); cam.radius = radius; cam.pitch = pitch; cam.yaw = yaw;
  }, [kinds, radius, pitch, yaw]);

  // force the lying pose on every free animal of a kind (the sim re-decides on the next update, so no update runs between this and the shot)
  const lieAll = (kind, v) => page.evaluate(([kind, v]) => { const L = window.__cb.world.livestock; L.forceLie = v; for (const a of L._agents.values()) { a.wait = 999; a.v = 0; a.via = []; } for (const a of L._agents.values()) if (a.kind === kind && !a.inside) { a.lie = v; a.wait = 999; a.graze = 0; a.v = 0; a.via = []; a.goingIn = false; } }, [kind, v]);

  // diagnostics: is the shared contact layer carrying the animals' blobs at all?
  await lieAll('goat', 1); await frames();
  console.error('DIAG', JSON.stringify(await page.evaluate(() => { const c = window.__cb.world.contact, L = window.__cb.world.livestock; const ids = L.animals().length; return { count: c.mesh.count, visible: c.mesh.visible, enabled: c.enabled, quality: c.quality, nStatic: c._nStatic, n: c._n, animals: ids, own: L._ownContact, same: L._contact === c, ro: c.mesh.renderOrder, opacity: c._mat.uniforms.uOpacity.value, night: c._mat.uniforms.uNight.value }; })));

  // blob-only frame: hide the animal meshes and shoot where a goat lies, to see whether the contact blob is on the ground
  {
    const A = await page.evaluate(() => { const L = window.__cb.world.livestock, b = L.animals().find(a => a.kind === 'goat' && !a.inside); const w = window.__cb.world; return b ? { x: b.x, z: b.z, y: b.y, ground: w.groundAt(b.x, b.z), walk: w.walkHeight(b.x, b.z) } : null; });
    console.error('DIAG2', JSON.stringify(A));
    if (A) {
      await look(A.x, A.z, 0.9, 0.3, 1.3, 0.05);
      await page.evaluate(() => { for (const b of window.__cb.world.livestock._batches.values()) b.mesh.visible = false; });
      await shot('diag-blobonly');
      await page.evaluate(() => { for (const b of window.__cb.world.livestock._batches.values()) b.mesh.visible = true; });
    }
  }
  for (const [kind, off, dist, h] of [['goat', 0.26, 1.0, 0.12], ['sheep', 0.26, 1.2, 0.13], ['pig', 0.3, 1.3, 0.13], ['cow', 0.34, 1.6, 0.17], ['steer', 0.34, 1.6, 0.17]]) {
    await lieAll(kind, 1);
    for (const [tag, bearing] of [['a', 1.3], ['b', 3.0], ['c', 5.0]]) {
      const A = await page.evaluate(kind => { const b = window.__cb.world.livestock.animals().find(a => a.kind === kind && !a.inside); return b ? [b.x, b.z] : null; }, kind);
      if (!A) break;
      let E = await look(A[0], A[1], dist, h, bearing);
      // keep the lens clear: no other animal within 1.0 of the eye (try other bearings)
      for (let t = 1; t < 8 && await page.evaluate(([E, A]) => window.__cb.world.livestock.animals().some(o => Math.hypot(o.x - E[0], o.z - E[1]) < 0.6 && Math.hypot(o.x - A[0], o.z - A[1]) > 0.05), [E, A]); t++) E = await look(A[0], A[1], dist, h, bearing + t * 0.8);
      const dx = A[0] - E[0], dz = A[1] - E[1], l = Math.hypot(dx, dz) || 1, P = [A[0] - dz / l * off, A[1] + dx / l * off];
      await page.evaluate(([P, E, A, h]) => {
        const { cam, world, game } = window.__cb, g = game.getState().game, id = g.people.find(p => !p.kid).id, a = world.family._agents.get(id);
        a.x = P[0]; a.z = P[1]; a.via = []; a.wait = 99; world.updatePeople(0.01, g, 11, 1);
        cam.placeEye(E[0], E[1], (P[0] + A[0]) / 2, (P[1] + A[1]) / 2, h);
      }, [P, E, A, h]);
      await shot(`lie-${kind}-${tag}`);
    }
  }

  // flat-ground check: the flattest open spot near camp (central-difference slope under a 0.8-unit patch), the animals of a kind put in a row there
  const flat = await page.evaluate(() => {
    const w = window.__cb.world, c = w.camp; let best = null;
    for (let dx = -40; dx <= 40; dx += 2) for (let dz = -40; dz <= 40; dz += 2) {
      const x = c.x + dx, z = c.z + dz; let lo = 1e9, hi = -1e9;
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const g = w.groundAt(x + i * 0.4, z + j * 0.4); lo = Math.min(lo, g); hi = Math.max(hi, g); }
      const [ox, oz] = w.openSpotNear(x, z, 0.5);
      if (Math.hypot(ox - x, oz - z) > 0.3) continue;
      if (!best || hi - lo < best.r) best = { x, z, r: hi - lo };
    }
    return best;
  });
  console.error('flat spot', flat);
  for (const [kind, off, dist, h] of [['goat', 0.26, 1.0, 0.12], ['sheep', 0.26, 1.2, 0.13], ['pig', 0.3, 1.3, 0.13], ['cow', 0.34, 1.6, 0.17]]) {
    await lieAll(kind, 1);
    // the other kinds go far away first so the row of this kind is alone at the flat spot
    await page.evaluate(([kind, f]) => { const L = window.__cb.world.livestock; for (const a of L._agents.values()) if (a.kind !== kind && !a.inside && !a._away) { a.x += 90; a._away = true; a.wait = 999; } }, [kind, flat]);
    await page.evaluate(([kind, f]) => { const L = window.__cb.world.livestock; let i = 0; for (const a of L._agents.values()) if (a.kind === kind && !a.inside) { const sp = { goat: 0.8, sheep: 0.9, pig: 1.1, cow: 1.9 }[kind]; a.x = f.x + 0 + (i % 3) * sp; a.z = f.z + Math.floor(i / 3) * sp * 1.4; a.y = null; a._away = false; a.rot = 0.4 * i; a.via = []; a.wait = 999; i++; } }, [kind, flat]);
    let done = 0;
    for (const [tag0, bearing] of [['a', 0.0], ['b', 1.57], ['c', 3.14], ['d', 4.71]]) {
      if (done >= 2) break;
      const tag = String.fromCharCode(97 + done);
      const A = await page.evaluate(kind => { const b = window.__cb.world.livestock.animals().find(a => a.kind === kind && !a.inside); return b ? [b.x, b.z] : null; }, kind);
      if (!A) break;
      const E = await look(A[0], A[1], dist, h, bearing);
      if (Math.hypot(E[0] - A[0], E[1] - A[1]) > dist * 1.6) { console.error('skip bearing', kind, bearing); continue; }
      done++;
      const dx = A[0] - E[0], dz = A[1] - E[1], l = Math.hypot(dx, dz) || 1, P = [A[0] - dz / l * off, A[1] + dx / l * off];
      await page.evaluate(([P, E, A, h]) => {
        const { cam, world, game } = window.__cb, g = game.getState().game, id = g.people.find(p => !p.kid).id, a = world.family._agents.get(id);
        a.x = P[0]; a.z = P[1]; a.via = []; a.wait = 99; world.updatePeople(0.01, g, 11, 1);
        cam.placeEye(E[0], E[1], (P[0] + A[0]) / 2, (P[1] + A[1]) / 2, h);
      }, [P, E, A, h]);
      await shot(`flat-${kind}-${tag}`);
    }
  }

  // steep slope: one cow at four headings (the steepest open patch within 60 units of camp), shot from the same side
  {
    const st = await page.evaluate((maxSlope) => {
      const w = window.__cb.world, c = w.camp; let best = null;
      for (let dx = -60; dx <= 60; dx += 2) for (let dz = -60; dz <= 60; dz += 2) {
        const x = c.x + dx, z = c.z + dz, gx = (w.groundAt(x + 0.4, z) - w.groundAt(x - 0.4, z)) / 0.8, gz = (w.groundAt(x, z + 0.4) - w.groundAt(x, z - 0.4)) / 0.8, sl = Math.hypot(gx, gz);
        const [ox, oz] = w.openSpotNear(x, z, 0.6);
        if (Math.hypot(ox - x, oz - z) > 0.3 || sl > maxSlope) continue;
        if (!best || sl > best.sl) best = { x, z, sl, gx, gz };
      }
      return best;
    }, maxSlope);
    console.error('steep spot', JSON.stringify(st));
    await lieAll('cow', 1);
    for (let hI = 0; hI < 4; hI++) {
      await page.evaluate(([st, hI]) => { const L = window.__cb.world.livestock; let i = 0; for (const a of L._agents.values()) { if (a.kind === 'cow' && !a.inside && i === 0) { a.x = st.x; a.z = st.z; a.y = null; a.rot = hI * Math.PI / 2; a.via = []; a.wait = 999; i++; } else if (!a.inside) { a.x += 90 * (a._away ? 0 : 1); a._away = true; a.wait = 999; } } }, [st, hI]);
      const E = await look(st.x, st.z, 2.2, 0.35, Math.atan2(st.gz, st.gx) + Math.PI / 2, 0.2);
      await shot(`steep-cow-h${hI}`);
    }
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
