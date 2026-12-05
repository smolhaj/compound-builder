/**
 * First ten minutes: a stranger from the loading screen to the first raid, by buttons, with frames and the screen text of every step.
 *   FR_W=1920 FR_H=1080 node scripts/playQa.mjs firstrun <outDir> [port]
 */
export async function play(A) {
  const { page, st, shot, note, issue, click, frameCamp, handleGate } = A;
  const W = Number(process.env.FR_W) || 1280, H = Number(process.env.FR_H) || 800;
  await page.setViewportSize({ width: W, height: H });
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const hdr = async tag => note(`${tag}: ` + (await txt()).slice(0, 1100));
  // clipped or off-screen text audit
  const audit = async tag => {
    const r = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1);
        if (!own) continue;
        const clip = (cs.overflow !== 'visible' || cs.textOverflow === 'ellipsis') && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2);
        const off = r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.top < -1;
        if (clip || off) out.push((clip ? 'CLIP ' : 'OFF ') + (el.innerText || '').replace(/\s+/g, ' ').slice(0, 70) + ` [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)}]`);
      }
      return out.slice(0, 12);
    });
    for (const x of r) issue(`${W}x${H} ${tag}: ${x}`);
  };
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent).map(b => (b.disabled ? '[x]' : '') + (b.innerText || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' / '));

  // 1. cold load with real rendering: the loading screen and the title
  await page.goto(`http://localhost:${A.port}/`, { waitUntil: 'commit' });
  await page.evaluate(() => { try { localStorage.clear(); } catch {} }).catch(() => {});
  await page.goto(`http://localhost:${A.port}/`, { waitUntil: 'commit' });
  for (let i = 0; i < 4; i++) { await page.waitForTimeout(700); try { await page.screenshot({ path: `${A.out}/00-load${i}.png` }); note('load frame ' + i + ': ' + (await txt()).slice(0, 200)); } catch {} }
  await page.waitForFunction(() => window.__cb?.qa, null, { timeout: 120000 }).catch(() => issue('window.__cb never appeared'));
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${A.out}/01-title-real.png` }); note('title(real) ' + (await txt()).slice(0, 400)); await audit('title');
  note('TITLE buttons: ' + await buttons());

  // 2. wizard (lowrender from here for speed)
  await page.goto(`http://localhost:${A.port}/?lowrender&looktier=high`);
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.goto(`http://localhost:${A.port}/?lowrender&looktier=high`);
  await page.waitForTimeout(2500);
  await shot('title'); await audit('title2');
  await page.getByRole('button', { name: /New game/ }).first().click();
  await page.getByText('1. Region').waitFor(); await page.waitForTimeout(600);
  await shot('wiz1-region'); await hdr('WIZ1'); await audit('wiz1'); note('WIZ1 buttons: ' + await buttons());
  await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(600);
  await shot('wiz2-land'); await hdr('WIZ2'); await audit('wiz2');
  const cards = page.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ });
  if (await cards.count()) await cards.first().click();
  await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(600);
  await shot('wiz3-family'); await hdr('WIZ3'); await audit('wiz3'); note('WIZ3 buttons: ' + await buttons());
  await page.getByRole('button', { name: 'Buy it and start' }).click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen);
  await page.waitForTimeout(1500);
  await shot('day0'); await hdr('DAY0'); await audit('day0'); note('DAY0 buttons: ' + await buttons());
  note('speed at start ' + (await st()).speed);
  for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(500); await shot(`tip${i + 2}`); await hdr(`TIP${i + 2}`); }
  // 3. first build
  const primary = page.locator('[data-testid=todo-primary], [data-testid=goal-primary]');
  note('primary count ' + await primary.count());
  if (await primary.count()) { await primary.first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(900); await shot('starter-proposal'); await hdr('STARTER'); await audit('starter'); }
  await click(/^Place all$/); await page.waitForTimeout(600); await shot('placed'); await hdr('PLACED'); await audit('placed');
  // 4. first pause / run
  await page.keyboard.press('Space'); await page.waitForTimeout(700); note('Space -> speed ' + (await st()).speed); await shot('space1');
  await page.keyboard.press('Space'); await page.waitForTimeout(700); note('Space again -> speed ' + (await st()).speed);
  await page.evaluate(() => window.__cb.game.getState().setSpeed(1)); await page.waitForTimeout(1200); await frameCamp(); await shot('running'); await hdr('RUNNING'); await audit('running');
  for (const k of ['Escape', 'h', '?', 'F1', 'i']) { await page.keyboard.press(k); await page.waitForTimeout(500); note(`key ${k}: ` + (await txt()).slice(0, 250)); await shot('key-' + (k === '?' ? 'qmark' : k)); await page.keyboard.press('Escape'); }
  // 5. menu / save
  note('ALL BUTTONS: ' + (await buttons()).slice(0, 900));
  const mb = page.getByRole('button', { name: /Menu|Settings|Options|☰|⚙/ }).first();
  if (await mb.count()) { await mb.click().catch(() => {}); await page.waitForTimeout(700); await shot('menu'); await hdr('MENU'); await audit('menu'); note('MENU buttons: ' + await buttons()); }
  await page.keyboard.press('Escape');
  // 6. advance to first warning / raid
  let warned = false, raided = false;
  for (let it = 0; it < 60; it++) {
    let s = await st();
    if (s.pending || s.cutscene || s.aftermath || s.card) {
      if (!raided) { raided = true; await page.waitForTimeout(1200); await shot('gate-card'); await hdr('GATE'); await audit('gate'); note('GATE buttons: ' + await buttons()); }
      await handleGate(s, { stance: () => [/^Defend/, /^Take them in/, /^Parley/, /^Hide(?! panels)/] }); await shot('after-gate'); await hdr('AFTERGATE'); await audit('aftergate'); s = await st();
    }
    if (s.dphase === 'warning' && !warned) { warned = true; await frameCamp(); await shot('warning'); await hdr('WARNING'); await audit('warning'); }
    if (s.ending && !s.continued) break;
    await page.evaluate(d => window.__cb.game.getState().advance(d), 10);
    if (it % 6 === 0) note(`day ${s.day} $${s.money} alive ${s.alive}/${s.total} ${s.dphase}`);
    if (raided && warned && it > 12) break;
  }
  note('state ' + JSON.stringify(await st()));
}
