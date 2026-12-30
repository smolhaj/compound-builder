/**
 * Supply 179: goods ordered for a stuck project are its own, the 12-hour clock, the disaster cards without a barn, the food plan, and the hover card behind a dialog.
 *   flock /tmp/cb.lock timeout 900 node scripts/playQa.mjs supply179 <outDir> [port]
 */
export async function play(A) {
  const { page, note, shot, wizard, click } = A, wait = ms => page.waitForTimeout(ms);
  const text = sel => page.evaluate(s => [...document.querySelectorAll(s)].map(e => e.innerText).join(' | ').replace(/\n+/g, ' / '), sel);
  const edit = (f, arg) => page.evaluate(([src, a]) => { const G = window.__cb.game, g = structuredClone(G.getState().game); (0, eval)(`(${src})`)(g, a); G.setState({ game: g }); }, [f.toString(), arg]);
  await wizard({ region: 'Appalachia', difficulty: 'Standard', lotPick: 2, mode: 'Scenario', scenario: { kind: 'mass_exodus', peace: '18 months' }, extra: {} });
  await page.waitForFunction(() => window.__cb?.world?.camp); page.setDefaultTimeout(8000);
  for (let i = 0; i < 6; i++) { const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]'); if (!(await nx.count())) break; await nx.first().click().catch(() => {}); await wait(250); }
  await click(/^Start( the clock)?$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  // two projects that want the same cubic yard of concrete; the cistern has waited 70 days
  const h = await page.evaluate(() => { const g = window.__cb.game.getState().game; return { hm: g.site.home, t: g.clock.t }; });
  await edit((g, a) => {
    const mk = (id, dx, dz) => g.structures.push({ id, kind: 'cistern', x: (a.hm.x0 + a.hm.x1) / 2 + dx, z: (a.hm.z0 + a.hm.z1) / 2 + dz, rot: 0, stage: 1, done: 0, supplied: false, finishedAt: null });
    mk('qa1', 5, 4); mk('qa2', -5, 5); g.money = 400000; g.clock.t += 70 + 6.3 / 24;
    g.stock.concrete = 0; g.stalls = { 's:qa1': { since: g.clock.t - 70, seen: g.clock.t }, 's:qa2': { since: g.clock.t - 5, seen: g.clock.t } };
  }, h);
  await wait(900); await shot('stuck-row'); note('CARD ' + await text('[data-testid=todo-card]')); note('CLOCK ' + await text('[data-testid=top-clock]'));
  await page.locator('[data-testid=todo-primary]').first().click(); await wait(600); await click(/Do it anyway/); await wait(500);
  await shot('ordered'); note('CARD AFTER ' + await text('[data-testid=todo-card]'));
  note('MARKS ' + await page.evaluate(() => JSON.stringify([window.__cb.game.getState().game.stalls, window.__cb.game.getState().game.orders])));
  await edit(g => { for (const o of g.orders) for (const l of o.lines) g.stock[l.material] += l.qty; g.orders = []; });
  await page.keyboard.press('p'); await wait(500); await shot('projects'); note('PROJECTS ' + (await text('[data-drawer]')).slice(0, 1500));
  await page.keyboard.press('Escape'); await wait(200); await page.evaluate(() => window.__cb.game.getState().select('qa2')); await wait(600); await shot('other-project'); note('OTHER ' + (await text('[data-drawer]')).slice(0, 1800));
  await page.keyboard.press('Escape'); await page.evaluate(() => window.__cb.game.getState().select(null));
  // pages with hours and the food plan
  await edit(g => { g.guards = { staff: [{ id: 'gx', name: 'Dale Rusk', shift: 22, hiredAt: 0, loyalty: 60 }], ...(g.guards ?? {}) }; g.stock.lids = 0; g.stock.crocks = 0; g.stock.dehydrator = 0; const m = g.site.home; for (const [id, kind, dx] of [['qh', 'farmhouse', 0], ['qg', 'garden', -9]]) g.structures.push({ id, kind, x: (m.x0 + m.x1) / 2 + dx, z: (m.z0 + m.z1) / 2 - 6, rot: 0, stage: 9, done: 0, supplied: true, finishedAt: 0 }); });
  for (const [k, name] of [['f', 'family'], ['s', 'supplies'], ['d', 'defense']]) {
    await page.keyboard.press(k); await wait(500);
    const tabs = page.locator('[data-drawer]:visible').first().locator('[data-testid^=page-chip-]');
    for (let i = 0; i < await tabs.count(); i++) {
      const l = await tabs.nth(i).innerText(); await tabs.nth(i).click().catch(() => {}); await wait(300);
      const t = await text('[data-drawer]'), hit = t.match(/[^/]*(\b\d{1,2}(:\d\d)? [AP]M\b|harvest (by|in):)[^/]*/g);
      if (hit) { note(`${name}/${l}: ${hit.join(' // ').slice(0, 700)}`); const el = page.locator('[data-drawer]').getByText(/\d [AP]M\b|harvest (by|in):/).last(); await el.scrollIntoViewIfNeeded().catch(() => {}); await wait(200); await shot(`${name}-${l.replace(/\W+/g, '')}`); }
      if (/24/.test(t.match(/\b([01]\d|2[0-3]):[0-5]\d\b(?! [AP]M)/)?.[0] ?? '')) note('24-HOUR TEXT on ' + name + '/' + l);
      const sched = page.locator('[data-drawer]').getByRole('button', { name: /schedule|who does what|hour by hour/i }).first();
      if (name === 'family' && await sched.count() && !globalThis.__s) { globalThis.__s = 1; await sched.click().catch(() => {}); await wait(500); await shot('schedule'); note('SCHEDULE ' + (await text('table')).slice(0, 600)); await page.keyboard.press('Escape'); await click(/^(Close|Done)$/); await wait(300); if (!(await page.locator('[data-drawer]:visible').count())) await page.keyboard.press(k); await wait(300); }
    }
    await page.keyboard.press('Escape'); await wait(200);
  }
  // the hover card: rest on a control, then a visitor's card opens
  const chip = page.locator('[data-testid=todo-card] [title], [data-testid=todo-card] [data-title]').first();
  for (const [tag, loc] of [['title', chip], ['chip', page.locator('[data-testid=top-clock]')]]) {
    await edit(g => { delete g.disaster.fx?.felt; g.gate.pending = null; }); await wait(300);
    await page.mouse.move(640, 500); await loc.hover(); await wait(1000);
    note(`TIP ${tag} before the dialog: ${await page.locator('[data-hover-card]').count()}`); await shot(`tip-${tag}-open`);
    await edit(g => { g.disaster.kind = 'mass_exodus'; g.disaster.phase = 'after'; g.structures = g.structures.filter(x => x.kind !== 'barn'); g.disaster.fx = { ...(g.disaster.fx ?? {}), felt: { ...(g.disaster.fx?.felt ?? {}), cards: { pending: { id: 'mass_exodus:host', since: g.clock.t }, done: {}, perPhase: {}, last: 0 } } }; });
    await wait(900); note(`TIP ${tag} behind the dialog: ${await page.locator('[data-hover-card]').count()}`); await shot(`tip-${tag}-dialog`);
    note('FELT ' + await text('[role=dialog]'));
  }
  for (const [kind, id] of [['dam_flood', 'shelter'], ['livestock_plague', 'keep_it_out'], ['mega_quake', 'house'], ['emp', 'what_runs'], ['ice_age', 'roof']]) {
    const real = await page.evaluate(async ([k]) => { const m = await import('/src/sim/felt/cards.ts'), r = await import('/src/sim/felt/registry.ts'); return m.cardsFor(k, r.feltSpec(k)).filter(c => /barn/.test(JSON.stringify([c.text(window.__cb.game.getState().game), c.options.map(o => [o.label])]))).map(c => c.id); }, [kind]).catch(e => { note('E ' + e.message.slice(0, 100)); return []; });
    for (const cid of real.slice(0, 1)) { await edit((g, a) => { g.disaster.kind = a.kind; g.disaster.fx.felt.cards.pending = { id: a.cid, since: g.clock.t }; }, { kind, cid }); await wait(500); await shot(`felt-${kind}`); note(`FELT ${cid} ` + await text('[role=dialog]')); }
  }
  // the widest clock text at 1280 and wider
  await edit(g => { g.disaster.fx.felt.cards.pending = undefined; g.clock.t = Math.floor(g.clock.t) + (12 + 59 / 60 - 6) / 24; g.clock.startDoy = 268; });
  for (const w of [1280, 1512]) { await page.setViewportSize({ width: w, height: w === 1280 ? 800 : 860 }); await wait(700); await shot(`bar-${w}`); note(`BAR ${w} ${await page.evaluate(() => { const c = document.querySelector('[data-testid=top-clock]'), b = document.querySelector('[data-testid=top-bar-a]').getBoundingClientRect(); return JSON.stringify({ text: c.innerText, clip: [...c.children].map(x => x.scrollWidth + '/' + c.clientWidth), bar: [b.left, b.right, b.height] }); })}`); }
}
