/**
 * Keeping arms (docs/depth/armory.md; docs/DECISIONS.md 2026-12-08 "Fouling, cleaning and damp ammunition"). Standard only, pure.
 *
 *  Fouling   a gun counts the rounds fired since it was cleaned (`Gun.dirty`). Past `FOUL.FREE` rounds it gets less reliable by `tolerance x excess / FOUL.SPAN`
 *            (capped at `FOUL.CAP`): the loss multiplies the gun's wear where the fight reads it (battle.ts jam roll, `firepower`). Tolerance is the design's.
 *  Cleaning  a household adult with the kit cleans the dirtiest guns each day; the shooting skill of the cleaner sets how much comes out.
 *  Damp      ammunition not kept in the gun safe slowly goes bad (`Armory.damp`, a share per caliber); the bad share makes that caliber's guns jam more.
 *            A log line shows the corrosion; `cullAmmo` throws the bad share out.
 * Cozy and Hardcore never read or write any of it: every function returns the old behavior (or nothing) off Standard.
 */
import { GUN, skillOf, CALIBER, type Caliber, type Gun, type GunModel } from './armory';
import { log } from './economy';
import { calendarOf, dayIndex, type GameState } from './state';

export const FOUL = { FREE: 100, SPAN: 800, CAP: 0.5, CLEAN_MIN: 60, KIT_USE: 0.008, BASE_CLEAN: 0.5, PER_SKILL: 0.05, MAX_CLEAN: 0.95, PER_TWO_ADULTS: 1 } as const;
export const DAMP = { SAFE: 0.002, SHELF: 0.012, WET: 0.03, CAP: 0.6, JAM: 0.6, DAY_OF_MONTH: 15, NOTE: [0.1, 0.25] } as const;

/** How well a design takes dirt (1 = a plain pistol; lower is more forgiving). */
export function tolerance(m: GunModel): number {
  if (m.cal === '22lr') return 1.4;
  if (m.type === 'revolver') return 0.4;
  if (m.type === 'bolt') return 0.5;
  if (m.type === 'pump') return 0.6;
  if (m.type === 'lever') return 0.7;
  if (m.look === 'ak') return 0.6;
  if (m.look === 'ar') return 1.3;
  if (m.type === 'semi_rifle') return 0.8;
  if (m.type === 'auto_rifle' || m.type === 'smg') return 1.2;
  return 1;
}

export const standardArms = (s: Pick<GameState, 'disaster'>): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';

/** Reliability lost to fouling (0 to FOUL.CAP). */
export const fouling = (g: Gun): number => Math.min(FOUL.CAP, Math.max(0, ((g.dirty ?? 0) - FOUL.FREE) / FOUL.SPAN) * tolerance(GUN[g.model]));
export const dampShare = (s: GameState, cal: Caliber): number => s.armory.damp?.[cal] ?? 0;

/** The wear the fight reads for a gun: its condition, less fouling and bad ammunition (Standard); exactly the condition otherwise. */
export function armsWear(s: GameState, g: Gun): number {
  if (!standardArms(s)) return g.condition;
  return g.condition * (1 - fouling(g)) * (1 - DAMP.JAM * dampShare(s, GUN[g.model].cal));
}

/** Rounds fired through a gun (no-op off Standard so the saves of other difficulties stay as they were). */
export function foul(s: GameState, g: Gun, rounds: number): void {
  if (rounds > 0 && standardArms(s)) g.dirty = (g.dirty ?? 0) + rounds;
}

const homeAdults = (s: GameState) => s.people.filter((p, i) => (!p.kid || p.age >= 15) && s.personState[i]?.needs.died == null && s.personState[i].task !== 'gone');

