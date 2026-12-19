/** QA sweep 31: first hour + HUD across the start matrix at 1280x800 and 1512x860.
 *    flock /tmp/cb.lock node scripts/playQa.mjs qa31 <outDir> [port]      (env: CFGS="Appalachia:Standard,Mountain West:Hardcore", VP=1512x860)
 * Frames per config, notes.txt with the visible text, and automatic checks: clipped text, metric units, UK spelling, console noise, dead bar buttons. */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, click } = A;
  const [vw, vh] = (process.env.VP ?? '1280x800').split('x').map(Number);
  await page.setViewportSize({ width: vw, height: vh });
  const cfgs = (process.env.CFGS ?? 'Appalachia:Standard').split(',').map(s => s.split(':'));
  page.on('console', m => { if (m.type() === 'warning') issue('console warning: ' + m.text().slice(0, 200)); });
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const METRIC = /(\d\s?(km|kg|cm|mm|m²|m2|°C|ml)\b|\d\s?m\b(?!\w)|\blit(er|re)s?\b|\bmeters?\b|\bmetres?\b|\bkilo(gram|meter|metre)s?\b|\bhectares?\b)/i;
  const UK = /\b(colour|neighbour|centre|armour|metre|litre|favour|honour|labour|defence|grey|organis|realis|travell|cancell|programme|tyre|kerb)/i;
  const checks = async tag => {
    const r = await page.evaluate(() => {
      const out = [];
      const scrolls = el => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p); if (/auto|scroll/.test(o.overflowY) && p.scrollHeight > p.clientHeight) return true; } return false; };
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('canvas,svg')) continue;
        const b = el.getBoundingClientRect(); if (b.width < 4 || b.height < 4) continue;
        if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
        const clamp = cs.webkitLineClamp && cs.webkitLineClamp !== 'none';
        const clipX = el.scrollWidth > el.clientWidth + 2 && /hidden|clip/.test(cs.overflowX) && cs.textOverflow !== 'ellipsis';
        const clipY = !clamp && el.scrollHeight > el.clientHeight + 2 && /hidden|clip/.test(cs.overflowY);
        const off = (b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.left < -1) && !scrolls(el);
        if (clipX || clipY || off) out.push((clipX ? 'clipX ' : '') + (clipY ? 'clipY ' : '') + (off ? 'offscreen ' : '') + `[${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.width)}x${Math.round(b.height)}] ` + (el.textContent || '').replace(/\s+/g, ' ').slice(0, 70));
      }
      return out.slice(0, 12);
    });
    for (const x of r) issue(`${tag}: ${x}`);
    const t = await page.evaluate(() => document.body.innerText);
    const m = t.match(METRIC), u = t.match(UK);
    if (m) issue(`${tag}: metric text "${t.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\n/g, ' ')}"`);
    if (u) issue(`${tag}: UK spelling "${t.slice(Math.max(0, u.index - 30), u.index + 30).replace(/\n/g, ' ')}"`);
    await A.scanText(tag);
  };
  for (const [region, diff] of cfgs) try {
    const tag = `${region.replace(/ /g, '')}-${diff}-${vw}`;
    note(`=== CONFIG ${tag}`);
    await wizard({ region, difficulty: diff, lotPick: 'first', mode: 'Surprise' });
    await page.waitForTimeout(800);
    await shot(tag + '-start'); note('START: ' + (await txt()).slice(0, 1200)); await checks(tag + ' start');
    for (let i = 0; i < 4; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(400); await shot(`${tag}-tip${i + 2}`); note('TIP: ' + (await txt()).slice(0, 400)); }
    await shot(tag + '-tips'); await checks(tag + ' tips');
    const pr = page.locator('[data-testid=todo-primary]');
    if (await pr.count()) { await pr.first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(800); await shot(tag + '-proposal'); await checks(tag + ' proposal'); }
    await click(/^Place all$/); await page.waitForTimeout(600);
    await page.keyboard.press('Space'); await page.waitForTimeout(500);
    note('space speed ' + (await st()).speed);
    for (const k of ['2', '3', '1']) {   // (no digit keys exist: the speed buttons are the only way; logged for the backlog)
      await page.keyboard.press(k); await page.waitForTimeout(200); note(`key ${k} speed ${(await st()).speed}`); }
    await page.keyboard.press('Space'); await page.waitForTimeout(300); note('space again speed ' + (await st()).speed);
    // bar buttons: list and click each, record whether anything visibly changes
    const labels = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent && b.getBoundingClientRect().width > 0).map(b => (b.innerText || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter(Boolean));
    note('BUTTONS: ' + labels.join(' / ').slice(0, 1500));
    A.frameCamp(); 
    let idx = 0;
    for (const lab of [...new Set(labels)].slice(0, 40)) {
      if (/^(Hide panels|Next|Skip)/.test(lab)) continue;
      const before = await page.evaluate(() => document.body.innerText.length + '|' + document.querySelectorAll('[role=dialog],aside,[class*=drawer],[class*=Drawer]').length);
      const b = page.getByRole('button', { name: lab, exact: true }).first();
      if (!(await b.count()) || !(await b.isEnabled().catch(() => false))) continue;
      await b.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(350);
      const after = await page.evaluate(() => document.body.innerText.length + '|' + document.querySelectorAll('[role=dialog],aside,[class*=drawer],[class*=Drawer]').length);
      if (before === after) note(`NOCHANGE on click "${lab}"`);
      if (++idx % 3 === 0) await shot(`${tag}-btn-${idx}`);
      await checks(`${tag} after "${lab}"`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
      const open = await page.evaluate(() => document.querySelectorAll('[role=dialog]:not([data-testid=milestone-card])').length);
      if (open) issue(`${tag}: Esc did not close dialog after "${lab}"`);
    }
    // the View box and the overlays (Blueprint, Sightlines, Terrain, Weak spots), then the cameras
    await page.getByRole('button', { name: /View settings/ }).first().click().catch(() => note('no View settings button'));
    await page.waitForTimeout(500); await shot(`${tag}-viewbox`);
    note('VIEWBOX: ' + (await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent).map(b => (b.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' / '))).slice(0, 1200));
    await checks(`${tag} viewbox`);
    for (const lab of [/^Blueprint$/, /^Road$/, /^Ridge$/, /^Night/, /^High ground/, /^Lanes/, /^Water$/, /^Sun$/, /^Weak spots/, /^Boundary$/]) {
      const b = page.getByRole('button', { name: lab }).first();
      if (!(await b.count())) { note('overlay button missing ' + lab); continue; }
      await b.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(500);
      await shot(`${tag}-ov-${String(lab).replace(/[^a-z]/gi, '')}`); await checks(`${tag} overlay ${lab}`);
      if (String(lab) === String(/^Blueprint$/)) { await page.getByRole('button', { name: /View settings/ }).first().click().catch(() => {}); await page.waitForTimeout(500); await shot(`${tag}-ov-Blueprint-boxclosed`); await page.getByRole('button', { name: /View settings/ }).first().click().catch(() => {}); await page.waitForTimeout(300); }
      for (const off of await page.getByRole('button', { name: /^Off$/ }).all()) await off.click({ timeout: 1500 }).catch(() => {});
      if (/Blueprint|Boundary|Weak/.test(String(lab))) await b.click({ timeout: 3000 }).catch(() => {});   // (the toggles; the modes are reset by their Off buttons)
      await page.waitForTimeout(200);
    }
    // two overlays at once (a sightline key and a terrain key share the bottom strip), box closed
    await page.getByRole('button', { name: /^Night/ }).first().click().catch(() => {}); await page.getByRole('button', { name: /^Sun$/ }).first().click().catch(() => {});
    await page.getByRole('button', { name: /View settings/ }).first().click().catch(() => {}); await page.waitForTimeout(500); await shot(`${tag}-two-legends`); await checks(`${tag} two legends`);
    await page.getByRole('button', { name: /View settings/ }).first().click().catch(() => {});
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    for (const cam of ['Walk', 'Fly', 'Tour']) {
      await page.getByRole('button', { name: cam, exact: true }).first().click({ timeout: 3000 }).catch(() => note('no camera button ' + cam));
      await page.waitForTimeout(1200); await shot(`${tag}-cam-${cam}`); await checks(`${tag} camera ${cam}`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(600);
      const back = await page.evaluate(() => window.__cb.store?.getState?.().cameraMode ?? 'n/a'); note(`after Esc from ${cam}: cameraMode ${back}`);
    }
    for (const k of ['i', 'v', 'u', 'b', 't']) {
      await page.keyboard.press(k); await page.waitForTimeout(500); await shot(`${tag}-key-${k}`); note(`KEY ${k}: ` + (await txt()).slice(0, 300)); await checks(`${tag} key ${k}`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    }
    await page.evaluate(() => window.__cb.game.getState().setSpeed(1));
    await A.run?.({ until: x => x.day >= 3, policy: { stance: () => [/^Hide(?! panels)/] }, step: 1, label: 'days' }).catch(e => note('run failed ' + e.message.slice(0, 100)));
    await shot(tag + '-day3'); note('DAY3: ' + (await txt()).slice(0, 800)); await checks(tag + ' day3');
  } catch (e) { issue('config crashed: ' + e.message.slice(0, 200)); await shot('crash'); }
}
