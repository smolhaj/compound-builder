/**
 * The first month by buttons only (docs/review/PLAY_FINDINGS.md, early-game session): a new Standard game, "Lay out a starter compound",
 * Place all, order what the plans need, hire the crew, then frames at day 0, after the orders, day 3, 10 and 31 with the card text in notes.txt.
 *   REGION=Appalachia flock /tmp/cb.lock node scripts/playQa.mjs firstmonth <outDir> [port]
 * (REGION is a region name on the wizard's first step: Appalachia, Mountain West; LIFESTYLE is a lifestyle tile on the land step, LOT is the wizard's lotPick, default 'bare': a lot with no house standing.) Reads the card for the ETA line, the Snooze links and
 * the chips-vs-summary count, and writes ISSUE lines when they disagree.
 */
export async function play(A) {
  const { page, st, shot, note, issue, wizard, run, click, frameCamp, scanText } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const card = () => page.evaluate(() => {
    const q = id => document.querySelector(`[data-testid="${id}"]`)?.innerText.replace(/\n+/g, ' | ') ?? null;
    return { card: q('todo-card'), eta: q('home-eta'), progress: q('todo-progress'), chips: q('build-ops'), snooze: document.querySelectorAll('[data-testid="todo-snooze"]').length, fix: !!document.querySelector('[data-testid="fix-basics"]') };
  });
  const audit = async tag => {
    const c = await card();
    note(`CARD ${tag}: ` + JSON.stringify(c));
    const chips = c.chips?.match(/Operational (\d+)\/(\d+)/), prog = c.progress?.match(/Get operational: (\d+) of (\d+) done/);
    if (chips && prog && (chips[1] !== prog[1] || chips[2] !== prog[2])) issue(`${tag}: chips ${chips[1]}/${chips[2]} but summary ${prog[1]} of ${prog[2]}`);
    const t = await txt();
    if (/Could not hire them/.test(t)) issue(`${tag}: "Could not hire them" is on screen`);
    const m = t.match(/stuck[^|]{0,40}?([\d,]{4,}) days/i);
    if (m) issue(`${tag}: absurd stuck days "${m[0]}"`);
  };
  await wizard({ region: process.env.REGION || undefined, difficulty: process.env.DIFF || 'Standard', lotPick: process.env.LOT || 'bare', extra: process.env.LIFESTYLE ? { lifestyle: process.env.LIFESTYLE } : undefined });
  // the lots the wizard offers mostly come with an old house; the playtest's bare-lot opening ("No roof yet") is one without. BARE=1 takes the house, barn, well and septic off the lot.
  if (process.env.BARE !== '0') await page.evaluate(() => { const gs = window.__cb.game, g = structuredClone(gs.getState().game); g.structures = g.structures.filter(s => !s.pre); for (const k of ['house', 'barn', 'well', 'septic']) delete g.site.improvements[k]; gs.setState({ game: g }); });
  await frameCamp(); await page.waitForTimeout(500);
  await shot('day0'); await audit('day0'); note('DAY0 ' + (await txt()).slice(0, 800));
  for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(300); }
  await click(/^Start$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0)); await page.mouse.move(640, 300);
  const primary = page.locator('[data-testid=todo-primary]');
  if (await primary.count()) { await primary.first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(900); }
  await click(/^Place all$/); await page.waitForTimeout(700); await page.mouse.move(640, 300);
  await shot('placed'); await audit('placed');
  // order what the plans need, by the card's own button when it offers one, else the Supplies panel
  for (let i = 0; i < 3; i++) { const b = page.getByRole('button', { name: /Order what the plans need|Order and hire a crew/ }); if (await b.count() && await b.first().isEnabled()) { await b.first().click(); await page.waitForTimeout(600); const d = page.getByRole('button', { name: /Do it anyway/ }); if (await d.count()) await d.first().click(); } else break; }
  await page.waitForTimeout(500); await shot('ordered'); await audit('ordered');
  for (let i = 0; i < 3; i++) { const b = page.getByRole('button', { name: /^Hire a crew/ }); if (await b.count() && await b.first().isEnabled()) { await b.first().click(); await page.waitForTimeout(600); const d = page.getByRole('button', { name: /Do it anyway/ }); if (await d.count()) await d.first().click(); } else break; }
  await page.waitForTimeout(400); await page.mouse.move(640, 300); await shot('hired'); await audit('hired');
  note('HIRED ' + (await txt()).slice(0, 700));
  const policy = { stance: () => [/^(Hold on|Open the house|Parley|Trade)/], shotGate: () => true };
  for (const target of [3, 10, 31]) {
    const s = await run({ until: x => x.day >= target, policy, step: 1, label: 'd' + target });
    await frameCamp(); await page.mouse.move(640, 300); await shot(`day${target}`); await scanText('day ' + target); await audit('day' + target);
    note(`DAY ${target}: ` + JSON.stringify(s)); note('TEXT ' + (await txt()).slice(0, 900));
    if (target === 10) {   // the snooze: press the first one the card offers and make sure the line goes
      const sn = page.locator('[data-testid=todo-snooze]');
      if (await sn.count()) { const before = await card(); await sn.first().click(); await page.waitForTimeout(500); await shot('day10-snoozed'); const after = await card(); note('SNOOZE ' + JSON.stringify({ before: before.card, after: after.card })); if (after.snooze >= before.snooze) issue('snooze did not remove the line'); }
      else note('no snooze link on the card at day 10 (nothing to snooze, or the nags are already covered)');
      const fb = page.locator('[data-testid=fix-basics]').first();
      if (await fb.count()) {   // one costed confirm, then everything it lists is done
        await fb.click(); await page.waitForTimeout(400); await shot('day10-fix-confirm');
        note('FIXCONFIRM ' + await page.locator('[data-testid=fix-basics-confirm]').first().innerText().then(x => x.replace(/\n+/g, ' | ')).catch(() => 'no confirm box'));
        const m0 = (await st()).money;
        await page.locator('[data-testid=fix-basics-go]').first().click(); await page.waitForTimeout(600); await shot('day10-fix-done');
        const m1 = (await st()).money; note(`FIXDONE money ${m0} -> ${m1}`); await audit('after-fix');
        if (m1 >= m0) issue('Fix the basics took no money');
      } else note('no Fix the basics button at day 10');
    }
  }
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  await click(/^Build/); await page.waitForTimeout(600); await shot('build-tab'); note('BUILD ' + (await txt()).slice(0, 700));
}
