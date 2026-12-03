/** Review 2: the first 45 days at 1280x800 in real-time chunks (the store tick the loop uses) with a panel open, logging every overlay that lands on the panel; then the bottom-bar Defense button. */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, click, realTime, handleGate, orderPlans, out } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  await page.setViewportSize({ width: 1280, height: 800 });
  await wizard({ region: 'Appalachia', difficulty: 'Standard', lotPick: 'first', mode: 'Surprise' });
  const overlap = () => page.evaluate(() => {
    const vis = e => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4; };
    const head = document.querySelector('[data-testid^="drawer-head-"]');
    let panel = null;
    if (head) { let e = head; while (e && getComputedStyle(e).position !== 'fixed') e = e.parentElement; panel = e && e.getBoundingClientRect(); }
    const names = ['toast-a', 'purchase-toast', 'milestone-card', 'breaking-banner', 'day-card', 'recap-card'];
    const found = [];
    for (const n of names) for (const e of document.querySelectorAll(`[data-testid="${n}"]`)) if (vis(e)) {
      const r = e.getBoundingClientRect();
      const hit = panel && !(r.right < panel.left || r.left > panel.right || r.bottom < panel.top || r.top > panel.bottom);
      found.push({ n, text: e.innerText.replace(/\s+/g, ' ').slice(0, 60), hit: !!hit });
    }
    const tip = [...document.querySelectorAll('div')].find(d => /^Welcome\. The clock is paused/.test(d.innerText || '') && d.getBoundingClientRect().height < 200 && vis(d));
    if (tip) { const r = tip.getBoundingClientRect(); found.push({ n: 'welcome-tip', text: 'welcome', hit: !!(panel && !(r.right < panel.left || r.left > panel.right || r.bottom < panel.top || r.top > panel.bottom)) }); }
    return { panel: !!panel, found };
  });
  for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(250); }
  await click(/^Start$/);
  const primary = page.locator('[data-testid=todo-primary]');
  if (await primary.count()) await primary.first().click({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(700); await click(/^Place all$/); await page.waitForTimeout(600);
  const pol = { stance: () => [/^(Hold on|Open the house|Parley|Trade|Take them in)/], shotGate: () => true };
  const panels = ['Build', 'Projects', 'Supplies', 'Family', 'Board', 'Utilities', 'Years'];
  let k = 0, hits = 0, lastShot = -1;
  for (let it = 0; it < 40; it++) {
    let s = await st();
    if (s.pending || s.cutscene || s.aftermath || s.card) { note('GATE day ' + s.day + ' ' + s.pendKind); await handleGate(s, pol); s = await st(); }
    if (s.day >= 45) break;
    // act like a player: take what the card offers
    if (it % 3 === 0) { for (const re of [/Order what the plans need/, /^Hire a crew/]) { const b = page.getByRole('button', { name: re }); if (await b.count() && await b.first().isEnabled()) { await b.first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(400); const d = page.getByRole('button', { name: /Do it anyway/ }); if (await d.count()) await d.first().click().catch(() => {}); } } }
    const name = panels[k++ % panels.length];
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await page.getByRole('button', { name: new RegExp('^' + name) }).last().click({ timeout: 2000, force: true }).catch(() => {});
    const r = await realTime(10, 3); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
    await page.waitForTimeout(500);
    const ov = await overlap();
    const s2 = await st();
    note(`it ${it} day ${s2.day} panel ${name} stoppedBy ${r.stoppedBy} +${r.days}d overlays ` + JSON.stringify(ov.found));
    const bad = ov.found.filter(f => f.hit);
    if (bad.length) { hits++; issue(`day ${s2.day} ${name}: overlay on the panel: ${bad.map(b => b.n + ' "' + b.text + '"').join('; ')}`); if (lastShot !== s2.day) { await shot(`overlap-day${s2.day}-${name}`); lastShot = s2.day; } }
    else if (it % 8 === 0) await shot(`d${s2.day}-${name}`);
  }
  note('OVERLAP HITS ' + hits);
  // bottom-bar Defense (the real drawer)
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.locator('[data-testid=bar-defense]').click({ force: true }).catch(e => note('bar-defense fail ' + e.message.slice(0, 80)));
  await page.waitForTimeout(800); await shot('defense-drawer'); note('DEFENSE DRAWER ' + (await txt()).slice(0, 1200));
  const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="drawer-head-"]')].map(e => e.dataset.testid)); note('drawer heads ' + ids.join(','));
}
