/** Review 2: look for a lot that leaves under $50k (the wizard's cash-after-land warning) and shoot it in the browser at 1280 and 1920. */
export async function play(A) {
  const { page, note, out, port } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  const regions = (process.env.REGIONS || 'New England,Pacific Northwest,Mountain West,Great Plains,Upper Midwest,Texas Hill Country,Desert Southwest,Appalachia,Ozarks,Rust Belt').split(',');
  let found = false;
  for (const w of [1280, 1920]) {
    await page.setViewportSize({ width: w, height: w === 1920 ? 1080 : 800 });
    found = false;
    for (const region of regions) {
      if (found) break;
      for (let attempt = 0; attempt < 2 && !found; attempt++) {
        await page.goto(`http://localhost:${port}/?new&lowrender`); await page.getByText('1. Region').waitFor();
        await page.evaluate(() => { try { localStorage.clear(); } catch {} });
        await page.getByRole('button', { name: new RegExp(region) }).first().click(); await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(400);
        await page.getByRole('button', { name: /Weekend getaway/ }).first().click().catch(() => {});
        await page.waitForTimeout(300);
        const cards = page.locator('button', { hasText: /acres/ }).filter({ hasText: /Leaves \$/ });
        const nc = await cards.count(); const vals = [];
        for (let i = 0; i < nc; i++) { const t = await cards.nth(i).innerText(); const m = t.match(/Leaves \$([\d,]+)/); vals.push(m ? Number(m[1].replace(/,/g, '')) : 1e18); }
        note(`${w} ${region} #${attempt}: leaves ${vals.join(', ')}`);
        const pi = vals.indexOf(Math.min(...vals));
        if (pi >= 0 && vals[pi] < 50000) {
          await cards.nth(pi).scrollIntoViewIfNeeded(); await cards.nth(pi).click(); await page.waitForTimeout(600);
          await page.screenshot({ path: `${out}/lowcash-${w}-land.png` });
          note('LOW CASH LAND ' + (await txt()).slice(-700));
          await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(600);
          await page.screenshot({ path: `${out}/lowcash-${w}-family.png` });
          note('LOW CASH FAMILY ' + (await txt()).slice(-900));
          await page.evaluate(() => { for (const el of document.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 40 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = el.scrollHeight; });
          await page.waitForTimeout(300); await page.screenshot({ path: `${out}/lowcash-${w}-family-bottom.png` });
          found = true;
        }
      }
    }
    note(`${w} found low-cash lot: ${found}`);
  }
}
