/** Review 2 (second pass): wildfire and nuclear impact day by the real card flow; every card and phase change is shot, with 12:00 and 23:00 variants on the hit days (the game clock day starts 06:00). */
export async function play(A) {
  const { page, st, shot, note, wizard, click, out } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const setHour = hr => page.evaluate(h => { const G = window.__cb.game, g = structuredClone(G.getState().game); g.clock.t = Math.floor(g.clock.t) + (((h - 6) % 24) + 24) % 24 / 24; G.setState({ game: g }); }, hr);
  const dis = () => page.evaluate(() => { const g = window.__cb.game.getState().game; return { phase: g.disaster.phase, hitAt: g.disaster.hitAt, t: g.clock.t }; });
  const PICK = [/^Pay a private crew/, /^Load the truck/, /^Stay/, /^Open the house/, /^Send them on/, /^Seal/, /^Take them in/, /^Carry on/, /^Continue$/, /^Hide(?! panels)/];
  for (const [kind, region, diff, w, h] of [['wildfire', 'Pacific Northwest', 'Standard', 1280, 800], ['nuclear', 'Great Plains', 'Hardcore', 1280, 800], ['wildfire', 'Pacific Northwest', 'Standard', 1920, 1080], ['nuclear', 'Great Plains', 'Hardcore', 1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await wizard({ region, difficulty: diff, lotPick: 'first', mode: 'Scenario', scenario: { kind, peace: '18 months' } });
    for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(250); }
    await click(/^Start$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
    let d = await dis(); note(`${kind} ${w} start: phase ${d.phase} hitAt ${d.hitAt} t ${d.t}`);
    let lastPhase = d.phase, n = 0, shots = 0, hitDay = null;
    for (let it = 0; it < 400 && n < 14; it++) {
      d = await dis(); const s = await st();
      if (d.phase !== 'peace' && d.phase !== lastPhase) { lastPhase = d.phase; note(`${kind} ${w} PHASE ${d.phase} day ${s.day}`); await page.waitForTimeout(500); await shot(`${kind}-${w}-phase-${d.phase}`); }
      if (hitDay === null && d.t >= d.hitAt) hitDay = s.day;
      if (hitDay !== null && s.day > hitDay + 6) break;
      if (s.pending || s.card || s.cutscene) {
        n++;
        const body = await txt();
        note(`${kind} ${w} CARD#${n} day ${s.day} phase ${s.dphase} kind ${s.pendKind}: ` + body.slice(body.search(/Run the place/) + 0, body.length).replace(/^.*?\| Log \|/, '').slice(0, 420));
        const nearHit = d.t >= d.hitAt - 6;
        if (nearHit && shots < 6) { shots++; await page.waitForTimeout(500); await shot(`${kind}-${w}-card${n}`); await setHour(23); await page.waitForTimeout(600); await shot(`${kind}-${w}-card${n}-23h`); await setHour(12); await page.waitForTimeout(600); await shot(`${kind}-${w}-card${n}-12h`); }
        let hit = false; for (const r of PICK) if (await click(r)) { hit = true; break; }
        if (!hit) note('  no pick matched: ' + (await page.getByRole('button').allInnerTexts()).join(' / ').slice(0, 200));
        await page.waitForTimeout(700);
        const s2 = await st(); if (s2.pending || s2.card) await page.evaluate(() => window.__cb.game.getState().advance(0.02));
        continue;
      }
      const step = d.t < d.hitAt - 8 ? Math.min(30, d.hitAt - 8 - d.t) : 0.25;
      await page.evaluate(x => window.__cb.game.getState().advance(Math.max(0.01, x)), step);
    }
    d = await dis(); const s = await st(); note(`${kind} ${w} world: phase ${d.phase} day ${s.day} pending ${s.pendKind} alive ${s.alive}`);
    await setHour(12); await page.waitForTimeout(900); await shot(`${kind}-${w}-world-12h`);
    await setHour(23); await page.waitForTimeout(900); await shot(`${kind}-${w}-world-23h`);
    note(`${kind} ${w} WORLD TEXT ` + (await txt()).slice(0, 500));
  }
}
