/**
 * Audit round 9, part 2: a real raid card from the sim (law track forced low), the card and the HUD under it at 1280x800 and 1920x1080, every
 * stance button present, then Defend through the cutscene when rendering is on.   AUDIT_FAST=1 for UI-only frames.
 */
export async function play(A) {
  const { page, st, shot: shot0, note, issue, wizard, handleGate, out } = A;
  let fn = 0;
  const shot = async n => { if (!process.env.AUDIT_FAST) return shot0(n); await page.screenshot({ path: `${out}/${String(++fn).padStart(2, '0')}-${n}.png`, timeout: 120000 }).catch(() => {}); };
  const regions = (process.env.AUDIT_REGIONS ?? 'Ozarks,New England').split(',');
  for (const region of regions) {
    await wizard({ region, difficulty: process.env.AUDIT_DIFF ?? 'Standard', lotPick: 'first', mode: 'Scenario', scenario: { kind: 'lawless', peace: '18 months' } });
    await page.evaluate(() => window.__cb.game.getState().advance(40));
    let s;
    for (let tries = 0; tries < 10; tries++) {
      await page.evaluate(() => window.__cb.game.setState(st => { const g = structuredClone(st.game); g.disaster.tracks.law = 0.05; g.gate.next = Math.floor(g.clock.t) + 1; return { game: g }; }));
      await page.evaluate(() => { const G = window.__cb.game; G.getState().setSpeed(3); for (let i = 0; i < 4000; i++) { G.getState().tick(0.25); const x = G.getState(); if (x.game.clock.speed === 0 || x.cutscene) break; } });
      s = await st(); if (s.pending || s.cutscene || s.card) break;
    }
    note(`${region}: ${JSON.stringify({ pend: s.pending, kind: s.pendKind, card: s.card, cut: s.cutscene, day: s.day })}`);
    if (!(s.pending || s.card || s.cutscene)) { issue(`${region}: no card could be provoked`); continue; }
    for (const [w, h] of [[1280, 800], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      const t = await page.evaluate(() => document.body.innerText);
      const m = t.match(/.{0,40}(\bNaN\b|\bundefined\b|\[object|Infinity).{0,40}/); if (m) issue(`${region}@${w}: bad text ${m[0].replace(/\n/g, ' ')}`);
      const box = await page.evaluate(() => { const c = document.querySelector('[data-testid=gate-card]') ?? document.querySelector('[role=dialog]'); if (!c) return null; const b = c.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), W: innerWidth, H: innerHeight, sh: c.scrollHeight, ch: c.clientHeight }; });
      note(`${region}@${w} card box ${JSON.stringify(box)}`);
      if (box && (box.l < 0 || box.t < 0 || box.r > box.W || box.b > box.H)) issue(`${region}@${w}: card leaves the window ${JSON.stringify(box)}`);
      await shot(`${region.replace(/\W/g, '')}-${w}-card`);
      const btns = await page.locator('button').evaluateAll(es => es.filter(e => e.offsetParent).map(e => e.innerText.trim().slice(0, 40)).filter(Boolean));
      note(`${region}@${w} buttons: ${btns.slice(0, 30).join(' | ')}`);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    if (!process.env.AUDIT_FAST) {
      await handleGate(await st(), { stance: () => [/^Defend/, /^Parley/, /^Hide(?! panels)/] });
      for (let i = 0; i < 8; i++) { const x = await st(); note(`after: ${JSON.stringify({ cut: x.cutscene, pend: x.pending, aft: x.aftermath, alive: x.alive, day: x.day })}`); if (!x.cutscene && !x.pending && !x.aftermath && !x.card) break; await shot(`${region.replace(/\W/g, '')}-after-${i}`); await handleGate(x, { stance: () => [/^Defend/] }); }
    }
  }
}
