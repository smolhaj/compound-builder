/** Review 2: the wizard by hand at 1280 and 1920, including a poor lot (cash after land under $50k) to see the warning. */
export async function play(A) {
  const { page, shot, note, frameCamp, out, port, st } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  for (const [w, h] of [[1280, 800], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`http://localhost:${port}/?new&lowrender`); await page.getByText('1. Region').waitFor();
    await page.evaluate(() => { try { localStorage.clear(); } catch {} });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/w${w}-1-region.png` });
    await page.getByRole('button', { name: /Pacific Northwest/ }).first().click(); await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/w${w}-2-land.png` });
    const cards = page.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ });
    const nc = await cards.count(); let bl = 1e18, pi = 0;
    for (let i = 0; i < nc; i++) { const t = await cards.nth(i).innerText(); const m = t.match(/Leaves \$([\d,]+)/); const v = m ? Number(m[1].replace(/,/g, '')) : 1e18; if (v < bl) { bl = v; pi = i; } }
    note(`${w}: ${nc} listings, poorest leaves $${bl}`);
    await cards.nth(pi).scrollIntoViewIfNeeded(); await cards.nth(pi).click(); await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/w${w}-3-poor-lot.png` });
    note('LAND TEXT ' + (await txt()).slice(0, 1500));
    await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/w${w}-4-family.png` });
    note('FAMILY TEXT ' + (await txt()).slice(0, 1800));
    await page.evaluate(() => { for (const el of document.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 40 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(300); await page.screenshot({ path: `${out}/w${w}-5-family-bottom.png` });
    await page.getByRole('button', { name: 'Standard', exact: true }).click().catch(() => {});
    await page.getByRole('button', { name: 'Buy it and start' }).click();
    await page.waitForFunction(() => !window.__cb.game.getState().setupOpen, null, { timeout: 60000 });
    await page.evaluate(() => window.__cb.game.getState().setSpeed(0)); await page.waitForTimeout(800);
    note('START ' + JSON.stringify(await st()).slice(0, 200));
    await frameCamp(); await shot(`start-poor-${w}`); note('START TEXT ' + (await txt()).slice(0, 700));
  }
}
