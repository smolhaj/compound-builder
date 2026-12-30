/**
 * Words 175: a new game played by hand for its first two months, then on to year 3, for text that contradicts itself or asks for what the game does alone.
 * Every change of What to do now, every gate card and every page's text goes to the notes and to pages-<tag>.txt; the frames are 1280x800.
 *   QA_SEED=7 REGION=Appalachia LOT=2 flock /tmp/cb.lock timeout 900 node scripts/playQa.mjs words175 <outDir> [port]     (SKIP2=1 stops after two months)
 */
import { appendFileSync } from 'node:fs';
import { makeLint } from './qaLint.mjs';

export async function play(A) {
  const { page, st, note, shot, wizard, click, scanText, run, out } = A, E = process.env, lint = makeLint(page, note);
  const wait = ms => page.waitForTimeout(ms), T0 = Date.now(), left = () => Number(E.BUDGET ?? 840) - (Date.now() - T0) / 1000;
  const flat = t => t.replace(/\n+/g, ' | ');
  const text = sel => page.evaluate(s => [...document.querySelectorAll(s)].map(e => e.innerText).join('\n'), sel);
  const policy = { stance: c => (c.pendKind === 'gang' ? [/^Defend/, /^Hold on/] : [/^Trade/, /^Take them in/, /^Hold on/, /^Parley/, /^Warn off/, /^Defend/]) };
  const esc = async () => { for (let i = 0; i < 4 && await page.locator('[data-drawer]:visible').count(); i++) { await page.keyboard.press('Escape'); await wait(120); } };
  const advance = d => page.evaluate(n => window.__cb.game.getState().advance(n), d);
  const PAGES = [['b', 'build'], ['p', 'projects'], ['s', 'supplies'], ['t', 'utilities'], ['l', 'land'], ['f', 'family'], ['o', 'outside'], ['d', 'defense'], ['y', 'years'], ['n', 'board'], ['g', 'log']];
  /** Every page and sub page: its text to a file, the linter, and a frame of the named pages. */
  const sweep = async (tag, shots) => {
    for (let i = 0; i < 4 && await page.locator('[role=dialog]:visible').count(); i++) { await page.keyboard.press('Escape'); await wait(300); }   // (the day's paper covers the page tabs)
    await esc(); await shot(`${tag}-hud`);
    for (const [k, name] of PAGES) {
      await page.keyboard.press(k); await wait(350);
      const d = page.locator('[data-drawer]:visible');
      if (!(await d.count())) { note(`${tag}: no drawer for ${name}`); continue; }
      const tabs = d.first().locator('[data-testid^=page-chip-]'), n = Math.max(1, await tabs.count());
      for (let i = 0; i < n; i++) {
        let sub = '';
        if (n > 1) { sub = flat(await tabs.nth(i).innerText().catch(() => '')); await tabs.nth(i).click({ timeout: 2000 }).catch(() => {}); await wait(200); }
        if (name === 'family' && i === 0) { const rows = await d.first().locator('[data-testid^=person-][data-open="0"] button[aria-expanded]').all(); for (const b of rows.slice(0, 3)) await b.click({ timeout: 1000 }).catch(() => {}); }
        appendFileSync(`${out}/pages-${tag}.txt`, `\n===== ${name} / ${sub}\n${await d.first().innerText().catch(() => '')}\n`);
        await scanText(`${tag} ${name} ${sub}`); await lint(`${tag} ${name}/${sub}`);
        if (shots.includes(name)) await shot(`${tag}-${name}-${sub.replace(/\W+/g, '').slice(0, 12)}`);
      }
      await esc();
    }
  };

  await wizard({ region: E.REGION ?? 'Appalachia', difficulty: E.DIFF ?? 'Standard', lotPick: Number(E.LOT ?? 2), mode: 'Scenario', scenario: { kind: E.KIND ?? 'grid_down', peace: '18 months' }, extra: {} });
  await page.waitForFunction(() => window.__cb?.world?.camp); page.setDefaultTimeout(8000);
  for (let i = 0; i < 6; i++) {
    const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]');
    if (!(await nx.count())) break;
    note('WELCOME ' + flat(await text('[role=dialog]')).slice(0, 500)); await nx.first().click().catch(() => {}); await wait(250);
  }
  await click(/^Start( the clock)?$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  await sweep('d0', ['build', 'land', 'defense', 'family']);

  let was = '', cards = 0, dialogs = 0, logged = 0;
  const pressed = new Set();
  const cardNote = async s => {
    const c = flat(await text('[data-testid=todo-card]'));
    if (c === was) return;
    was = c; note(`d${s.day} $${s.money} CARD ${c}`);
    if (cards++ < 24) await shot(`card-d${s.day}-${cards}`);
  };
  const logs = async s => {
    const l = await page.evaluate(n => { const L = window.__cb.game.getState().game.log ?? []; return { n: L.length, fresh: L.slice(-Math.min(12, Math.max(0, L.length - n))).map(x => x.text) }; }, logged);
    logged = l.n; if (l.fresh.length) appendFileSync(`${out}/log.txt`, `d${s.day}: ${l.fresh.join('\n   ')}\n`);
  };
  /** One new button of the card, pressed once in the game. */
  const tapCard = async () => {
    for (const b of await page.locator('[data-testid=todo-primary], [data-testid=todo-act]').all()) {
      const l = flat(await b.innerText().catch(() => '')), key = l.replace(/[\d.,]+/g, '#');
      if (!l || pressed.has(key) || !(await b.isEnabled().catch(() => false))) continue;
      pressed.add(key); await b.click({ timeout: 2500 }).catch(() => {}); await wait(500);
      await click(/^Place all$/); await click(/Do it anyway/); await wait(400);
      const tool = await page.evaluate(() => window.__cb.game.getState().tool ?? null);
      if (tool && !/cable|pipe|road|path/.test(tool)) await A.stake([[tool, 8, 8]]).catch(() => {});
      note(`  PRESS "${l}" tool ${tool}; note ${flat(await text('[data-testid=todo-note], [data-testid*=toast], [role=status]')).slice(0, 400)}`);
      await page.evaluate(() => { window.__cb.tool.setKind(null); window.__cb.game.getState().setTool(null); });
      await page.locator('[data-testid=shop-close]').click({ timeout: 500 }).catch(() => {});
      await page.keyboard.press('Escape'); await esc();
      return;
    }
  };
  const step = async (days, max) => {
    const end = (await st()).day + max;
    for (let i = 0; i < 900 && left() > 130; i++) {
      let s = await st();
      if (s.ending && !s.continued) { note(`d${s.day} ENDING ${flat(await text('[role=dialog]')).slice(0, 900)}`); await shot(`ending-d${s.day}`); await click(/^Keep playing/); await wait(600); s = await st(); }
      if (s.day >= end || (s.ending && !s.continued)) break;
      if (s.pending || s.card || s.cutscene || s.aftermath) {
        note(`d${s.day} DIALOG ${s.pendKind ?? ''} ${flat(await text('[role=dialog]')).slice(0, 1400)}`);
        if (dialogs++ < 12) await shot(`dialog-d${s.day}-${dialogs}`);
        await run({ until: () => true, policy, step: 0.02, maxIter: 1 });
        continue;
      }
      await cardNote(s); await logs(s); await tapCard(); await advance(days);
    }
  };
  await step(1, 14);
  await page.keyboard.press('p'); await wait(300); await click(/Order what the plans need/); await click(/Do it anyway/); await shot('projects-d14'); await esc();
  await step(1, 48); await sweep('d60', ['projects', 'supplies', 'utilities', 'family', 'defense', 'board']);
  if (!E.SKIP2) { await step(6, Number(E.JUMP ?? 690)); await sweep('y3', ['projects', 'supplies', 'utilities', 'family', 'outside', 'defense', 'years', 'board']); }
  note('END ' + JSON.stringify(await st()));
}
