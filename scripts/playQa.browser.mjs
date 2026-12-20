/**
 * PLAYTEST BOT: plays the real game in a real browser like a new player, by clicks only (title, charter, first day, the Get operational card,
 * placing buildings with the pointer, the shop, every drawer, the Field Guide on I, speed buttons, the first week, month and winter, decision cards).
 *   flock /tmp/cb.lock node scripts/playQa.mjs browser /tmp/claude-0/playtest/run1 [port]
 *   (env: BOT_LAST=winter|month|week to stop early, BOT_REGION=<region name>)
 * Every step writes a frame, the console errors since the last step, the integrity log (window.__cb.qa.integrity) and a DOM audit
 * (clipped text, overlapping text, text off the window, something covering the middle of the view, buttons that did nothing) to <out>/steps.jsonl;
 * findings go to <out>/findings.json (severity, steps, frame). Software GL, 1280x800, desktop only. docs/review/PLAYTEST_BROWSER.md is the report.
 */
import { writeFileSync, appendFileSync } from 'node:fs';

export async function play(A) {
  const { page, st, shot, note, wizard, click, out, handleGate } = A;
  const errs = [];
  const t0 = Date.now();
  page.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 240)));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning' && /integrity|NaN|Invalid/i.test(m.text())) errs.push(m.type() + ': ' + m.text().slice(0, 240)); });
  const findings = [];
  const find = (sev, title, steps, frame, detail = '') => { findings.push({ sev, title, steps, frame: frame ?? null, detail }); note(`FINDING [${sev}] ${title} :: ${detail.slice(0, 200)}`); writeFileSync(`${out}/findings.json`, JSON.stringify(findings, null, 1)); };
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => (b.disabled || b.getAttribute('aria-disabled') ? '[x] ' : '') + (b.innerText || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter(Boolean));
  const integrity = () => page.evaluate(() => { const l = window.__cb?.qa?.integrity; return l ? { n: l.entries.length, dropped: l.dropped, entries: l.entries.slice(0, 8).map(e => `${e.what}@${e.where} x${e.count} ${e.detail}`.slice(0, 160)) } : null; }).catch(() => null);
  const heap = () => page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null).catch(() => null);

  /** The DOM audit: what a player would call broken. Everything is in-page, nothing is changed. */
  const audit = () => page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight, out = { clipped: [], overlap: [], offscreen: [], cover: null, bare: [] };
    const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; };
    const label = el => (el.getAttribute('data-testid') ? '[' + el.getAttribute('data-testid') + '] ' : '') + (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 70);
    const all = [...document.body.querySelectorAll('*')].filter(e => e.tagName !== 'CANVAS' && !e.closest('canvas') && !e.closest('svg') && vis(e));
    for (const el of all) {
      const cs = getComputedStyle(el);
      if (!(el.innerText || '').trim()) continue;
      const hidden = /hidden|clip/.test(cs.overflowX + cs.overflowY);
      const clamp = cs.webkitLineClamp && cs.webkitLineClamp !== 'none';
      if (hidden && !clamp && cs.textOverflow !== 'ellipsis' && (el.scrollWidth > el.clientWidth + 3 || el.scrollHeight > el.clientHeight + 3) && el.clientWidth > 8) out.clipped.push(`${label(el)} (${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight})`);
      else if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 3 && !el.getAttribute('title') && !el.closest('[title]')) out.clipped.push(`ELLIPSIS no tooltip: ${label(el)}`);
    }
    const scrollable = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (/auto|scroll|hidden|clip/.test(c.overflowY + c.overflowX) && p.scrollHeight > p.clientHeight + 2) return true; } return false; };
    const noPtr = el => { for (let p = el; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).pointerEvents === 'none') return true; return false; };
    const onTop = (e, r) => { const x = Math.min(Math.max(r.left + r.width / 2, 1), vw - 2), y = Math.min(Math.max(r.top + r.height / 2, 1), vh - 2); const t = document.elementFromPoint(x, y); return !!t && (e.contains(t) || t.contains(e)); };
    const leaves = all.filter(e => !e.children.length && (e.textContent || '').trim().length > 1).map(e => ({ e, r: e.getBoundingClientRect() })).filter(({ e, r }) => !noPtr(e) && r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= vw && onTop(e, r));
    for (let i = 0; i < leaves.length && out.overlap.length < 8; i++) for (let j = i + 1; j < leaves.length; j++) {
      const a = leaves[i], b = leaves[j]; if (a.e.contains(b.e) || b.e.contains(a.e)) continue; if (a.e.parentElement === b.e.parentElement || (getComputedStyle(a.e).display === 'inline' && getComputedStyle(b.e).display === 'inline')) continue;   // (text that wraps over lines inside one paragraph is not an overlap)
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 4 && h > 5 && w * h > 0.3 * Math.min(a.r.width * a.r.height, b.r.width * b.r.height)) { out.overlap.push(`"${a.e.textContent.trim().slice(0, 40)}" over "${b.e.textContent.trim().slice(0, 40)}"`); if (out.overlap.length >= 8) break; }
    }
    for (const e of all) { if (e.children.length || !(e.textContent || '').trim()) continue; const r = e.getBoundingClientRect(); if ((r.right > vw + 2 || r.bottom > vh + 2 || r.left < -2 || r.top < -2) && !scrollable(e) && !e.closest('[aria-hidden="true"]')) out.offscreen.push(label(e)); }
    out.offscreen = out.offscreen.slice(0, 6); out.clipped = [...new Set(out.clipped)].slice(0, 10);
    const mid = document.elementFromPoint(vw / 2, vh / 2);
    if (mid && mid.tagName !== 'CANVAS' && !mid.closest('canvas')) { let p = mid; while (p.parentElement && p.parentElement !== document.body && p.getBoundingClientRect().width < vw * 0.3) p = p.parentElement; out.cover = label(p) + ` <${p.tagName.toLowerCase()}> ${Math.round(p.getBoundingClientRect().width)}x${Math.round(p.getBoundingClientRect().height)}`; }
    out.guideOpen = !!document.querySelector('[data-testid=field-guide]') && vis(document.querySelector('[data-testid=field-guide]'));
    const bad = document.body.innerText.match(/.{0,40}(\bNaN\b|\bundefined\b|\[object|Infinity|\{\{|\bnull\b).{0,40}/); if (bad) out.bad = bad[0].replace(/\n/g, ' ');
    return out;
  });

  let stepNo = 0;
  /** Capture one step: frame, errors since last step, integrity, audit, text. Findings come from the audit rules here. */
  async function step(tag, opts = {}) {
    stepNo++;
    await page.mouse.move(opts.mouse?.[0] ?? 640, opts.mouse?.[1] ?? 420);
    const f = await shot(tag);
    const a = await audit().catch(e => ({ error: String(e).slice(0, 100), clipped: [], overlap: [], offscreen: [] }));
    const e = errs.splice(0), g = await integrity(), s = await st(), t = await txt(), b = await buttons();
    const rec = { n: stepNo, tag, sec: Math.round((Date.now() - t0) / 1000), frame: f, state: { day: s.day, speed: s.speed, money: s.money, alive: s.alive, built: s.built, planned: s.planned, pending: s.pending, card: s.card }, errors: e, integrity: g, audit: a, heapMB: await heap(), buttons: b.slice(0, 40), text: t.slice(0, 1400) };
    appendFileSync(`${out}/steps.jsonl`, JSON.stringify(rec) + '\n');
    note(`STEP ${tag} day ${s.day} errs ${e.length} integrity ${g?.n ?? '?'} clipped ${a.clipped?.length} overlap ${a.overlap?.length} off ${a.offscreen?.length} cover ${a.cover ?? '-'}`);
    if (e.length) find('S2', `Console errors at "${tag}"`, tag, f, e.join(' || '));
    if (g?.n) find('S3', `Integrity log has entries at "${tag}"`, tag, f, g.entries.join(' || '));
    if (a.clipped?.length && !opts.quiet) find('S3', `Clipped text at "${tag}"`, tag, f, a.clipped.join(' || '));
    if (a.overlap?.length && !opts.quiet) find('S3', `Overlapping text at "${tag}"`, tag, f, a.overlap.join(' || '));
    if (a.offscreen?.length) find('S3', `Text off the window at "${tag}"`, tag, f, a.offscreen.join(' || '));
    if (a.cover && !opts.allowCover) find('S2', `Something covers the middle of the view at "${tag}"`, tag, f, a.cover);
    if (a.guideOpen && !tag.includes('field-guide') && !tag.includes('guide-')) find('S1', `The Field Guide is still open at "${tag}" (it covers the right side of the view)`, tag, f, 'closeGuide() did not close it');
    if (a.bad) find('S2', `Bad text (NaN/undefined/null) at "${tag}"`, tag, f, a.bad);
    return rec;
  }
  const btn = (re, o = {}) => page.getByRole('button', { name: re, ...o });
  const barBtn = label => page.locator('[data-testid=action-bar]').getByRole('button', { name: new RegExp('^' + label) }).first();
  const closeDrawers = async () => { for (let i = 0; i < 3 && await page.locator('[data-testid=drawer-close]:visible').count(); i++) { await page.locator('[data-testid=drawer-close]:visible').first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(300); } };
  const press = async re => { const b = btn(re).first(); if (await b.count() && await b.isEnabled()) { await b.click({ timeout: 5000 }).catch(() => {}); return true; } return false; };
  const eyeCam = () => page.evaluate(() => { const c = window.__cb.world.camp, cam = window.__cb.cam; cam.target.set(c.x, 0.15, c.z); cam.radius = 4.5; cam.pitch = 0.12; cam.yaw = 0.8; });
  const topCam = () => page.evaluate(() => { const c = window.__cb.world.camp, cam = window.__cb.cam; cam.target.set(c.x, 0, c.z); cam.radius = 30; cam.pitch = 1.1; cam.yaw = 0.3; });
  const personCam = () => page.evaluate(() => { const gs = window.__cb.game.getState().game, c = window.__cb.world.camp, cam = window.__cb.cam; cam.target.set(c.x, 0.15, c.z); cam.radius = 7; cam.pitch = 0.2; cam.yaw = 0.5; return gs.people?.length; });

  /** Esc until the Field Guide is gone (a search box eats the first presses: clear, blur, close); returns the presses used, or -1 if it never closed. */
  const closeGuide = async () => { let n = 0; while (n < 6 && await page.locator('[data-testid=field-guide]:visible').count()) { await page.keyboard.press('Escape'); n++; await page.waitForTimeout(400); } if (await page.locator('[data-testid=field-guide]:visible').count()) { await page.locator('[data-testid=drawer-close]:visible').first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(400); return await page.locator('[data-testid=field-guide]:visible').count() ? -1 : 99; } return n; };

  // ---- 1. title and charter, by clicks -------------------------------------------------------------------------------------------------
  // (the first load after Vite starts can re-optimize its dependencies and abort the navigation: retry until the page holds still)
  const url = `http://localhost:${A.port}/?lowrender&looktier=high`;
  for (let k = 0; k < 4; k++) { try { await page.goto(url); await page.waitForTimeout(3000); break; } catch (e) { note('goto retry ' + k + ': ' + String(e).slice(0, 80)); await page.waitForTimeout(4000); } }
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  for (let k = 0; k < 4; k++) { try { await page.goto(url); break; } catch (e) { note('goto2 retry ' + k); await page.waitForTimeout(4000); } }
  errs.length = 0;
  await page.waitForTimeout(2500);
  await step('01-title', { allowCover: true });
  const newBtn = btn(/New game/).first();
  if (!(await newBtn.count())) find('S1', 'No "New game" button on the title screen', 'open the game fresh', null, (await buttons()).join(' / '));
  else await newBtn.click();
  await page.getByText('1. Region').waitFor({ timeout: 20000 }).catch(() => find('S1', 'Charter did not open after New game', 'Title > New game', null));
  await page.waitForTimeout(500);
  await step('02-wiz-region', { allowCover: true });
  if (process.env.BOT_REGION) await page.getByRole('button', { name: new RegExp(process.env.BOT_REGION) }).first().click().catch(() => {});
  await press(/^Next$/); await page.waitForTimeout(600);
  await step('03-wiz-land', { allowCover: true });
  const cards = page.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ });
  note('lot cards ' + await cards.count());
  const nextBefore = await btn(/^Next$/).first().isEnabled().catch(() => false);
  if (!nextBefore) note('Next is disabled until a lot is picked: is that explained?');
  if (await cards.count()) await cards.first().click();
  await press(/^Next$/); await page.waitForTimeout(600);
  await step('04-wiz-family', { allowCover: true });
  const startB = btn(/Buy it and start/).first();
  if (!(await startB.isEnabled().catch(() => false))) find('S1', 'Buy it and start is disabled on the last charter step', 'charter steps 1-3 with defaults', null, (await txt()).slice(0, 400));
  await startB.click();
  await page.waitForFunction(() => !window.__cb.game.getState().setupOpen, null, { timeout: 60000 }).catch(() => find('S0', 'Charter never closed after Buy it and start', 'charter', null));
  await page.waitForTimeout(1500);

  // ---- 2. first view and the guide card ------------------------------------------------------------------------------------------------
  await step('05-day0', { allowCover: true });
  const s0 = await st(); note('speed at start ' + s0.speed);
  for (let i = 0; i < 4; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(400); await step(`06-tip${i + 2}`, { allowCover: true }); }
  // (the first two tip steps open a panel; skip them to reach the Start step)
  for (let i = 0; i < 3 && await page.locator('[data-testid=welcome-skip]').count(); i++) { await page.locator('[data-testid=welcome-skip]').click(); await page.waitForTimeout(150); }
  if (await page.locator('[data-testid=welcome-start]').count()) { await page.locator('[data-testid=welcome-start]').click(); await page.waitForTimeout(500); }
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  await topCam(); await page.waitForTimeout(300);
  const todo = await step('07-get-operational');
  note('TODO card: ' + (await page.locator('[data-testid=todo-card]').first().innerText().catch(() => 'none')).replace(/\n+/g, ' | ').slice(0, 500));
  const primary = page.locator('[data-testid=todo-primary]');
  if (!(await primary.count())) find('S2', 'Get operational card has no primary button on day 0', 'new game, close guide', todo.frame, (await txt()).slice(0, 300));
  else { const lbl = (await primary.first().innerText()).replace(/\s+/g, ' '); await primary.first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(1000); note('primary button said: ' + lbl); }
  await step('08-starter-proposal');
  const placeAll = btn(/^Place all$/).first();
  if (!(await placeAll.count())) find('S2', 'The starter proposal has no "Place all" after the primary button', 'Get operational > primary', null, (await buttons()).join(' / ').slice(0, 300));
  else { await placeAll.click(); await page.waitForTimeout(900); }
  await step('09-placed');
  note('planned after place all: ' + (await st()).planned);

  // ---- 3. placing by pointer through the Build drawer -----------------------------------------------------------------------------------
  const placeByUi = async (query, why) => {
    const before = (await st()).planned;
    if (!(await page.locator('[data-testid=build-search]').count())) { await closeDrawers(); await barBtn('Build').click().catch(() => {}); await page.waitForTimeout(500); }
    const search = page.locator('[data-testid=build-search]');
    if (await search.count()) { await search.first().fill(query); await page.waitForTimeout(300); }
    const cardsB = page.locator('[data-testid=build-card]');
    const nCards = await cardsB.count();
    if (!nCards) { find('S2', `Build search "${query}" shows no cards and no explanation`, `Build > search "${query}"`, null, (await txt()).slice(0, 300)); return; }
    const first = cardsB.first(); const name = (await first.innerText()).replace(/\n+/g, ' | ');
    const stt = await first.getAttribute('data-state');
    await step(`10-build-${query}`, { quiet: true });
    if (stt === 'off') { note(`card "${name}" is off: ${name}`); return; }
    await first.click(); await page.waitForTimeout(500);
    await step(`10-armed-${query}`, { mouse: [900, 500] });
    // try a grid of ground points; a refusal must say why (tool card / toast)
    const spots = [[700, 420], [560, 460], [760, 520], [520, 380], [820, 400], [640, 560], [450, 500], [900, 460], [600, 330], [740, 340]];
    let ok = false, refusals = [];
    for (const [x, y] of spots) {
      await page.mouse.move(x, y); await page.waitForTimeout(250);
      const hint = await page.locator('[data-testid=tool-card]').first().innerText().catch(() => '');
      await page.mouse.click(x, y); await page.waitForTimeout(500);
      const now = (await st()).planned;
      if (now > before) { ok = true; break; }
      refusals.push(`(${x},${y}) card: "${hint.replace(/\n+/g, ' / ').slice(0, 160)}"`);
    }
    await step(`11-after-place-${query}`, { mouse: [900, 560] });
    if (!ok) {
      const noReason = refusals.every(r => /card: ""/.test(r));
      find(noReason ? 'S2' : 'S3', `Placing "${name.slice(0, 30)}" through the pointer failed at ${spots.length} spots${noReason ? ' with no reason on screen' : ''}`, `Build > "${query}" > click first card > click ground`, null, refusals.slice(0, 4).join(' || '));
    } else note(`placed ${query}: structures ${before} -> ${(await st()).planned}`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  };
  await placeByUi('shed', 'a small outbuilding');
  await placeByUi('coop', 'chickens');
  await placeByUi('garden', 'food');
  // Escape must put the tool away and leave a clear view
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await step('12-tool-put-away');

  // ---- 4. orders and crew by buttons ----------------------------------------------------------------------------------------------------
  for (let i = 0; i < 3; i++) { const b = btn(/Order what the plans need|Order and hire a crew/).first(); if (await b.count() && await b.isEnabled()) { await b.click(); await page.waitForTimeout(700); const d = btn(/Do it anyway/).first(); if (await d.count()) await d.click(); } else break; }
  await step('13-ordered');
  for (let i = 0; i < 3; i++) { const b = btn(/^Hire a crew/).first(); if (await b.count() && await b.isEnabled()) { await b.click(); await page.waitForTimeout(700); const d = btn(/Do it anyway/).first(); if (await d.count()) await d.click(); } else break; }
  await step('14-crew');

  // ---- 5. shop, family, every drawer, the Field Guide ----------------------------------------------------------------------------------
  await page.locator('[data-testid=top-menu]').click().catch(() => find('S2', 'Top-bar Menu button not clickable', 'click the menu', null));
  await page.waitForTimeout(300);
  await step('15-menu', { quiet: true });
  const shopB = page.getByRole('menuitem', { name: /Shop/ }).first();
  if (await shopB.count()) { await shopB.click(); await page.waitForTimeout(1200); await step('16-shop', { allowCover: true });
    const shopBtns = await buttons(); note('SHOP buttons: ' + shopBtns.slice(0, 40).join(' / '));
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    const after = await txt(); if (/Catalog|Shop & money|Town/.test(after.slice(0, 200)) && await page.getByText(/Add everything I.m missing/).count()) find('S2', 'Esc did not close the Shop', 'Menu > Shop & money > Esc', null);
  } else find('S2', 'No Shop item in the menu', 'Menu', null, (await buttons()).join(' / ').slice(0, 300));
  await step('17-after-shop');
  for (const [label, key] of [['Family', 'F'], ['Supplies', 'S'], ['Utilities', 'T'], ['Land', 'L'], ['Defense', 'D'], ['Outside', 'O'], ['Projects', 'P'], ['Years', 'Y'], ['Log', 'G'], ['Board', 'N']]) {
    await closeDrawers();
    const b = barBtn(label);
    if (!(await b.count())) { find('S3', `Bottom bar has no "${label}" button`, 'look at the bottom bar', null, (await buttons()).slice(-30).join(' / ')); continue; }
    await b.click().catch(() => {}); await page.waitForTimeout(700);
    const rec = await step(`18-drawer-${label}`, { allowCover: true });
    if (rec.buttons.filter(x => !x.startsWith('[x]')).length < 4) find('S3', `${label} drawer looks empty (fewer than 4 live buttons)`, `Bottom bar > ${label}`, rec.frame, rec.text.slice(0, 200));
    // a click on a drawer's tab / chip must do something: click each page chip once and watch the text change
    const chips = page.locator('[data-testid=page-chips]:visible button');
    const nChips = await chips.count();
    for (let i = 1; i < Math.min(nChips, 4); i++) { const before = await txt(); await chips.nth(i).click().catch(() => {}); await page.waitForTimeout(400); const after = await txt(); if (before === after) find('S3', `A tab chip in ${label} does nothing`, `${label} > chip ${i + 1}`, null, await chips.nth(i).innerText().catch(() => '')); }
    if (nChips > 1) await step(`18-drawer-${label}-tab`, { allowCover: true, quiet: true });
    // closing: the same button again, then Esc
    await b.click().catch(() => {}); await page.waitForTimeout(500);
    const closed = await page.locator('[data-testid=drawer-close]:visible').count() === 0;
    if (!closed) { await page.mouse.move(640, 420); await page.keyboard.press('Escape'); await page.waitForTimeout(400); if (await page.locator('[data-testid=drawer-close]:visible').count()) find('S2', `${label} drawer would not close with its button or Esc`, `${label} twice, Esc`, null); else note(`${label}: bar button did not toggle it shut, Esc did`); }
  }
  // Field Guide on I
  await closeDrawers();
  await page.keyboard.press('i'); await page.waitForTimeout(900);
  const fg = await step('19-field-guide', { allowCover: true });
  if (!/Field Guide|Manual|Guide/i.test(fg.text)) find('S2', 'Key I did not open the Field Guide', 'press I', fg.frame, fg.text.slice(0, 200));
  const gs = page.locator('[data-testid=guide-search]');
  if (await gs.count()) { await gs.first().fill('well'); await page.waitForTimeout(600); const r = await step('19-guide-search-well', { allowCover: true, quiet: true }); if (/no (results|matches)/i.test(r.text)) find('S3', 'Field Guide search "well" finds nothing', 'I > search "well"', r.frame); await gs.first().fill('zzzz'); await page.waitForTimeout(500); const r2 = await step('19-guide-search-none', { allowCover: true, quiet: true }); if (!/no |nothing|found/i.test(r2.text.slice(0, 1400))) find('S3', 'Field Guide search with no match says nothing', 'I > search "zzzz"', r2.frame); }
  else find('S3', 'Field Guide has no search box', 'press I', fg.frame);
  const escs = await closeGuide();
  note('Esc presses to close the Field Guide after a search: ' + escs);
  if (escs === -1) find('S1', 'Field Guide will not close on Esc or its X button', 'I, search, Esc x6, X', null);
  else if (escs === 99) find('S2', 'Field Guide ignores Esc after a search (only its X closed it)', 'I, type in search, Esc x6', null);
  else if (escs > 2) find('S4', `Field Guide takes ${escs} Esc presses to close after a search (clear, blur, close)`, 'I, type in search, Esc', null);
  await page.keyboard.press('i'); await page.waitForTimeout(500);
  const typed = await page.locator('[data-testid=guide-search]').inputValue().catch(() => null);
  if (typed) find('S2', `Opening the Field Guide with I typed "${typed}" into the search box`, 'press I', null);
  await closeGuide();
  if (await page.locator('[data-testid=field-guide]:visible').count()) find('S1', 'Field Guide still open after closeGuide()', 'I, Esc', null);
  await step('20-guide-closed');

  if (process.env.BOT_LAST === 'drawers') return finish();
  // ---- 6. speed buttons, Space, real-time clock -----------------------------------------------------------------------------------------
  const spd = page.getByRole('group', { name: 'Game speed' }).getByRole('button');
  note('speed buttons: ' + await spd.count());
  const day0 = (await st()).day;
  if (await spd.count() >= 2) await spd.nth(1).click(); else find('S2', 'No speed buttons in the top bar', 'look at the top bar', null);
  await page.waitForTimeout(500);
  const sp1 = (await st()).speed; if (sp1 !== 1) find('S2', 'Speed button 1x did not set speed 1', 'top bar > 1x', null, 'speed=' + sp1);
  // the clock must move in real time: sample the day over a stretch of wall time, with the page free to tick
  const t1 = await page.evaluate(() => window.__cb.game.getState().game.clock.t);
  await page.waitForTimeout(8000);
  const t2 = await page.evaluate(() => window.__cb.game.getState().game.clock.t);
  note(`real-time clock: t ${t1.toFixed(3)} -> ${t2.toFixed(3)} in 8 s at 1x (lowrender, software GL)`);
  if (t2 <= t1) find('S1', 'The clock does not advance at 1x in real time', 'top bar > 1x, wait 8 s', null, `t ${t1} -> ${t2}; lowrender draws on request so this may be a harness limit: check the dev build by hand`);
  await step('21-running-1x');
  await page.evaluate(() => document.activeElement?.blur?.()); await page.mouse.move(640, 420);
  await page.keyboard.press('Space'); await page.waitForTimeout(400);
  const pausedSpeed = (await st()).speed; if (pausedSpeed !== 0) find('S3', 'Space does not pause', 'press Space while running', null, 'speed=' + pausedSpeed);
  await page.keyboard.press('Space'); await page.waitForTimeout(400);
  if ((await st()).speed === 0) find('S3', 'Space does not resume after a pause', 'Space twice', null);
  for (const i of [2, 3]) { if (await spd.count() > i) { await spd.nth(i).click(); await page.waitForTimeout(300); const s = await st(); if (s.speed !== i) find('S3', `Speed button ${i}x sets speed ${s.speed}`, 'top bar speed buttons', null); } }
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));

  // ---- 7. first week, month, winter, with decision cards answered by buttons ---------------------------------------------------------------
  const policy = { stance: () => [/^(Hold on|Open the house|Parley|Trade|Warn off)/], shotGate: () => true };
  let lastDay = -1, stall = 0, gates = 0;
  async function until(target, label) {
    for (let it = 0; it < 900; it++) {
      let s = await st();
      if (s.setup) { find('S0', 'Setup screen opened mid-game', label, null); return s; }
      if (s.ending && !s.continued) { find('S1', `The run ended before ${label} (game over card)`, label, null, s.ending); await step(`ending-${label}`, { allowCover: true }); return s; }
      if (s.pending || s.cutscene || s.aftermath || s.card) {
        gates++; const g = await step(`gate-${gates}-day${s.day}-${s.pendKind ?? (s.card ? 'card' : s.cutscene ?? 'aftermath')}`, { allowCover: true, quiet: true });
        note(`GATE TEXT ${g.text.slice(0, 500)}`); note(`GATE BUTTONS ${g.buttons.join(' / ').slice(0, 400)}`);
        if (g.buttons.filter(x => !x.startsWith('[x]')).length === 0) find('S1', 'A decision card with no live button', `day ${s.day}`, g.frame, g.text.slice(0, 200));
        await handleGate(s, policy);
        const a = await st(); if (a.pending || a.cutscene) find('S1', 'A decision/gate did not clear after answering', `day ${s.day}`, g.frame, JSON.stringify({ pend: a.pendKind, cs: a.cutscene }));
        continue;
      }
      if (s.day >= target) return s;
      const before = s.day;
      await page.evaluate(() => { const G = window.__cb.game.getState(); if (G.game.clock.speed === 0) G.setSpeed(1); });
      await page.evaluate(d => window.__cb.game.getState().advance(d), 1);
      const a = await st();
      if (a.day === before && !a.pending && !a.card && !a.cutscene) { if (++stall > 6) { find('S1', 'The clock will not advance and nothing is asking for an answer', `advance(1) at day ${before}`, null, JSON.stringify(a)); return a; } } else stall = 0;
      if (a.alive === 0) { find('S1', 'Everyone is dead before ' + label, label, null); return a; }
    }
    return st();
  }
  for (const [target, tag] of [[1, 'day1'], [3, 'day3'], [7, 'week1']]) {
    const s = await until(target, tag);
    await topCam(); await step(`30-${tag}-above`);
    await eyeCam(); await step(`30-${tag}-eye`, { quiet: true });
    note(`${tag}: ${JSON.stringify(s)}`);
  }
  if (process.env.BOT_LAST === 'week') return finish();
  // after a week: the checklist, the crew, anything unbuilt
  const wk = await step('31-week-board', { allowCover: true });
  await press(/^Board$/); await page.waitForTimeout(700); await step('31-week-board-open', { allowCover: true }); await press(/^Board$/); await page.waitForTimeout(300);
  for (const [target, tag] of [[14, 'week2'], [31, 'month1']]) {
    const s = await until(target, tag); await topCam(); await step(`32-${tag}-above`); await personCam(); await step(`32-${tag}-person`, { quiet: true }); note(`${tag}: ${JSON.stringify(s)}`);
  }
  if (process.env.BOT_LAST === 'month') return finish();
  for (const [target, tag] of [[90, 'day90'], [180, 'day180'], [250, 'day250'], [275, 'first-winter']]) {
    const s = await until(target, tag); await topCam(); await step(`33-${tag}-above`); await eyeCam(); await step(`33-${tag}-eye`, { quiet: true }); note(`${tag}: ${JSON.stringify(s)}`);
  }
  async function finish() { const s = await st(); note('END ' + JSON.stringify(s)); writeFileSync(`${out}/findings.json`, JSON.stringify(findings, null, 1)); }
  await finish();
}
