/**
 * Regression 160: the merged game through the real HUD, a leg at a time (each stays under the 15 min browser lock).
 *   LEG=start  QA_SEED=5 REGION='Great Plains' LOT=4 DIFF=Standard  a new game: day-0 pages, food and lumber in one order, the starter, frame gaps, a month
 *   LEG=card   SAVE=a.json     press every row of What to do now and say what each did, over CARD_DAYS days
 *   LEG=raid   SAVE=a.json HOURS=0.25,0.7 (a day starts at 6 AM: 0.25 is noon)   a gang by day and one at night, watched to the end in real time
 *   LEG=fire   SAVE=a.json     a wildfire: warning, the front, the hit, after
 *   LEG=pages  SAVE=a.json     load (any version), read every page and sub page at both window sizes, a season on
 *   LEG=drive  SAVE=a.json     (ring166) a wall across the drive: the card's row and its button, then Defense, Walls & towers from the same save, then a guard from the card to his shift, day and night
 *   LEG=ember  SAVE=a.json     (ring166) a wildfire from the red flag to the last ember, staying with a pump on the pond, a look every quarter day
 *   LEG=whole  SAVE=a.json     (ring166) one raid watched to its last second and through the aftermath cards, nothing skipped
 *   flock /tmp/cb.lock timeout 900 node scripts/playQa.mjs regress160 <outDir> [port]     (EXPORT=<file> keeps the last save)
 */
