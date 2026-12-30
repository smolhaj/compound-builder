/** Supply 179: the opening card of a place that comes with a drilled well and no power (the well is said once). Run like supply179. */
export async function play(A) {
  const { page, note, shot, wizard, click } = A, wait = ms => page.waitForTimeout(ms), E = process.env;
  await wizard({ region: E.REGION ?? 'Great Plains', difficulty: 'Standard', lotPick: Number(E.LOT ?? 1), mode: 'Scenario', scenario: { kind: 'grid_down', peace: '18 months' }, extra: {} });
  await page.waitForFunction(() => window.__cb?.world?.camp); page.setDefaultTimeout(8000);
  for (let i = 0; i < 6; i++) { const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]'); if (!(await nx.count())) break; await nx.first().click().catch(() => {}); await wait(250); }
  await click(/^Start( the clock)?$/); await page.evaluate(() => window.__cb.game.getState().setSpeed(0)); await wait(500);
  const card = () => page.evaluate(() => document.querySelector('[data-testid=todo-card]')?.innerText.replace(/\n+/g, ' / '));
  note('OPEN ' + await card()); await shot('open');
  await page.evaluate(() => { const G = window.__cb.game, g = structuredClone(G.getState().game), m = g.site.home; g.utilities.grid = false; g.utilities.lit = [];
    const add = (id, kind, dx) => { if (!g.structures.some(s => s.kind === kind)) g.structures.push({ id, kind, x: (m.x0 + m.x1) / 2 + dx, z: (m.z0 + m.z1) / 2, rot: 0, stage: 9, done: 0, supplied: true, finishedAt: 0 }); };
    add('qh', 'farmhouse', 0); add('qw', 'well_drilled', 6); const hid = g.structures.find(s => s.kind === 'farmhouse').id; g.utilities.fittings = ['wire', 'plumb'].map(kind => ({ building: hid, kind, done: 1, hours: 1, supplied: true, finishedAt: 0 })); g.structures = g.structures.filter(s => !/solar|generator|battery/.test(s.kind)); G.setState({ game: g }); });
  await wait(900); note('WELL ' + await card()); await shot('well');
}