/** Once a day, after `armoryDay`: the cleaning, the damp, the lines that tell the player. */
export function armsDay(s: GameState): string[] {
  if (!standardArms(s) || !s.armory.guns.length) return [];
  const out: string[] = [], a = s.armory, day = dayIndex(s.clock.t);
  const dirty = a.guns.filter(g => (g.dirty ?? 0) >= FOUL.CLEAN_MIN).sort((x, y) => (y.dirty ?? 0) - (x.dirty ?? 0));
  if (dirty.length) {
    const adults = homeAdults(s);
    if (adults.length && s.stock.gun_cleaning >= FOUL.KIT_USE) {
      const cleaner = adults.reduce((b, p) => skillOf(s, p.id) > skillOf(s, b.id) ? p : b), frac = Math.min(FOUL.MAX_CLEAN, FOUL.BASE_CLEAN + FOUL.PER_SKILL * skillOf(s, cleaner.id));
      let n = 0;
      for (const g of dirty.slice(0, Math.max(1, Math.ceil(adults.length / 2) * FOUL.PER_TWO_ADULTS))) {
        if (s.stock.gun_cleaning < FOUL.KIT_USE) break;
        s.stock.gun_cleaning -= FOUL.KIT_USE; g.dirty = Math.round((g.dirty ?? 0) * (1 - frac)); n++;
      }
      if (n && dirty[0] && day % 7 === 0) out.push(`${cleaner.first} cleaned ${n === 1 ? 'a gun' : `${n} guns`} after the shooting (${Math.round(frac * 100)}% of the fouling out).`);
    } else if (dirty.some(g => fouling(g) > 0.1) && day % 14 === 0) out.push(adults.length ? 'The guns are fouled and there is no cleaning kit: they will jam more in a fight. Buy a kit at the shop.' : 'Nobody is there to clean the guns.');
  }
  // damp: once a month, per caliber on hand
  if (day % 30 === DAMP.DAY_OF_MONTH) {
    const wet = calendarOf(s.clock).doy < 120 || calendarOf(s.clock).doy > 280, rate = s.stock.gun_safe >= 1 ? DAMP.SAFE : wet ? DAMP.WET : DAMP.SHELF;
    for (const cal of Object.keys(a.ammo) as Caliber[]) {
      if ((a.ammo[cal] ?? 0) < 1) continue;
      const was = dampShare(s, cal), now = Math.min(DAMP.CAP, was + rate);
      (a.damp ??= {})[cal] = now;
      const tier = DAMP.NOTE.filter(t => was < t && now >= t).length;
      if (tier) out.push(`Green corrosion shows on the brass of the ${CALIBER[cal].name}: ammunition kept out of a safe goes bad in the damp. Cull it, and keep the rest dry.`);
    }
  }
  return out;
}

/** Throw out the bad share of one caliber (Defense tab): the rounds are lost, the rest are clean. Returns a reason it could not, or null. */
export function cullAmmo(s: GameState, cal: Caliber): string | null {
  const share = dampShare(s, cal), have = s.armory.ammo[cal] ?? 0;
  if (share <= 0) return 'nothing wrong with it that can be seen';
  const lost = Math.min(have, Math.round(have * share));
  s.armory.ammo[cal] = have - lost;
  delete s.armory.damp![cal];
  log(s, `Culled the ${CALIBER[cal].name}: ${lost} corroded rounds thrown out, the rest wiped and stored dry.`);
  return null;
}

/** What the Defense tab shows: the share of guns fouled enough to matter, and the worst damp share (null when Standard's rules are off or nothing to say). */
export function armsReadout(s: GameState): { guns: number; fouled: number; worstLoss: number; damp: Array<{ cal: Caliber; share: number }> } | null {
  if (!standardArms(s) || !s.armory.guns.length) return null;
  const fouled = s.armory.guns.filter(g => fouling(g) >= 0.1).length, worst = Math.max(0, ...s.armory.guns.map(fouling));
  return { guns: s.armory.guns.length, fouled, worstLoss: worst, damp: (Object.keys(s.armory.damp ?? {}) as Caliber[]).map(cal => ({ cal, share: dampShare(s, cal) })).filter(d => d.share >= 0.1) };
}
