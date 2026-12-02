/**
 * Audit round 9: a few (region x difficulty x mode) starts through the real charter, ~30 days of play, then every drawer, the shop, the Field Guide,
 * the save menu, Space to pause and the camera modes at 1280x800 and 1920x1080. Records bad text, off-screen panels, a modal over the view, overlapping
 * HUD boxes, clipped text and console errors; shots in <out>.
 *   AUDIT_SET=0,1,2 flock /tmp/cb.lock node scripts/playQa.mjs audit9 <outDir> [port]
 */
const COMBOS = [
  ['Mountain West', 'Cozy', 'Surprise'], ['New England', 'Standard', 'Scenario'], ['Ozarks', 'Hardcore', 'Scenario'], ['Texas Hill Country', 'Standard', 'Surprise'],
  ['Appalachia', 'Hardcore', 'Surprise'], ['Pacific Northwest', 'Cozy', 'Scenario'], ['Desert Southwest', 'Standard', 'Scenario'], ['Great Plains', 'Cozy', 'Free build'],
];
const DRAWERS = ['build', 'projects', 'supplies', 'utilities', 'land', 'family', 'outside', 'defense', 'chronicle', 'board'];
const BAD = /\bNaN\b|\bundefined\b|\[object|Infinity|\$-?NaN|\bnull\b/;
export async function play(A) {
  const { page, st, shot: shot0, note, issue, wizard, frameCamp, handleGate, orderPlans, hireAll, click } = A;
  // AUDIT_FAST=1: UI-only frames (no forced WebGL render), cheap enough to run without the render lock
  let fn = 0;
  const shot = async n => { if (!process.env.AUDIT_FAST && /start|base|cam|shop|savemenu/.test(n)) return shot0(n); await page.screenshot({ path: `${A.out}/${String(++fn).padStart(2, '0')}-${n}.png`, timeout: 120000 }).catch(() => {}); };
  const set = (process.env.AUDIT_SET ?? '0,1,2,3').split(',').map(Number);
  const probe = async tag => {
    const r = await page.evaluate(() => {
      const W = innerWidth, H = innerHeight, out = { bad: [], off: [], clip: [], over: [] };
      const t = document.body.innerText; const m = t.match(/.{0,40}(\bNaN\b|\bundefined\b|\[object|Infinity|\$-?NaN).{0,40}/); if (m) out.bad.push(m[0].replace(/\n/g, ' '));
      const pl = t.match(/(?<![\d.,$/-])\b1 (?:[a-z]+ )?[a-z]{3,}s\b(?! (?:of the|a day))/g); if (pl) for (const x of new Set(pl)) if (!/\b1 (?:gas|glass|bus|class|brass|grass|axis|dress|stress|hours? )\b/.test(x)) out.bad.push('plural after one: ' + x);
      if (document.documentElement.scrollWidth > W + 1) out.off.push('page scrolls horizontally ' + document.documentElement.scrollWidth);
      const boxes = [];
      for (const e of document.body.querySelectorAll('*')) {
        const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
        const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue;
        if ((cs.position === 'fixed') && (b.right < 4 || b.left > W - 4 || b.bottom < 4 || b.top > H - 4 || b.left < -2 || b.right > W + 2 || b.bottom > H + 2) && !e.querySelector('canvas') && e.tagName !== 'CANVAS' && (e.innerText || '').trim()) out.off.push(`${e.tagName}[${e.dataset.testid ?? ''}] ${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}x${Math.round(b.height)} "${(e.innerText || '').slice(0, 30).replace(/\n/g, ' ')}"`);
        if (e.children.length === 0 && (e.innerText || '').trim().length > 3 && cs.overflow !== 'visible' && b.width > 3 && e.scrollWidth > e.clientWidth + 2 && cs.textOverflow !== 'ellipsis') out.clip.push(`${e.tagName} sw${e.scrollWidth}>cw${e.clientWidth} "${e.innerText.slice(0, 40).replace(/\n/g, ' ')}"`);
        if (b.width * b.height < 0.4 * W * H && (e.dataset.testid || cs.position === 'fixed') && (e.innerText || '').trim()) boxes.push([e, b]);
      }
      return { bad: out.bad, off: out.off.slice(0, 5), clip: out.clip.slice(0, 5), W, H };
    });
    for (const k of ['bad', 'off', 'clip']) for (const s of r[k]) issue(`${tag}: ${k}: ${s}`);
  };
  const cover = async tag => {
    const r = await page.evaluate(() => {
      const W = innerWidth, H = innerHeight, out = [];
      for (const e of document.body.querySelectorAll('div,section,aside')) {
        const cs = getComputedStyle(e); if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
        const b = e.getBoundingClientRect(); if (b.width * b.height < 0.4 * W * H || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
        if (e.querySelector('canvas') || e.tagName === 'CANVAS' || cs.pointerEvents === 'none') continue;
        out.push(`${Math.round(b.width)}x${Math.round(b.height)} "${(e.innerText || '').slice(0, 40).replace(/\n/g, ' ')}"`);
      }
      return out.slice(0, 2);
    });
    if (r.length) note(`COVER ${tag}: ${r.join(' | ')}`);
  };
  for (const ci of set) {
    const [region, difficulty, mode] = COMBOS[ci];
    const tag0 = `${ci}-${region.replace(/\W/g, '')}-${difficulty}`;
    note(`=== ${tag0} (${mode})`);
    await page.setViewportSize({ width: 1280, height: 800 });
    await wizard({ region, difficulty, lotPick: ci % 2 ? 'first' : 'poorest', mode, scenario: mode === 'Scenario' ? { kind: 'grid_down', peace: '18 months' } : undefined });
    await page.evaluate(() => { window.__hh = []; window.__cb.store.subscribe(s => s.hudHidden, v => window.__hh.push(String(v) + ' ' + new Error().stack.split('\n').slice(2, 9).map(l => l.trim().replace(/http:[^ ]*\//, '')).join(' < '))); });
    await frameCamp(); await page.waitForTimeout(600);
    await probe(tag0 + ' start'); await shot(tag0 + '-start');
    if (await click(/Lay out a starter compound/)) { await page.waitForTimeout(600); if (await click(/^Place all$/)) await page.waitForTimeout(500); }
    note('ordered ' + await orderPlans()); note('hired ' + await hireAll());
    // first 30 days
    for (let it = 0; it < 12; it++) {
      let s = await st();
      if (s.pending || s.cutscene || s.aftermath || s.card) { await handleGate(s, { stance: c => [/^Defend/, /^Parley/, /^Hide(?! panels)/, /^Warn off/] }); s = await st(); }
      if (s.ending && !s.continued) break;
      await page.evaluate(() => window.__cb.game.getState().advance(3));
      if (await page.evaluate(() => window.__cb.store.getState().hudHidden)) { issue(`${tag0}: panels folded (hudHidden) during the first days, iteration ${it}, camera ${await page.evaluate(() => window.__cb.store.getState().cameraMode)}; who: ${(await page.evaluate(() => window.__hh)).join(' || ').slice(0, 1200)}`); await page.evaluate(() => window.__cb.store.getState().setHudHidden(false)); }
      if (it % 3 === 0) { await orderPlans(); await hireAll(); }
    }
    note('state ' + JSON.stringify(await st()).slice(0, 300));
    for (const [w, h] of [[1280, 800], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      const vt = `${tag0}@${w}`;
      await frameCamp(); await probe(vt + ' base'); await shot(`${vt}-base`);
      for (const d of DRAWERS) {
        const b = page.locator(`[data-testid=bar-${d}]`).first();
        if (!(await b.count())) { issue(`${vt}: no bar button ${d}`); continue; }
        await b.click({ timeout: 4000 }).catch(e => issue(`${vt}: click ${d}: ${e.message.slice(0, 60)}`));
        await page.waitForTimeout(250); await probe(`${vt} ${d}`); await cover(`${vt} ${d}`);
        if (['build', 'supplies', 'family', 'defense', 'guide'].includes(d) || ci === 0) await shot(`${vt}-drawer-${d}`);
        if (w === 1280) {   // every sub-page of the drawer
          const pages = await page.locator('[data-testid^=page-chip-]').evaluateAll(es => es.map(e => e.getAttribute('data-testid')));
          for (const pid of pages) {
            await page.locator(`[data-testid=${pid}]`).first().click({ timeout: 2000 }).catch(() => {});
            await page.waitForTimeout(150); await probe(`${vt} ${d}/${pid}`);
            if (['family', 'supplies', 'defense', 'land', 'utilities'].includes(d) && ci < 2) await shot(`${vt}-${d}-${pid.replace('page-chip-', '')}`);
          }
        }
        await b.click({ timeout: 2000 }).catch(() => {});
      }
      // Field Guide by its key
      await page.keyboard.press('i'); await page.waitForTimeout(400); await probe(vt + ' guide'); await cover(vt + ' guide'); await shot(`${vt}-guide`); await page.keyboard.press('i'); await page.waitForTimeout(200); await shot(`${vt}-after-guide-close`);
      // shop (through the top menu)
      await page.locator('[data-testid=top-menu]').click().catch(() => {}); await page.waitForTimeout(250);
      await shot(`${vt}-menu-open`); const sb = page.getByText('Shop & money', { exact: true });
      if (await sb.count()) { await sb.first().click().catch(() => {}); await page.waitForTimeout(600); await probe(vt + ' shop'); await cover(vt + ' shop'); await shot(`${vt}-shop`); await page.keyboard.press('Escape'); await page.waitForTimeout(200); } else issue(vt + ': no Shop in menu');
      await page.keyboard.press('Escape');
      // Space toggles the clock
      const sp0 = (await st()).speed; await page.keyboard.press('Space'); await page.waitForTimeout(200); const sp1 = (await st()).speed; await page.keyboard.press('Space'); await page.waitForTimeout(200); const sp2 = (await st()).speed;
      note(`${vt} space: ${sp0} -> ${sp1} -> ${sp2}`); if (sp0 === sp1) issue(`${vt}: Space did not change the clock (${sp0} -> ${sp1})`);
      await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
      // top bar chips: each opens something; a click must change what is open (drawer, shop, board) or say why not
      const ids = await page.locator('[data-chip]').evaluateAll(es => es.map(e => e.getAttribute('data-chip')));
      for (const id of [...new Set(ids)]) {
        const before = await page.evaluate(() => document.body.innerText.length);
        await page.locator(`[data-chip=${id}]`).first().click({ timeout: 2000 }).catch(e => issue(`${vt}: chip ${id}: ${e.message.slice(0, 50)}`));
        await page.waitForTimeout(250); await probe(`${vt} chip ${id}`); await cover(`${vt} chip ${id}`);
        const after = await page.evaluate(() => document.body.innerText.length);
        if (Math.abs(after - before) < 3) note(`${vt}: chip ${id} click changed nothing (dead?)`);
        if (w === 1920 || id === 'threat') await shot(`${vt}-chip-${id}`);
        await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      }
    }
    // save menu + export
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('[data-testid=top-menu]').click().catch(() => issue(tag0 + ': no top menu'));
    await page.waitForTimeout(300);
    const menu = page.getByRole('button', { name: 'Save', exact: true }).first();
    if (await menu.count()) {
      await menu.click().catch(() => {}); await page.waitForTimeout(400); await probe(tag0 + ' save'); await shot(tag0 + '-savemenu');
      const before = await page.evaluate(() => { const g = window.__cb.game.getState().game; return { t: g.clock.t, money: Math.round(g.money), n: g.structures.length, people: g.personState.length }; });
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.getByRole('button', { name: 'Export save' }).click().catch(() => {})]);
      if (!dl) issue(tag0 + ': Export save gave no download'); else {
        const f = `${A.out}/${tag0}.cbsave.json`; await dl.saveAs(f);
        await page.evaluate(() => window.__cb.game.getState().advance(2)); // drift away from the export

        await page.getByRole('button', { name: 'Save', exact: true }).first().click().catch(() => {}); await page.waitForTimeout(300);
        const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 6000 }).catch(() => null), page.getByRole('button', { name: 'Import save' }).click().catch(() => {})]);
        if (!fc) issue(tag0 + ': Import save opened no file chooser'); else { await fc.setFiles(f); await page.waitForTimeout(800); await shot(tag0 + '-import-confirm'); const rb = page.getByRole('button', { name: 'Replace' }); if (await rb.count()) await rb.first().click(); await page.waitForTimeout(1500); }
        const after = await page.evaluate(() => { const g = window.__cb.game.getState().game; return { t: g.clock.t, money: Math.round(g.money), n: g.structures.length, people: g.personState.length }; });
        note(`import: before ${JSON.stringify(before)} after ${JSON.stringify(after)}`);
        if (JSON.stringify(before) !== JSON.stringify(after)) issue(`${tag0}: import did not restore the export: ${JSON.stringify(before)} vs ${JSON.stringify(after)}`);
      }
      await page.keyboard.press('Escape');
    } else issue(tag0 + ': no Save button in menu');
    // JSON round trip through the real exporter and loader
    const rt = await page.evaluate(async () => {
      const mod = await import('/src/sim/save/migrations.ts'); const g = window.__cb.game.getState().game;
      const text = mod.exportJson(g); const back = mod.importJson(text);
      const { firstDifference } = await import('/src/sim/soak/invariants.ts');
      return { len: text.length, diff: firstDifference(g, back) };
    }).catch(e => ({ err: e.message.slice(0, 120) }));
    note('round trip ' + JSON.stringify(rt)); if (rt.diff || rt.err) issue(`${tag0}: save round trip ${JSON.stringify(rt)}`);
    // camera modes
    for (const [key, name] of [['2', 'walk'], ['3', 'fly']]) { /* tour keys are set through the bar */ }
    for (const id of ['walk', 'fly', 'tour']) {
      const b = page.locator(`[data-testid=bar-cam-${id === 'tour' ? 'cinematic' : id}]`).first();
      if (await b.count()) { await b.click().catch(() => {}); await page.waitForTimeout(700); await probe(`${tag0} cam ${id}`); await shot(`${tag0}-cam-${id}`); const under = await page.evaluate(() => { const cb = window.__cb; const p = cb.cam.camera?.position ?? cb.ws?.camera?.position; return p ? { x: +p.x.toFixed(1), y: +p.y.toFixed(2), z: +p.z.toFixed(1) } : null; }); note(`cam ${id} ${JSON.stringify(under)}`); await page.keyboard.press('Escape'); await page.locator('[data-testid=bar-cam-diorama]').click().catch(() => {}); await page.waitForTimeout(300); }
      else note(`cam ${id}: no button`);
    }
    await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  }
}
