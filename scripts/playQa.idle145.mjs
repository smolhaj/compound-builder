/**
 * The What-to-do card on advanced saves (idle 145): loads the saves scripts/longCard.test.ts dumped (DUMP=...), and frames the card.
 *   SAVES=/tmp/a.json,/tmp/b.json flock /tmp/cb.lock node scripts/playQa.mjs idle145 <outDir> [port]
 */
import { readFileSync } from 'node:fs';
export async function play(A) {
  const { page, shot, note, wizard, frameCamp } = A;
  await wizard({ region: 'Appalachia', difficulty: 'Standard', lotPick: 'first' });
  for (let i = 0; i < 4; i++) { const nx = page.locator('[data-testid=welcome-next], [data-testid=welcome-skip]'); if (!(await nx.count())) break; await nx.first().click(); await page.waitForTimeout(300); }
  for (const f of (process.env.SAVES ?? '').split(',').filter(Boolean)) {
    const [file, set] = f.split('@'), g = JSON.parse(readFileSync(file, 'utf8'));
    await page.evaluate(([game, how]) => {
      const p = game.people.findIndex(x => !x.kid && !x.elder && x.age < 60 && game.personState.find(y => y.id === x.id)?.needs.died == null), day = Math.floor(game.clock.t);
      if (how === 'infected') { game.stock.meds = 0.2; game.stock.antibiotics = 0; game.personState[p].needs.hurt = [{ what: 'cut (infected)', sev: 30, med: { kind: 'infection', day: day - 9, care: 'no antibiotics left' } }]; }
      if (how === 'held') { game.stock.meds = 0.2; game.stock.antibiotics = 2; game.medical.policy = 'serious'; game.personState[p].needs.hurt = [{ what: 'cut (infected)', sev: 30, med: { kind: 'infection', day: day - 9, care: 'waiting: saved for worse cases' } }]; }
      if (how === 'crowded') { const kid = game.people.length; for (let i = 0; i < 4; i++) { const id = `x${i}`, src = game.people[p], ps = structuredClone(game.personState[p]); game.people.push({ ...structuredClone(src), id, first: ['Ora', 'Ned', 'Vera', 'Cal'][i] }); ps.id = id; ps.needs.hurt = []; game.personState.push(ps); } void kid; }
      game.gate.pending = null; game.gate.card = null;
      window.__cb.game.setState({ game }); window.__cb.game.getState().setSpeed(0);
    }, [g, set ?? '']);
    await page.waitForTimeout(2500); await page.keyboard.press('Escape'); await frameCamp(); await page.mouse.move(700, 420); await page.waitForTimeout(600);
    const tag = file.split('/').pop().replace('.json', '') + (set ? `-${set}` : '');
    note(`CARD ${tag} ` + await page.evaluate(() => document.querySelector('[data-testid="todo-card"]')?.innerText.replace(/\n+/g, ' | ') ?? null));
    await shot(tag);
  }
}
