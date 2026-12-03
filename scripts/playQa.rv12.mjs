/** Review 2: the dome build card on a rich start, at 1280 and 1920. */
export async function play(A) {
  const { page, shot, note, wizard } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  for (const [w, h] of [[1280, 800], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await wizard({ region: 'Mountain West', difficulty: 'Standard', lotPick: 'first', mode: 'Free build', extra: {} });
    for (let i = 0; i < 3; i++) { const nx = page.locator('[data-testid=welcome-next]'); if (!(await nx.count())) break; await nx.click(); await page.waitForTimeout(250); }
    await page.getByRole('button', { name: /^Start$/ }).click().catch(() => {});
    await page.evaluate(() => { window.__cb.game.getState().money(d => { d.money = 25_000_000; return null; }); });
    await page.getByRole('button', { name: /^Build/ }).first().click().catch(() => {}); await page.waitForTimeout(500);
    const sb = page.getByPlaceholder(/Search/).first(); if (await sb.count()) { await sb.fill('dome'); await page.waitForTimeout(600); }
    await shot(`dome-search-${w}`); note('DOME SEARCH ' + (await txt()).slice(-700));
    const card = page.getByText(/geodesic|Geodesic/).first(); if (await card.count()) { await card.click({ force: true }).catch(() => {}); await page.waitForTimeout(800); await shot(`dome-card-${w}`); note('DOME CARD ' + (await txt()).slice(-900)); }
  }
}
