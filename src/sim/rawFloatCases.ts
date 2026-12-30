/** The scan of rawFloats*.test.ts: three years in one region, and every raw float the log and the ticker said. Each region is run once, in one of three shard files. */
import { expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { newGame, type GameState } from './state';
import { step } from './engine';
import { REGION_IDS } from './regions';
import { planStructure } from './construction';
import { adoptDog } from './pets';

/** A raw float in player-facing text ("0.7967046720730114 L") is a bug: scan what the sim says over a few years. */
const RAW = /\d+\.\d{3,}/;
export const SHARDS = 3;

function offendersIn(i: number): string[] {
  const region = REGION_IDS[i], offenders = new Set<string>();
  let g: GameState = newGame(20 + i);
  g.site = { ...g.site, region };
  g.money = 400000;
  for (const [k, x, z] of [['cottage', 10, 10], ['solar_array', 14, 10], ['battery_shed', 18, 10], ['generator_shed', 22, 10], ['chicken_coop', 10, 16], ['garden', 14, 16]] as const) { const st = planStructure(g, k, x, z, 0); st.stage = 99; st.finishedAt = 0; }
  g.stock.fuel = 3.3; g.stock.firewood = 2.5; g.stock.staples = 3.7;
  adoptDog(g, { ageYears: 2 }); adoptDog(g, { puppy: true });
  for (let y = 0; y < 3 * 24; y++) {
    g = step(g, 15);
    for (const e of g.log) if (RAW.test(e.text)) offenders.add(`${region}: ${e.text}`);
    for (const n of g.disaster.news) if (RAW.test(n.text)) offenders.add(`news ${region}: ${n.text}`);
  }
  return [...offenders];
}

/** One test per region of this shard. */
export function rawFloatShard(shard: number): void {
  REGION_IDS.forEach((region, i) => {
    if (i % SHARDS !== shard) return;
    it(`over three years in ${region}, with buildings, dogs, power and stock in play`, { timeout: LONG_TEST_MS }, () => { expect(offendersIn(i).slice(0, 12)).toEqual([]); });
  });
}
