/**
 * Neighbor roster frame: stage a real shelter card (made by requestShelter, saved to $CARD) at the gate and shoot the HUD.
 *   CARD=/tmp/.../card.json /tmp/cb.lock node scripts/playQa.mjs neighbors91 <outDir> [port]
 */
import { readFileSync } from 'node:fs';
export async function play(A) {
  const { page, shot, note, wizard, click } = A;
  await wizard({ region: 'Appalachia', difficulty: 'Cozy', lotPick: 'first', kin: 0 });
  for (let i = 0; i < 4; i++) { const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]'); if (!(await nx.count())) break; await nx.first().click(); await page.waitForTimeout(300); }
  await click(/^Start( the clock)?$/);
  const card = JSON.parse(readFileSync(process.env.CARD, 'utf8'));
  await page.evaluate(c => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.clock.speed = 0; g.gate.pending = c; return { game: g, cutscene: null }; }), card);
  await page.waitForTimeout(1200);
  await shot('neighbor-shelter-card'); note('CARD: ' + (await page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '))).slice(0, 900));
}
