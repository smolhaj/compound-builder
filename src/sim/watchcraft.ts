/**
 * Watchcraft (docs/depth/armory.md part 2; docs/DECISIONS.md 2026-12-08 "Armory part 2"). Standard only, pure.
 *
 *  Night eyes      eyes go with age and the person: a shooter's night aim loses up to `EYES.MAX_PEN` skill points in the dark (`nightPenalty`); the planner
 *                  puts the best eyes on the night watch first.
 *  Load-out        in a fight a gun can only use what its shooter carries (`LOAD`), not the whole safe: a long night spends the load-out, not the stock.
 *  Alarm trust     a tired or frightened watcher sometimes wakes the house for a fox; each false alarm costs trust (`Armory.trust`, 0 to 100) and a house
 *                  that has stopped trusting the alarm freezes longer when a real one sounds (`trustFreeze`). Trust comes back slowly.
 *  Line upkeep     walls and gates wear (`Armory.wear`, 0 to 1) after the hit, faster in the wet months; worn, the barrier score falls by up to
 *                  `WEAR.MAX_LOSS`. `repairLine` pays materials and the adults' hours (fatigue) and brings it back to `WEAR.FLOOR`.
 * Cozy and Hardcore never read or write any of it.
 */
import { calendarOf, dayIndex, type GameState } from './state';
import { standardArms } from './armsKeeping';
import { GUN, type GunType } from './armory';
import { log } from './economy';
import { mulberry32 } from './rng';
import { runFinished, wallLength } from './perimeter';
import { backgroundOf, type Person } from './family';
import { mountReady, turretsReady } from './towers';

export const EYES = { MAX_PEN: 2.5, AGE_FROM: 40, AGE_SPAN: 60, AGE_CAP: 0.4, PERSON: 0.15 } as const;
export const LOAD: Record<GunType, number> = { rimfire: 300, bolt: 60, lever: 60, semi_rifle: 180, pcc: 150, pump: 40, pistol: 60, revolver: 30, auto_rifle: 270, smg: 200 };
export const ALARM = { BASE: 0.004, TIRED: 0.02, SCARED: 0.012, TRUST_START: 80, TRUST_MIN: 10, COST: 8, RECOVER: 0.5, FREEZE: 0.5, WOKEN_FATIGUE: 4 } as const;
export const WEAR = { PER_DAY: 1 / 600, WET: 1.3, MAX_LOSS: 0.4, FLOOR: 0.05, USD_PER_UNIT: 12, HOURS_PER_UNIT: 0.5, FATIGUE_PER_HOUR: 1.5, MIN_TO_REPAIR: 0.1 } as const;

const hash = (str: string): number => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };

/** How well a person sees in the dark (0.45 to 1): age after 40 and the person. */
export function nightSight(s: GameState, p: Person): number {
  return 1 - Math.min(EYES.AGE_CAP, Math.max(0, (p.age - EYES.AGE_FROM) / EYES.AGE_SPAN)) - hash(`${s.seed}:${p.id}:eyes`) * EYES.PERSON;
}
/** Skill points off a shooter's aim at night (0 by day and off Standard). */
export function nightPenalty(s: GameState, p: Person, night: boolean): number {
  if (!night || !standardArms(s)) return 0;
  return Math.round((1 - nightSight(s, p)) * (EYES.MAX_PEN / (EYES.AGE_CAP + EYES.PERSON)) * 10) / 10;
}
/** The key the night-watch order sorts by (higher sees better); 0 off Standard so the old order stays. */
export const eyesKey = (s: GameState, p: Person): number => (standardArms(s) ? nightSight(s, p) : 0);

/** The rounds one gun can bring to a fight (Standard), or Infinity. */
export function loadOut(s: GameState, model: string): number {
  return standardArms(s) ? LOAD[GUN[model].type] : Infinity;
}
/** The fight's ammunition by caliber: the stock, held to what the guns carry (Standard). */
export function fightAmmo(s: GameState): Partial<Record<import('./armory').Caliber, number>> {
  const out = { ...s.armory.ammo };
  if (!standardArms(s)) return out;
  const carry: Partial<Record<import('./armory').Caliber, number>> = {};
  for (const g of s.armory.guns) { const m = GUN[g.model]; carry[m.cal] = (carry[m.cal] ?? 0) + LOAD[m.type]; }
  for (const cal of Object.keys(out) as Array<keyof typeof out>) out[cal] = Math.min(out[cal] ?? 0, carry[cal] ?? 0);
  // a tower's mount or turret is fed from the stock by belt and hopper, not from what a person carries: its caliber keeps the whole stock
  const fed = [mountReady(s)?.cal, ...turretsReady(s).map(t => t.cal)];
  for (const cal of fed) if (cal) out[cal] = s.armory.ammo[cal] ?? 0;
  return out;
}

export const trustOf = (s: GameState): number => s.armory.trust ?? ALARM.TRUST_START;
/** Extra seconds frozen at a real alarm, as a multiplier (1 = none). */
export const trustFreeze = (s: GameState): number => (standardArms(s) ? 1 + ALARM.FREEZE * (1 - trustOf(s) / 100) : 1);

