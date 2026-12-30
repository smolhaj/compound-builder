/**
 * Defense pays (docs/DECISIONS.md "Defense payoff"): the same family and stores behind five defense tiers, fought on the same seeds. More defense never
 * lowers the family's chance of keeping the house, each step up is worth a visible gap, the full fortress still falls to an overwhelming crew, Hardcore is
 * harsher than Standard and Standard than Cozy, and a bare lot is still survivable.
 */
import { LONG_TEST_MS } from '../testTime';
import { describe, expect, it } from 'vitest';
import { TIER_CREWS, TIER_NAMES, tierGame, familyDeaths, type Tier } from './defenseTierKit';
import { planBattle } from './battle';
import type { Difficulty } from './difficulty';

const SEEDS = 24;
/** The ladder reads steps of 8 points, and 24 seeds a crew put 5 points of luck on every step; 160 put 2 (the bounds are the same). */
const LADDER_SEEDS = 160;
const SCALE: Record<Difficulty, number> = { cozy: 0.7, standard: 1, hardcore: 1.3 };
interface Row { kept: number; held: number; dead: number; n: number }
const cache = new Map<string, Row>();
export function run(diff: Difficulty, tier: Tier, crews: readonly string[], seeds = SEEDS): Row {
  const key = `${diff}|${tier}|${crews.join()}|${seeds}`;
  const hit = cache.get(key); if (hit) return hit;
  const row: Row = { kept: 0, held: 0, dead: 0, n: 0 };
  for (const cn of crews) for (let i = 0; i < seeds; i++) {
    const g = tierGame(1 + (i % 8), diff, tier), c = TIER_CREWS[cn];
    const b = planBattle(g, Math.round(c.n * SCALE[diff]), 100 + i, c.o);
    row.n++; if (b.result !== 'overrun') row.kept++; if (b.result === 'repelled' || b.result === 'fled') row.held++; row.dead += familyDeaths(g, b);
  }
  cache.set(key, row); return row;
}
export const STD = ['looters6', 'gang8', 'militia8', 'savage10'];
export const pct = (r: Row) => 100 * r.kept / r.n;

/** The ladder of one difficulty: 160 fights a crew on each of five tiers, a file each. */
export const ladderCase = (diff: Difficulty) => describe('defense payoff', () => {
  it(`${diff}: each tier up keeps the house more often, by a visible gap`, () => {
    const p = TIER_NAMES.map(t => pct(run(diff, t, STD, LADDER_SEEDS)));
    for (let i = 1; i < p.length; i++) expect(p[i], `${TIER_NAMES[i]} vs ${TIER_NAMES[i - 1]} (${p.map(x => x.toFixed(0)).join(', ')})`).toBeGreaterThanOrEqual(p[i - 1] + 8);
    expect(p[4] - p[0]).toBeGreaterThanOrEqual(45);
  }, LONG_TEST_MS);
  });
