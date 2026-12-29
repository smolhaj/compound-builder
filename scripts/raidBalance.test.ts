/**
 * Raid balance report (off by default): win / breach / overrun rates of the battle sim on the farmhouse holdouts, by difficulty and crew.
 *   RAID_BALANCE=40 [RAID_LAYERS=1] [RAID_DIFFS=standard] RAID_BALANCE_OUT=/path/out.json npx vitest run scripts/raidBalance.test.ts
 *   RAID_AT=camp puts the farmhouse at the place's own camp, on the real drive, with a gate in every wall where the drive crosses it (a different lot, facing and
 *   shape of road for each seed); without it the house stands on bare ground off the drive and the walls have no gate.
 *   RAID_GATES=1|2 (with RAID_AT=camp): only corner lots, with one gate, or with the second gate standing on the side road and every wall gated where that drive crosses it.
 *   RAID_LOTS=80: how many of them (16 by default; a lot's own ground is worth 10 to 20 points either way, so read few points off many lots).
 *   RAID_HALF=26: half the side of the wall (15 by default).
 *   RAID_KIT (with RAID_AT=camp): nogate = the wall runs on across the drive; gatetower = the tower stands just inside the drive's gate; bollards = every gate has its set of bollards;
 *   sidetower = bollards, and with RAID_GATES=2 the tower of a tower site stands just inside the second gate.
 */