export const wearOf = (s: GameState): number => s.armory.wear ?? 0;
/** The barrier score's multiplier (1 = new). */
export const lineFactor = (s: GameState): number => (standardArms(s) ? 1 - WEAR.MAX_LOSS * wearOf(s) : 1);
const lineLength = (s: GameState): number => s.perimeter.filter(runFinished).reduce((a, r) => a + wallLength(r), 0);
export const repairBill = (s: GameState): { usd: number; hours: number } => {
  const len = lineLength(s), w = Math.max(0, wearOf(s) - WEAR.FLOOR);
  return { usd: Math.round(len * w * WEAR.USD_PER_UNIT), hours: Math.round(len * w * WEAR.HOURS_PER_UNIT) };
};
export function repairProblem(s: GameState): string | null {
  if (!standardArms(s)) return 'nothing to repair';
  if (!lineLength(s)) return 'no wall to repair';
  if (wearOf(s) < WEAR.MIN_TO_REPAIR) return 'the wall and gates are in good order';
  if (s.money < repairBill(s).usd) return 'not enough money for the materials';
  return null;
}
/** Pay for materials and spend the adults' hours (fatigue) to bring the line back. */
export function repairLine(s: GameState): string | null {
  const why = repairProblem(s);
  if (why) return why;
  const { usd, hours } = repairBill(s);
  s.money -= usd;
  const adults = s.people.map((p, i) => ({ p, i })).filter(({ p, i }) => (!p.kid || p.age >= 15) && s.personState[i]?.needs.died == null && s.personState[i].task !== 'gone');
  const each = adults.length ? hours / adults.length : 0;
  for (const { i } of adults) s.personState[i].fatigue = Math.min(100, (s.personState[i].fatigue ?? 0) + each * WEAR.FATIGUE_PER_HOUR);
  s.armory.wear = WEAR.FLOOR;
  log(s, `The family spent ${hours} hours and $${usd.toLocaleString('en-US')} on the wall and gates: posts reset, wire re-stretched, hinges and latches oiled.`);
  return null;
}

/** Once a day: wear, false alarms, trust coming back. */
export function watchcraftDay(s: GameState): string[] {
  if (!standardArms(s)) return [];
  const out: string[] = [], a = s.armory, day = dayIndex(s.clock.t);
  if (s.disaster.kind && s.clock.t >= s.disaster.hitAt && lineLength(s) > 0) {
    const wet = calendarOf(s.clock).doy < 120 || calendarOf(s.clock).doy > 280;
    a.wear = Math.min(1, (a.wear ?? 0) + WEAR.PER_DAY * (wet ? WEAR.WET : 1));
    if (a.wear >= 0.4 && (a.wear - WEAR.PER_DAY * 1.3) < 0.4) out.push('The wall is showing its age: sagging wire, a loose post, a gate that drags. Repair it from the Defense tab before a crew finds the soft spot.');
  }
  if (a.trust !== undefined && a.trust < ALARM.TRUST_START) a.trust = Math.min(ALARM.TRUST_START, a.trust + ALARM.RECOVER);
  const rows = s.daily?.plan.hours;
  if (rows && s.disaster.kind && s.clock.t >= s.disaster.hitAt) {
    for (let i = 0; i < s.people.length; i++) {
      const p = s.people[i], ps = s.personState[i];
      if (!ps || ps.needs.died != null || rows[p.id]?.[23] !== 'watch') continue;
      const stress = s.mind?.psyche[p.id]?.stress ?? 10, vet = backgroundOf(p) !== null;
      const pr = ALARM.BASE + Math.max(0, (ps.fatigue ?? 0) - 60) / 40 * ALARM.TIRED + Math.max(0, stress - 50) / 50 * ALARM.SCARED * (vet ? 0.5 : 1);
      if (mulberry32(Math.floor(s.seed * 31 + day * 17 + hash(p.id) * 1e6))() >= pr) continue;
      a.trust = Math.max(ALARM.TRUST_MIN, trustOf(s) - ALARM.COST);
      for (let j = 0; j < s.people.length; j++) if (s.personState[j]?.needs.died == null && !s.people[j].kid) s.personState[j].fatigue = Math.min(100, (s.personState[j].fatigue ?? 0) + ALARM.WOKEN_FATIGUE);
      out.push(`${p.first} woke the house at night for a noise on the road: a fox. ${trustOf(s) < 50 ? 'Nobody is sure they will turn out next time.' : 'Everyone is up for an hour.'}`);
      break;
    }
  }
  return out;
}

/** What the Defense tab shows (null off Standard). */
export function watchcraftReadout(s: GameState) {
  if (!standardArms(s)) return null;
  const fighters = s.people.filter((p, i) => s.personState[i]?.needs.died == null && (!p.kid || p.age >= 15));
  const eyes = fighters.map(p => ({ p, v: nightSight(s, p) })).sort((x, y) => y.v - x.v);
  const rounds = s.armory.guns.reduce((n, g) => n + LOAD[GUN[g.model].type], 0), stock = Object.values(s.armory.ammo).reduce<number>((n, v) => n + (v ?? 0), 0);
  return { best: eyes[0] ?? null, worst: eyes[eyes.length - 1] ?? null, trust: Math.round(trustOf(s)), wear: wearOf(s), lineLen: lineLength(s), bill: repairBill(s), carry: Math.min(rounds, stock), stock, guns: s.armory.guns.length };
}