import { copyFileSync } from 'node:fs';
import { makeLint } from './qaLint.mjs';
export async function play(A) {
  const { page, st, note, issue, wizard, stake, click, scanText, run, out } = A, E = process.env, LEG = E.LEG ?? 'start';
  const FULL = !!E.FULL, shot = (n, full) => A.shot(n, FULL && !!full);   // (a full-quality frame takes half a minute on software GL: FULL=1 for those)
  page.setDefaultTimeout(90000);
  const lint = makeLint(page, note), wait = ms => page.waitForTimeout(ms), T0 = Date.now(), left = () => Number(E.BUDGET ?? 820) - (Date.now() - T0) / 1000;
  const policy = { stance: c => c.pendKind === 'trader' ? [/^Trade/] : c.pendKind === 'gang' ? [/^Defend/, /^Hold on/] : [/^Take them in/, /^Hold on/, /^Let them stay/, /^Open the house/, /^Parley/, /^Warn off/, /^Defend/], shotGate: n => n <= 2 };
  const esc = async () => { for (let i = 0; i < 4; i++) { if (!(await page.locator('[data-drawer]:visible').count())) break; await page.keyboard.press('Escape'); await wait(150); } };
  const text = sel => page.evaluate(s => [...document.querySelectorAll(s)].map(e => e.innerText).join('\n'), sel);
  const dtext = async () => { const d = page.locator('[data-drawer]:visible'); return await d.count() ? d.first().innerText() : ''; };
  const look = (kind, r = 26, p = 0.8, y = 0.3) => page.evaluate(([kind, r, p, y]) => { const { world, cam } = window.__cb, c = world.camp, g = world.access.gate, pd = world.parcel?.pond; const at = Array.isArray(kind) ? kind : kind === 'gate' ? [g.x ?? g[0], g.z ?? g[1]] : kind === 'pond' && pd ? [pd.x, pd.z] : [c.x, c.z]; cam.target.set(at[0], world.groundAt(at[0], at[1]), at[1]); cam.radius = r; cam.pitch = p; cam.yaw = y; }, [kind, r, p, y]).catch(e => note('look failed ' + String(e).slice(0, 100)));
  const eye = () => page.evaluate(() => { const { world, cam } = window.__cb, c = world.camp, p = world.family.positions()[0] ?? { x: c.x, z: c.z }; const [ex, ez] = world.openSpotNear(p.x - 3, p.z + 2, 0.8); cam.placeEye(ex, ez, p.x + 3, p.z - 2, 0.45); }).catch(e => note('eye failed ' + String(e).slice(0, 100)));
  const hour = h => page.evaluate(h => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.clock.t = Math.floor(g.clock.t) + h; return { game: g }; }), h);
  const speed = n => page.evaluate(n => window.__cb.game.getState().setSpeed(n), n);
  const frames = async (n = 20) => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); };
  const logTail = n => page.evaluate(n => (window.__cb.game.getState().game.log ?? []).slice(-n).map(l => l.text).join(' // '), n);
  const snap = () => page.evaluate(() => { const s = window.__cb.game.getState(), g = s.game; return { t: g.clock.t, money: Math.round(g.money), tool: s.tool ?? null, sel: s.selected ?? s.selectedId ?? null, orders: g.orders.filter(o => o.status === 'ordered').length, crews: g.crews.length, structs: g.structures.length, perim: g.perimeter.length, shop: !!s.shopOpen, drawer: [...document.querySelectorAll("[data-drawer]")].filter(e => e.getClientRects().length).map(e => e.getAttribute('data-drawer') + ': ' + e.innerText.slice(0, 160).replace(/\n+/g, ' | ')).join(' ## '), log: g.log.length }; });
  const importFrom = async file => {
    if (!(await page.locator('input[type=file]').count())) { await page.locator('[data-testid=top-menu]').click().catch(() => {}); await wait(300); await click(/^Save( game)?$/); await wait(300); }
    await page.locator('input[type=file]').first().setInputFiles(file); await wait(1500); await shot('import-ask');
    await click(/^Replace$/); await wait(6000); await page.waitForFunction(() => window.__cb?.world?.camp, null, { timeout: 240000 }); await wait(3000); await page.keyboard.press('Escape'); await speed(0);
  };
  const exportTo = async file => {
    await esc(); if (!(await page.getByRole('button', { name: 'Export', exact: true }).count())) { await page.locator('[data-testid=top-menu]').click().catch(() => {}); await wait(300); await click(/^Save( game)?$/); await wait(300); }
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.getByRole('button', { name: 'Export', exact: true }).click()]).catch(e => { issue('export failed ' + e.message.slice(0, 100)); return [null]; });
    if (dl) { await dl.saveAs(`${out}/end.json`); copyFileSync(`${out}/end.json`, file); note('exported ' + file); } await page.keyboard.press('Escape');
  };
  const PAGES = [['b', 'build'], ['p', 'projects'], ['s', 'supplies'], ['t', 'utilities'], ['l', 'land'], ['f', 'family'], ['o', 'outside'], ['d', 'defense'], ['y', 'years'], ['n', 'board'], ['g', 'log'], ['i', 'guide']];
  /** Every page and its sub pages: read, linted; `shots` names the ones to photograph. Text goes to pages-<tag>.txt. */
  const { appendFileSync } = await import('node:fs');
  const sweep = async (tag, shots = [], sizes = [[1280, 800], [1512, 860]]) => {
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h }); await wait(500); await esc(); await page.mouse.move(w / 2, 300); await lint(`${tag} hud ${w}`); await shot(`${tag}-hud-${w}`);
      for (const [k, name] of PAGES) {
        await page.keyboard.press(k); await wait(400); const d = page.locator('[data-drawer]:visible');
        if (!(await d.count())) { note(`${tag}: key ${k} opened no drawer (${name})`); continue; }
        const tabs = d.first().locator('[data-testid^=page-chip-]'), nt = Math.max(1, w === sizes[0][0] ? await tabs.count() : 1);
        for (let i = 0; i < nt; i++) {
          let sub = ''; if (nt > 1) { sub = (await tabs.nth(i).innerText().catch(() => '')).replace(/\s+/g, ' '); await tabs.nth(i).click({ timeout: 2000 }).catch(() => {}); await wait(250); }
          const t = await d.first().innerText().catch(() => ''); appendFileSync(`${out}/pages-${tag}.txt`, `\n===== ${name} / ${sub} (${w})\n${t}\n`);
          if (t.trim().length < 40) issue(`${tag} ${name}/${sub} looks blank: "${t.slice(0, 60)}"`);
          await scanText(`${tag} ${name} ${sub}`); await lint(`${tag} ${name}/${sub} ${w}`);
          if (shots === 'all' || shots.includes(name)) await shot(`${tag}-${name}${nt > 1 ? '-' + sub.replace(/\W+/g, '').slice(0, 12) : ''}-${w}`);
        }
        await esc();
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
  };
  const calm = async () => { const s = await st(); if (s.pending || s.card || s.cutscene || s.aftermath) await run({ until: () => true, policy, step: 0.02, maxIter: 1 }); };

  // ── a place ──
  await wizard({ region: E.REGION ?? 'Great Plains', difficulty: E.DIFF ?? 'Standard', lotPick: E.SAVE ? 'first' : Number(E.LOT ?? 0), mode: 'Scenario', scenario: { kind: E.KIND ?? 'grid_down', peace: '18 months' }, extra: {} });
  await page.waitForFunction(() => window.__cb?.world?.camp); page.setDefaultTimeout(8000);
  if (!E.SAVE && LEG !== 'start') throw new Error('this leg wants SAVE');
  if (E.SAVE) { await importFrom(E.SAVE); note('LOADED ' + JSON.stringify(await page.evaluate(() => { const g = window.__cb.game.getState().game; return { v: g.version, day: g.clock.t, layout: g.site.layout, region: g.site.region, lot: g.site.lot?.kind, people: g.people.length, kind: g.disaster.kind, phase: g.disaster.phase, diff: g.disaster.difficulty ?? g.difficulty, money: g.money }; }))); await calm(); await look('camp', 34, 0.9); await frames(20); await shot('loaded', true); }

  if (LEG === 'start') {
    note('PLACE ' + JSON.stringify(await page.evaluate(() => { const g = window.__cb.game.getState().game, w = window.__cb.world; return { name: g.site.name, layout: g.site.layout, acres: g.site.acres, lot: g.site.lot?.kind, camp: w.camp, gate: w.access.gate, pond: w.parcel?.pond, startDoy: g.clock.startDoy }; })));
    note('SEASON at the start ' + await page.evaluate(() => JSON.stringify(window.__cb.qa.season?.() ?? null).slice(0, 500)));
    await shot('welcome'); for (let i = 0; i < 5; i++) { const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]'); if (!(await nx.count())) break; note('WELCOME ' + (await text('[role=dialog]')).slice(0, 400).replace(/\n+/g, ' | ')); await nx.first().click().catch(() => {}); await wait(300); }
    await click(/^Start( the clock)?$/); await speed(0);
    await look('camp', 70, 1.0); await frames(20); await shot('place-aerial', true); await look('gate', 22, 0.6, 1.2); await shot('gate', true); if (await page.evaluate(() => !!window.__cb.world.parcel?.pond)) { await look('pond', 20, 0.5); await shot('pond', true); }
    if (E.PLACE_ONLY) { await hour(0.25); await look('camp', 60, 0.9); await frames(10); await shot('noon', true); await look('gate', 14, 0.5, 1.2); await shot('gate-noon', true); await eye(); await shot('eye-noon', true); const sea = () => page.evaluate(() => JSON.stringify(window.__cb.qa.season?.() ?? null).slice(0, 500)); note('SEASON ' + await sea()); await page.evaluate(() => window.__cb.game.getState().advance(5)); await hour(0.25); await look('camp', 60, 0.9); await frames(30); note('SEASON +5 days ' + await sea()); await shot('noon-5-days-on', true); return; }
    if (!E.NOSWEEP) await sweep('d0', 'all');
    // food and lumber in one basket, by the shop's own cards
    await page.keyboard.press('s'); await wait(400); note('SUPPLIES ' + (await dtext()).slice(0, 700).replace(/\n+/g, ' | '));
    const before = await snap();
    await page.evaluate(() => window.__cb.game.getState().order([{ material: 'staples', qty: 4 }, { material: 'lumber', qty: 200 }, { material: 'concrete', qty: 20 }])); await wait(400);
    note('MIXED ORDER toast: ' + (await text('[data-testid*=toast], [role=status]')).replace(/\n+/g, ' | ').slice(0, 500) + ' LOG: ' + await logTail(2)); await shot('order-mixed');
    note('ORDERS ' + JSON.stringify(await page.evaluate(() => { const g = window.__cb.game.getState().game; return g.orders.map(o => ({ l: o.lines.map(x => x.material + ' ' + x.qty).join(','), due: o.dueAt, on: new Date(Date.UTC(g.clock.startYear, 0, g.clock.startDoy + Math.floor(o.dueAt))).toDateString() })); })) + ` paid ${before.money - (await snap()).money}`); await esc();
    const prim = page.locator('[data-testid=todo-primary]'); note('CARD ' + (await text('[data-testid=todo-card]')).replace(/\n+/g, ' | '));
    let t = Date.now(); await prim.first().click().catch(() => {}); await page.getByRole('button', { name: /^Place all$/ }).waitFor({ timeout: 20000 }).catch(() => note('no proposal')); note(`proposal in ${Date.now() - t} ms`); await lint('proposal'); await frames(4); await shot('proposal', true);
    t = Date.now(); await click(/^Place all$/); await wait(200); note(`Place all in ${Date.now() - t} ms`); await click(/Do it anyway/); await page.keyboard.press('Escape'); await esc();
    // one at a time, timed: the click, then the next six frames
    for (const [k, dx, dz] of [['garden', -6, 7], ['chicken_coop', 8, -4], ['solar_array', -9, -5], ['greenhouse', 10, 8], ['barn', -14, 4], ['rise_lookout', 4, 14]]) {
      const r = await page.evaluate(([k, dx, dz]) => { const cb = window.__cb, c = cb.world.camp; const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0) ?? cb.tool.findSpot(k, c.x - dx - 6, c.z + dz + 5, 0); if (!sp) return null; cb.tool.setKind(k); cb.tool.hoverAt(sp[0], sp[1], 0); const t = performance.now(); cb.tool.placeHere(); cb.tool.setKind(null); return { ms: performance.now() - t, at: sp }; }, [k, dx, dz]);
      const fr = await page.evaluate(async () => { const a = []; for (let i = 0; i < 6; i++) { const t = performance.now(); await window.__cb.qa.renderNow(); a.push(Math.round(performance.now() - t)); } return a; }); note(`place ${k}: ${JSON.stringify(r)} frames ${fr}`);
    }
    await look('camp', 40, 0.9); await shot('placed', true); await page.keyboard.press('p'); await wait(400); await click(/Order what the plans need/); await click(/Do it anyway/); note('PROJECTS ' + (await dtext()).slice(0, 1200).replace(/\n+/g, ' | ')); await shot('projects'); await esc(); note('LOG ' + await logTail(6)); note('ORDERS ' + JSON.stringify(await page.evaluate(() => window.__cb.game.getState().game.orders.map(o => ({ l: o.lines.map(x => x.material + ' ' + Math.round(x.qty)).join(','), due: Math.round(o.dueAt * 10) / 10 })))));
    // the days, in real ticks with frames
    let trucks = 0; const days = Number(E.DAYS ?? 40);
    for (let i = 0; i < 400 && left() > 150; i++) {
      const s = await st(); if (s.day >= days || s.ending) break; if (s.pending || s.card || s.cutscene || s.aftermath) { await calm(); continue; }
      if (s.day < 6) { await A.realTime(1.5, 2); await frames(3); } else { await page.evaluate(() => window.__cb.game.getState().advance(0.5)); await frames(2); }
      const tr = await page.evaluate(() => window.__cb.world.truck?.at ?? null); if (tr && trucks++ < 3) { await look([tr[0], tr[1]], 10, 0.5); await shot('truck', true); note(`truck day ${s.day}`); await look('camp', 34, 0.8); }
      if (i % 20 === 5) { note(`d${s.day} CARD ` + (await text('[data-testid=todo-card]')).replace(/\n+/g, ' | ').slice(0, 600)); await press1(); }
    }
    await hour(0.25); await look('camp', 40, 0.9); await frames(10); await shot('month-aerial', true); await eye(); await shot('month-eye', true); await hour(0.7); await frames(8); await shot('month-eye-night', true); await look('camp', 34, 0.7); await shot('month-night', true); await hour(0.25);
    await sweep('month', ['projects', 'supplies', 'outside'], [[1280, 800]]);
  }
  /** Press the card's lead button; say what changed. */
  async function press1(sel = '[data-testid=todo-primary], [data-testid=todo-act]', i = 0) {
    const b = page.locator(sel); if (await b.count() <= i) return null;
    if (!(await b.nth(i).isEnabled())) { note(`  [off] ${await b.nth(i).innerText()}: ${await b.nth(i).getAttribute('title')}`); return 'off'; }
    const label = (await b.nth(i).innerText()).replace(/\n/g, ' '), a = await snap(); await b.nth(i).click({ timeout: 3000 }).catch(e => issue(`card button "${label}" not clickable: ${e.message.slice(0, 160).replace(/\n/g, ' ')}`)); await wait(700);
    const conf = page.getByRole('button', { name: /Do it anyway/ }), guard = await conf.count(); if (guard) { note('  GUARD ' + (await text('[data-testid=todo-card]')).split('\n').slice(-6).join(' | ').slice(0, 300)); await conf.first().click().catch(() => {}); await wait(400); }
    const z = await snap(), ch = Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(z[k])).map(k => `${k}: ${JSON.stringify(a[k])?.slice(0, 50)} -> ${JSON.stringify(z[k])?.slice(0, 230)}`), n = (await text('[data-testid=todo-note], [data-testid=todo-calm-note]')).slice(0, 200), shop = await page.locator('[data-testid=shop-close]').count(), view = await page.evaluate(() => { const w = window.__cb.view?.getState?.(); return w ? w.terrainMode ?? null : null; });
    note(`  PRESS "${label}" => ${ch.join('; ') || 'NOTHING in state'}${n ? ` NOTE ${n}` : ''}${shop ? ' SHOP open' : ''}${z.log > a.log ? ' LOG ' + (await logTail(z.log - a.log)).slice(0, 300) : ''}`);
    if (!ch.length && !n && !shop && !view) { issue(`card button "${label}" changed nothing visible`); await shot('dead-button'); }
    return label;
  }
  if (LEG === 'card') {
    const N = Number(E.CARD_DAYS ?? 200), t0 = (await st()).day, seen = new Set(); await sweep('y', ['board', 'years', 'family'], [[1280, 800]]);
    for (let k = 0; k < 200 && left() > 60; k++) {
      await calm(); const s = await st(); if (s.day >= t0 + N || (s.ending && !s.continued)) break;
      const c = (await text('[data-testid=todo-card]')).replace(/\n+/g, ' | '), labels = await page.locator('[data-testid=todo-primary], [data-testid=todo-act]').allInnerTexts();
      note(`d${s.day} $${s.money} CARD ${c.slice(0, 900)}`); await scanText('card'); 
      for (const l of labels) { const key = l.replace(/[\d.,]+/g, '#'); if (seen.has(key)) continue; seen.add(key); if (seen.size <= 14) { await lint('card'); await shot('card-' + seen.size); } const all = await page.locator('[data-testid=todo-primary], [data-testid=todo-act]').allInnerTexts(), i = all.indexOf(l); if (i < 0) continue; await press1(undefined, i); if (seen.size <= 14) await shot('card-' + seen.size + '-after');
        const tool = await page.evaluate(() => window.__cb.game.getState().tool ?? null); if (tool && !/^(road|path)/.test(tool)) { const r = await stake([[tool, 8, 8]]); note('  staked ' + r); }
        await page.evaluate(() => window.__cb.tool.setKind(null)); await page.locator('[data-testid=shop-close]').click({ timeout: 800 }).catch(() => {}); await page.keyboard.press('Escape'); await wait(150); await esc(); await page.evaluate(() => window.__cb.game.getState().setTool?.(null)); }
      await page.evaluate(() => window.__cb.game.getState().advance(6));
    }
    note('LOG ' + await logTail(25));
  }
  if (LEG === 'raid') {
    for (const [n, h] of (E.HOURS ?? '0.25,0.7').split(',').map(Number).entries()) {
      await page.evaluate(([n, h, size]) => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.clock.speed = 0; g.clock.t = Math.floor(g.clock.t) + 1 + h; g.gate.card = null; g.gate.aftermath = null; g.gate.pending = { id: 'qaR' + n, kind: 'gang', day: Math.floor(g.clock.t), title: 'QA armed gang', dossier: ['Armed men at the gate.'], size, armed: true, strength: size * 2.3, wants: { canned: 2 }, stances: ['hide', 'parley', 'warn', 'defend', 'pay'] }; return { game: g, cutscene: null }; }), [n, h, Number(E.SIZE ?? 6)]);
      await page.evaluate(() => window.__cb.game.getState().advance(0.001)); await wait(1500); await lint('raid prompt'); await shot(`raid${n}-prompt`); note('PROMPT ' + (await text('[role=dialog], [data-testid*=gate]')).slice(0, 900).replace(/\n+/g, ' | '));
      await click(/^Defend/); await wait(400); await click(/^Watch$/); let k = 0, last = '', t = Date.now(), lastShot = 0; const cap = Date.now() + (left() - 60) * 1000 * (n || !(E.HOURS ?? ',').includes(',') ? 1 : 0.5);
      while (Date.now() < cap) {
        const c = await st(); if (c.cutscene !== 'playing') { if (c.pending && !c.cutscene) { await click(/^Defend/); await click(/^Watch$/); await wait(500); if (Date.now() - t < 15000) continue; } if (c.cutscene === 'prompt') { await click(/^Watch$/); await wait(500); continue; } break; }
        const words = await page.evaluate(() => { const v = document.body.innerText; return v.replace(/\n+/g, ' | ').slice(0, 420); }); if (words !== last) { last = words; note(`  ${Math.round((Date.now() - t) / 1000)}s ${words}`); await scanText('raid'); }
        if (Date.now() - lastShot > 7000 && k < 45) { lastShot = Date.now(); k++; await shot(`raid${n}-${String(k).padStart(2, '0')}`); if (k % 5 === 1) await lint('raid playing'); } else { await frames(2); await wait(200); }
      }
      const c = await st(); note(`raid ${n} watched ${Math.round((Date.now() - t) / 1000)} s, phase ${c.cutscene}`); if (c.cutscene === 'playing') { note('ran out of leg time: skipped the rest'); await click(/^Skip all$/) || await click(/^Skip/); await wait(1500); }
      await lint('raid report'); await shot(`raid${n}-report`); note('REPORT ' + (await text('body')).slice(0, 2500).replace(/\n+/g, ' | ')); await click(/Pick up the pieces|See to the drive|Check the drive/); await wait(700); await shot(`raid${n}-after`); await calm(); await look('camp', 34, 0.8); await frames(8); await shot(`raid${n}-place`, true); await eye(); await shot(`raid${n}-eye`, true); note('LOG ' + await logTail(8)); if ((await st()).ending) break;
    }
    await sweep('after', ['family', 'defense', 'board'], [[1280, 800]]);
  }
  if (LEG === 'gate') {   // does the drive go through a gate in the ring, and has a hired guard a gate to stand at
    const at = (E.AT ?? '41.3,30.9').split(',').map(Number);
    await hour(0.25); await look(at, 7, 0.45, 1.2); await frames(12); await shot('ring-crossing', true); await look(at, 5, 1.2, 0); await shot('ring-crossing-top', true); await look('gate', 9, 0.4, 1.0); await frames(8); await shot('site-gate', true);
    await press1(); await shot('guard-page'); const t = await dtext(); note('DEFENSE ' + t.replace(/\n+/g, ' | ').slice(0, 1500));
    const dr = page.locator('[data-drawer]:visible'); await dr.getByRole('button', { name: /^Hire a guard/ }).first().click().catch(e => issue('no hire button on the page the card opened: ' + e.message.slice(0, 80))); await wait(700); await click(/Do it anyway/); await wait(500);
    note('GUARDS ' + JSON.stringify(await page.evaluate(() => window.__cb.game.getState().game.guards ?? null)).slice(0, 400)); await shot('guard-hired');
    await page.locator('[data-testid=page-chip-walls]').click().catch(() => {}); await wait(400); await shot('missing-gate-note'); note('CUT ' + (await click(/^Add a gate where the road comes in/))); await wait(600); note('LOG ' + await logTail(3)); await esc();
    await look(at, 7, 0.45, 1.2); await frames(12); await shot('ring-crossing-after', true); await page.evaluate(() => window.__cb.game.getState().advance(0.6)); await hour(0.25); await look('gate', 9, 0.4, 1.0); await frames(12); await shot('site-gate-guard', true); await hour(0.7); await frames(8); await shot('site-gate-guard-night', true);
  }
  /** The answers on every open card, pressed by their words; what was read and pressed goes to the notes. */
  const cards = async res => { for (let i = 0; i < 6; i++) { const box = page.locator('[role=dialog]:visible, [data-testid=dilemma-card], [data-testid=survival-card], [data-testid=neighbor-sale-card]').filter({ has: page.getByRole('button') }); if (!(await box.count())) return i; const t = await box.first().innerText(); note('CARD ' + t.replace(/\n+/g, ' | ').slice(0, 900)); await lint('card'); await shot('decision');
    const bs = box.first().getByRole('button'); let hit = null; const labels = await bs.allInnerTexts(); for (const re of [...res, /./]) { const k = labels.findIndex(l => re.test(l)); if (k >= 0 && await bs.nth(k).isEnabled()) { hit = labels[k]; await bs.nth(k).click().catch(() => {}); break; } } note(`  ANSWER "${(hit ?? 'none').replace(/\n/g, ' ')}"`); await wait(500); if (!hit) return i; } return 6; };
  if (LEG === 'drive') {
    const at = (E.AT ?? '41.3,30.9').split(',').map(Number), page2 = async id => { await page.keyboard.press('d'); await wait(500); await page.locator(`[data-testid=page-chip-${id}]`).click(); await wait(600); };
    const gates = () => page.evaluate(() => JSON.stringify(window.__cb.game.getState().game.perimeter.map(r => [r.id, r.kind, r.gates])));
    await hour(0.25); await look(at, 7, 0.45, 1.2); await frames(12); note('GATES ' + await gates()); note('CARD ' + (await text('[data-testid=todo-card]')).replace(/\n+/g, ' | ')); await lint('drive card'); await shot('drive-before', true);
    const i = (await page.locator('[data-testid=todo-primary], [data-testid=todo-act]').allInnerTexts()).findIndex(l => /gates? on the drive/.test(l)); if (i < 0) issue('no gate row on the card'); else await press1(undefined, i);
    note('GATES ' + await gates()); await shot('drive-pressed'); await frames(12); note('CARD after ' + (await text('[data-testid=todo-card]')).replace(/\n+/g, ' | ').slice(0, 500)); await shot('drive-after', true); await look(at, 4, 0.12, 1.2); await frames(6); await shot('drive-after-low', true); await look(at, 6, 1.35, 0); await shot('drive-after-top', true);
    // the same save again, by the Defense page's own button
    await importFrom(E.SAVE); await calm(); await hour(0.25); await look(at, 7, 0.45, 1.2); await frames(12); await page2('walls'); note('WALLS ' + (await dtext()).slice(0, 700).replace(/\n+/g, ' | ')); await lint('walls page'); await shot('walls-page'); const b = page.locator('[data-drawer]:visible').getByRole('button', { name: /^Add a gate where the road comes in/ }); if (!(await b.count())) issue('no gate button on Walls & towers'); else await b.first().click(); await wait(500); await frames(12); note('GATES by Defense ' + await gates()); note('LOG ' + await logTail(2)); await shot('walls-page-after', true); await esc();
    // a guard: the card's row, the page it opens, the hire, then a look at the gate through his shift and out of it
    const j = (await page.locator('[data-testid=todo-primary], [data-testid=todo-act]').allInnerTexts()).findIndex(l => /^Hire a guard/.test(l)); note('guard row at ' + j); if (j >= 0) await press1(undefined, j); else await page2('staff'); await shot('staff-page'); await lint('staff page'); note('STAFF ' + (await dtext()).slice(0, 900).replace(/\n+/g, ' | '));
    const h = page.locator('[data-drawer]:visible').getByRole('button', { name: /^Hire/ }); note('HIRE BUTTONS ' + (await h.allInnerTexts()).join(' / ')); if (await h.count()) await h.first().click(); await wait(600); if (await page.getByRole('button', { name: /Do it anyway/ }).count()) { note('GUARD ASK'); await click(/Do it anyway/); await wait(500); }
    note('GUARDS ' + (await page.evaluate(() => JSON.stringify(window.__cb.game.getState().game.guards ?? null))).slice(0, 500)); await shot('staff-hired'); note('STAFF after ' + (await dtext()).slice(0, 900).replace(/\n+/g, ' | ')); await esc(); await page.evaluate(() => window.__cb.game.getState().advance(1)); await calm();
    for (const [n, hr] of [['noon', 0.25], ['evening', 0.55], ['night', 0.8]]) { await hour(hr); for (const [v, r, p, y] of [['gate', 9, 0.4, 1.0], ['close', 4.5, 0.2, 2.2]]) { await look('gate', r, p, y); await frames(10); await shot(`guard-${n}-${v}`, true); } await look(at, 7, 0.4, 1.2); await frames(8); await shot(`guard-${n}-wallgate`, true); }
    await page2('staff'); await shot('staff-night'); note('STAFF night ' + (await dtext()).slice(0, 600).replace(/\n+/g, ' | '));
  }
  if (LEG === 'ember') {
    await page.evaluate(d0 => window.__cb.game.setState(s => { const g = structuredClone(s.game), d = Math.floor(g.clock.t) + (d0 ?? 0); g.clock.t = d + 0.4; g.gate.pending = null; g.gate.card = null; g.disaster.kind = 'wildfire'; g.disaster.warnAt = d + 1; g.disaster.hitAt = d + 4; g.disaster.phase = 'peace'; return { game: g }; }), Number(E.SKIP ?? 0));
    const fire = () => page.evaluate(async () => { const g = window.__cb.game.getState().game, P = await import('/src/sim/farmPond.ts'), F = await import('/src/sim/physicalFelt.ts'), h = g.structures.find(s => /cabin|house|trailer|home/.test(s.kind) && !/out/.test(s.kind) && s.finishedAt !== null); return JSON.stringify({ t: +g.clock.t.toFixed(2), home: h?.kind, water: h ? P.fireWaterAt(g, [h.x, h.z]) : null, odds: F.fireOdds(g).byStance, done: g.disaster.done, left: g.structures.filter(s => s.finishedAt !== null).length, burning: g.structures.filter(s => s.burning || s.fire || s.burnt).map(s => s.kind), damage: (g.raidDamage ?? []).length }); }).catch(e => 'probe failed ' + String(e).slice(0, 200));
    let last = '', k = 0; const res = [/^Stay/i, /^Rent a trailer pump/i, /^Hire a dozer/i, /^Get to work|^Carry on|^Continue|^Close/i];
    for (let i = 0; i < 90 && left() > 110; i++) {
      const s = await st(); if (s.ending && !s.continued) { await shot('ember-ending'); break; } if (s.pending || s.cutscene || s.aftermath || s.card) await calm(); if (await cards(res)) { await esc(); note('  ODDS ' + await fire()); }
      const row = await page.locator('[data-testid=todo-primary], [data-testid=todo-act]').allInnerTexts(), wi = row.findIndex(l => /pump|dozer|Cut the line|wet it down|stay/i.test(l)); if (wi >= 0 && !(await page.locator('[data-testid=dilemma-card]').count())) { await press1(undefined, wi); await wait(400); note('PLACE ' + (await dtext()).slice(0, 1400).replace(/\n+/g, ' | ')); await shot('ember-place'); for (const re of [/^Rent a trailer pump/, /^Hire a dozer/]) if (await click(re)) { note(`  PICKED ${re}`); await wait(400); } await shot('ember-place-after'); note('PLACE after ' + (await dtext()).slice(0, 500).replace(/\n+/g, ' | ')); await esc(); }
      const ph = `${s.dphase}|${JSON.parse((await fire().catch(() => '{}')).startsWith('{') ? await fire() : '{}').done ?? ''}`; if (ph !== last || i % 6 === 0) { last = ph; k++; note(`EMBER d${s.day} hit ${s.hit} ${s.dphase} ${await fire()} CARD ` + (await text('[data-testid=todo-card]')).replace(/\n+/g, ' | ').slice(0, 420)); await scanText('ember'); await lint('ember'); if (await page.locator('[data-testid=hit-moment]').count()) await shot('ember-hit'); await look('camp', 30, 0.7); await frames(10); await shot(`ember-${k}`); if (k % 2) { await look('pond', 16, 0.4, 0.9); await frames(6); await shot(`ember-${k}-pond`); } else { await eye(); await shot(`ember-${k}-eye`); } }
      if (s.hit && s.day >= s.hit + Number(E.AFTER ?? 14)) break; await page.evaluate(() => window.__cb.game.getState().advance(0.25)); await frames(2); await wait(150);
    }
    await hour(0.7); await look('camp', 34, 0.7); await frames(8); await shot('ember-night'); await hour(0.25); await look('camp', 46, 1.0); await frames(8); await shot('ember-last', true); await eye(); await shot('ember-last-eye', true); note('LOG ' + await logTail(45)); await page.keyboard.press('n'); await wait(500); await shot('ember-board');
  }
  if (LEG === 'whole') {
    await page.evaluate(([h, size]) => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.clock.speed = 0; g.clock.t = Math.floor(g.clock.t) + 1 + h; g.gate.card = null; g.gate.aftermath = null; g.gate.pending = { id: 'qaW', kind: 'gang', day: Math.floor(g.clock.t), title: 'QA armed gang', dossier: ['Armed men at the gate.'], size, armed: true, strength: size * 2.3, wants: { canned: 2 }, stances: ['hide', 'parley', 'warn', 'defend', 'pay'] }; return { game: g, cutscene: null }; }), [Number(E.HOURS ?? 0.25), Number(E.SIZE ?? 6)]);
    await page.evaluate(() => window.__cb.game.getState().advance(0.001)); await wait(1200); await shot('whole-prompt'); await click(/^Defend/); await wait(400); await click(/^Watch$/);
    const T = Date.now(), every = Number(E.EVERY ?? 15) * 1000; let last = '', shotAt = 0, k = 0, done = false;
    while (left() > 70) {
      const c = await st(); if (c.cutscene === 'prompt') { await click(/^Watch$/); await wait(500); continue; } if (c.pending && !c.cutscene) { await click(/^Defend/); await wait(400); await click(/^Watch$/); await wait(400); if (Date.now() - T < 15000) continue; } if (c.cutscene !== 'playing') { done = true; break; }
      const w = (await page.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, 420); if (w !== last) { last = w; note(`  ${Math.round((Date.now() - T) / 1000)}s ${w}`); await scanText('raid'); }
      if (Date.now() - shotAt > every) { shotAt = Date.now(); await shot(`whole-${String(++k).padStart(2, '0')}`); } else await wait(400);
    }
    note(`WHOLE ${done ? 'played out' : 'RAN OUT OF TIME'} after ${Math.round((Date.now() - T) / 1000)} s`); await lint('whole report'); await shot('whole-report'); note('REPORT ' + (await text('body')).slice(0, 2600).replace(/\n+/g, ' | '));
    for (let i = 0; i < 12 && left() > 30; i++) { const c = await st(); if (!c.cutscene && !c.aftermath && !c.card && !c.pending) break; const bs = (await page.getByRole('button').allInnerTexts()).filter(l => /Pick up|See to|Check the drive|Treat|Bury|Leave|Question|Carry on|Continue|Release|Watch/i.test(l)); note(`AFTER ${c.cutscene} aft=${c.aftermath} card=${c.card}: ${bs.join(' / ').slice(0, 300)}`); if (c.cutscene === 'playing') { await wait(4000); await shot(`after-scene-${i}`); continue; } await shot(`after-${i}`); if (!(await click(/Pick up the pieces|See to the drive|Check the drive/)) && !(await click(/^(Watch)$/)) && !(await click(/Treat/)) && !(await click(/Bury/)) && !(await click(/Leave|Carry on|^Continue$/))) break; await wait(900); }
    await look('camp', 34, 0.8); await frames(8); await shot('whole-place'); await look('gate', 12, 0.5, 1.2); await frames(6); await shot('whole-gate'); note('LOG ' + await logTail(12));
  }
  if (LEG === 'fire') {
    await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game), d = Math.floor(g.clock.t); g.clock.t = d + 0.4; g.gate.pending = null; g.gate.card = null; g.disaster.kind = 'wildfire'; g.disaster.warnAt = d + 1; g.disaster.hitAt = d + 5; g.disaster.phase = 'peace'; return { game: g }; }));
    let lastPh = ''; for (let i = 0; i < 60 && left() > 200; i++) {
      await calm(); const s = await st(), day = s.day; if (s.ending && !s.continued) { await shot('fire-ending'); break; }
      const ph = s.dphase + (s.day >= s.hit ? '+' : ''); if (ph !== lastPh || i % 6 === 0) { lastPh = ph; note(`FIRE d${day} hit ${s.hit} ${s.dphase} CARD ` + (await text('[data-testid=todo-card]')).replace(/\n+/g, ' | ').slice(0, 500)); await scanText('fire'); await lint('fire ' + ph); await look('camp', 34, 0.8); await frames(10); await shot(`fire-${i}-hud`); await shot(`fire-${i}-high`, true); await eye(); await shot(`fire-${i}-eye`, true); if (i % 12 === 0) { await press1(); await esc(); } }
      if (s.hit && day >= s.hit + 10) break; await page.evaluate(() => window.__cb.game.getState().advance(0.25)); await frames(2);
    }
    await hour(0.7); await look('camp', 40, 0.7); await frames(8); await shot('fire-night', true); note('LOG ' + await logTail(40)); await sweep('fire', ['land', 'board', 'utilities'], [[1280, 800]]);
  }
  if (LEG === 'pages') {
    await sweep('load', 'all'); await look('gate', 22, 0.6, 1.2); await shot('gate', true); await eye(); await shot('eye', true); await hour(0.7); await frames(6); await shot('eye-night', true); await look('camp', 40, 0.9); await shot('night', true); await hour(0.25);
    const d0 = (await st()).day; for (let i = 0; i < 40 && left() > 90; i++) { const s = await st(); if (s.day > d0 + Number(E.DAYS ?? 120) || (s.ending && !s.continued)) break; await calm(); await page.evaluate(() => window.__cb.game.getState().advance(4)); if (i % 8 === 0) { note(`d${s.day} CARD ` + (await text('[data-testid=todo-card]')).replace(/\n+/g, ' | ').slice(0, 500)); await look('camp', 40, 0.9); await frames(6); await shot('season', true); } }
    note('LOG ' + await logTail(25));
  }
  note('END ' + JSON.stringify(await st())); if (E.EXPORT) await exportTo(E.EXPORT);
}