import { describe, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { newGame, type GameState } from '../src/sim/state';
import { planRun, type PerimeterKind } from '../src/sim/perimeter';
import { autoRoadGates, crossings } from '../src/sim/roadGate';
import { parcelFor, roadPlanOf } from '../src/sim/roadState';
import { pickCamp } from '../src/game/parcel/campSpot';
import { secondGateOptions, suggestedSide, surveyRound } from '../src/sim/secondGate';
import { sideDriveOf } from '../src/sim/sideRoad';
import type { RegionId } from '../src/sim/regions';
import type { RoadLay } from '../src/sim/layout';
import { planBattle, type BattleOptions } from '../src/sim/battle';
import type { Difficulty } from '../src/sim/difficulty';
import { MEANS_DIFF } from '../src/sim/breachMeans';
import { orderOdds } from '../src/sim/raidFairness';
import type { RaidOrderKind } from '../src/sim/battleTypes';
import { adoptDog } from '../src/sim/pets';
import { hireGuard } from '../src/sim/guards';

const N = Number(process.env.RAID_BALANCE ?? 0);
const LANDS: RegionId[] = ['mountain_west', 'plains', 'ozarks', 'upper_midwest', 'pnw', 'hill_country', 'new_england'];
const ROADS: Array<RoadLay | undefined> = [undefined, 'bendL', 'cornerR', 'teeL', 'deadR'];
let at: [number, number] = [0, 0];
const GATE2 = new Map<number, number | null>();   // (where each lot's second gate goes: four surveys, done once)
/** A square wall round the house; at the camp the drive has its gate in it. */
const square = (g: GameState, kind: PerimeterKind, half: number) => {
  const pts = ([[-half, -half], [half, -half], [half, half], [-half, half], [-half, -half]] as Array<[number, number]>).map(([x, z]) => [x + at[0], z + at[1]] as [number, number]);
  const r = planRun(g, kind, pts, process.env.RAID_AT === 'camp' && process.env.RAID_KIT !== 'nogate' ? autoRoadGates(kind, pts, autoRoadGates(kind, pts, [], roadPlanOf(g).pts.map(p => [p.x, p.z])).gates, sideDriveOf(g) ?? undefined).gates : []);
  r.done = r.hours; r.supplied = true; r.finishedAt = 0;
};
function afterHit(seed: number, diff: Difficulty): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
  g.disaster.difficulty = diff;
  g.clock.t = Math.floor(g.disaster.hitAt + 200) + 0.5;
  g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
  g.stock.canned = 20; g.stock.fuel = 10; g.stock.meds = 3;
  if (process.env.RAID_AT === 'camp') { g.site.region = LANDS[seed % LANDS.length]; g.site.layout = { facing: (['E', 'S', 'W', 'N'] as const)[seed % 4], ...(process.env.RAID_GATES ? { road: seed % 2 ? 'cornerL' : 'cornerR' } : ROADS[seed % ROADS.length] ? { road: ROADS[seed % ROADS.length] } : {}) }; const c = pickCamp(parcelFor(g.site, g.seed), g.site.home); at = [c.x, c.z]; } else at = [0, 0];
  g.structures.push({ id: 'house', kind: 'farmhouse', x: at[0], z: at[1], rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
  if (process.env.RAID_GATES === '2') { if (!GATE2.has(seed)) { const o = secondGateOptions(g), k = suggestedSide(o); GATE2.set(seed, k >= 0 ? o[k].x : null); } const x = GATE2.get(seed); if (x != null) g.site.entrance2 = { x, avoid: surveyRound(g), due: null }; }
  return g;
}
const arm = (g: GameState) => { for (const [i, p] of g.people.entries()) if (!p.kid || p.age >= 15) { g.armory.guns.push({ id: `g${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 6; } g.armory.ammo['556'] = 2000; };
/** Bollards at every gate there is. */
const posts = (g: GameState) => { if (process.env.RAID_KIT === 'bollards' || process.env.RAID_KIT === 'sidetower') g.stock.bollards = process.env.RAID_GATES === '2' ? 2 : 1; };
const wall = (g: GameState, kind: 'container_wall' | 'chain_link') => square(g, kind, Number(process.env.RAID_HALF ?? 15));
/** Just inside the gate the drive comes to first (`gatetower`), else to the side of the house. */
const towerAt = (g: GameState): [number, number] => {
  const side = process.env.RAID_KIT === 'sidetower' ? sideDriveOf(g) : null;
  const c = process.env.RAID_KIT === 'gatetower' || side ? crossings(g.perimeter[0].pts, side ?? roadPlanOf(g).pts.map(p => [p.x, p.z])).sort((a, b) => a.driveArc - b.driveArc)[0] : undefined;
  if (!c) return [at[0] + 6, at[1] + 9];
  const dx = at[0] - c.x, dz = at[1] - c.z, l = Math.hypot(dx, dz) || 1;
  return [c.x + dx / l * 2.2 - dz / l * 2, c.z + dz / l * 2.2 + dx / l * 2];
};
const tower = (g: GameState) => { posts(g); const [tx, tz] = towerAt(g); g.structures.push({ id: 'tw', kind: 'watchtower_wood', x: tx, z: tz, rot: 0, stage: 9, done: 0, supplied: true, finishedAt: 0 }); g.stock.sandbags = 3; };
// layered defense (RAID_LAYERS=1 adds the rows): a second manned ring, more towers, trained guard dogs, contract guards
const ring2 = (g: GameState, kind: 'container_wall' | 'chain_link' = 'container_wall') => square(g, kind, 8);
const tower2 = (g: GameState) => { g.structures.push({ id: 'tw2', kind: 'watchtower_wood', x: at[0] - 9, z: at[1] - 6, rot: 0, stage: 9, done: 0, supplied: true, finishedAt: 0 }); g.stock.sandbags = 6; };
const dogs = (g: GameState) => { for (let i = 0; i < 2; i++) adoptDog(g, { ageYears: 3, training: 70, guard: true }); };
const guards = (g: GameState) => { const tr = g.disaster.tracks; g.disaster.tracks = { ...tr, law: 1, banks: 1 }; g.money = 100000; for (let i = 0; i < 3; i++) hireGuard(g); g.disaster.tracks = tr; };   // hired before the collapse closed the agencies
const base = (g: GameState) => { arm(g); wall(g, 'container_wall'); tower(g); };
const LAYERS: Record<string, (g: GameState) => void> = {
  'base+tower2': g => { base(g); tower2(g); },
  'base+dogs': g => { base(g); dogs(g); },
  'base+guards3': g => { base(g); guards(g); },
  'base+ring2': g => { base(g); ring2(g); },
  'base+ring2chain': g => { base(g); ring2(g, 'chain_link'); },
  'layered(all)': g => { base(g); tower2(g); dogs(g); guards(g); ring2(g); },
};
const SITES: Record<string, (g: GameState) => void> = {
  bare: () => {}, armed: arm, 'armed+chainlink': g => { arm(g); wall(g, 'chain_link'); }, 'armed+container': g => { arm(g); wall(g, 'container_wall'); posts(g); }, 'armed+container+tower': g => { arm(g); wall(g, 'container_wall'); tower(g); },
  ...(process.env.RAID_LAYERS ? LAYERS : {}),
};
const CREWS: Record<string, { n: number; o: BattleOptions }> = {
  'looters6': { n: 6, o: { temper: 'desperate', kind: 'looters' } },
  'gang8-hard': { n: 8, o: { temper: 'hard', kind: 'gang', organized: true } },
  'militia8': { n: 8, o: { temper: 'hard', kind: 'militia', organized: true } },
  'savage10': { n: 10, o: { temper: 'savage', kind: 'gang', organized: true } },
  // a late wave against a fortified place (sim/waves.ts crewFactor ~2x heads, kitLevel ~0.7: grenades, plate, a rocket)
  ...(process.env.RAID_LAYERS ? { 'late-militia14': { n: 14, o: { temper: 'hard', kind: 'militia', organized: true, adapt: 0.7 } }, 'late-savage18': { n: 18, o: { temper: 'savage', kind: 'gang', organized: true, adapt: 0.7 } } } as typeof CREWS : {}),
};
describe.skipIf(!N)('raid balance', () => {
  it('reports', () => {
    // QA: RAID_HC=odds,truck,satchel overrides the Hardcore means row (to try a softer Hardcore)
    if (process.env.RAID_HC) { const [o, t, c] = process.env.RAID_HC.split(',').map(Number); Object.assign(MEANS_DIFF.hardcore, { odds: o, truck: t, satchel: c }); }
    const out: Record<string, Record<string, number>> = {};
    for (const diff of (process.env.RAID_DIFFS?.split(',') ?? ['cozy', 'standard', 'hardcore']) as Difficulty[]) for (const [sn, site] of Object.entries(SITES).filter(([k]) => !process.env.RAID_SITES || process.env.RAID_SITES.split(',').includes(k))) for (const [cn, crew] of Object.entries(CREWS)) {
      const c: Record<string, number> = { repelled: 0, fled: 0, breached: 0, overrun: 0, homeDead: 0, homeWounded: 0 };
      for (let i = 0; i < N; i++) {
        const g = afterHit(1 + (i % (process.env.RAID_GATES ? Number(process.env.RAID_LOTS ?? 16) : process.env.RAID_AT === 'camp' ? 40 : 8)), diff); site(g);
        const heads = Math.round(crew.n * (diff === 'hardcore' ? 1.3 : diff === 'cozy' ? 0.7 : 1));
        // RAID_POLICY=competent: the careful player rehearses the fight (other seeds, as the order card does) and gives the order that held most often
        let pick: RaidOrderKind | undefined;
        if (process.env.RAID_POLICY === 'competent') {
          const odds = orderOdds((order, k) => { const rb = planBattle(g, heads, 5000 + i * 7 + k, { ...crew.o, ...(order === 'hold' ? {} : { orders: [{ t: 0, order }] }) }); return rb.result === 'repelled' || rb.result === 'fled'; }, 6);
          pick = odds.reduce((a, b) => (b.win > a.win ? b : a), odds[0]).order;
        }
        // (`raid`: the road is drawn from the raid's id as in the game, so two gates and one read the same fight seeds)
        const b = planBattle(g, heads, 100 + i, { ...crew.o, raid: `e${i}`, ...(pick && pick !== 'hold' ? { orders: [{ t: 0, order: pick }] } : {}), ...(process.env.RAID_OPENER ? { opener: { kind: process.env.RAID_OPENER as 'scouts' | 'diversion' | 'worker_ambush' | 'demand', ...(process.env.RAID_OPENER === 'diversion' ? { decoy: { share: 0.3, delay: 16, until: 30 } } : {}) } } : {}), ...(process.env.RAID_ORDER ? { orders: [{ t: 0, order: process.env.RAID_ORDER as 'hold' | 'fallback' | 'counter' }] } : {}) });
        c[b.result]++;
        if (process.env.RAID_GATES) c.secondGate = (c.secondGate ?? 0) + (g.site.entrance2 ? 1 : 0);
        c.homeDead += b.events.filter(e => e.kind === 'death' && e.unit.startsWith('h_')).length;
        c.homeWounded += b.events.filter(e => e.kind === 'wound' && !e.stopped && e.unit.startsWith('h_')).length;
      }
      out[`${diff} | ${sn} | ${cn}`] = c;
    }
    writeFileSync(process.env.RAID_BALANCE_OUT ?? '/tmp/claude-0/raidbal.json', JSON.stringify(out, null, 1));
  }, 600000);
});
