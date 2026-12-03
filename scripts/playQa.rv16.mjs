/** Review 2: does a milestone card cover an open panel? Open Family, push a milestone, shoot; close the panel, shoot; at 1280 and 1920. */
export async function play(A) {
  const { page, shot, note, wizard, click } = A;
  const txt = () => page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  for (const [w, h] of [[1280, 800], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await wizard({ region: 'Appalachia', difficulty: 'Standard', lotPick: 'first', mode: 'Surprise' });
    // leave the welcome tip up on purpose (the baseline saw it stay over later cards)
    await page.waitForTimeout(400); await shot(`ms-${w}-0-tip`);
    await page.getByRole('button', { name: /^Family/ }).last().click({ force: true }); await page.waitForTimeout(700);
    note(`${w} tip after opening Family: ` + /Tip \d of 3/.test(await txt()));
    await page.evaluate(async () => { const m = await import('/src/store/feelStore.ts'); m.useFeelStore.getState().pushCards([{ id: 'qa1', title: 'The first child born on the place', line: 'A child was born on this land.', points: 40, flash: [] }]); });
    await page.waitForTimeout(800); await shot(`ms-${w}-1-panel-open`);
    note(`${w} milestone while panel open: ` + /A MILESTONE|A milestone/i.test(await txt()));
    await page.keyboard.press('Escape'); await page.waitForTimeout(800); await shot(`ms-${w}-2-panel-closed`);
    note(`${w} milestone after close: ` + /A MILESTONE|A milestone/i.test(await txt()));
    await click(/^OK$/); await page.waitForTimeout(300);
  }
}
