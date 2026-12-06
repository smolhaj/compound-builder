/**
 * Small-family survival in the first years (docs/DECISIONS.md 2026-12-01 "Small family"). Pure; sim/battle.ts `applyCasualties` and sim/encounters.ts read it.
 *
 * Audit round 3: families of two to four were wiped by the first fights (or by hunger) in a few years. Three pieces, all quiet about what they do:
 *
 *  1 A casualty cap. While the household has four or fewer able adults and the collapse is under four years old, one raid can kill or carry off at most
 *    half the household (Cozy and Standard; three quarters in Hardcore). A death over the cap becomes a grave wound: the person lives, hurt.
 *  2 Children are not lost in a raid while an adult of the household is still on their feet, or there is a finished bunker to carry them to (Hardcore:
 *    only the bunker).
 *  3 "Take cover and send for help" (`cover`): the family goes to the house (the bunker or safe room if there is one), the phone or radio goes out, and the crew
 *    gets the yard. Nobody is killed and no shot is fired by the family, but the crew takes a share of the wants and word gets round that the place is soft.
 *
 * The cap leaves late waves lethal for large places: five able adults or more, or a collapse past year four, and none of it applies.
 */
import type { GameState } from './state';
import type { Battle } from './battleTypes';
import type { Encounter, EncounterKind } from './encounters';
import { isFinished } from './construction';
import { BUNKER_ENTRANCES } from './bunkerEntrances';

export const SMALL = {
  /** At most this many able adults is a small family. */
  ADULTS: 4,
  /** Days after the collapse the protection lasts. */
  DAYS: 1460,
  /** Share of the household one raid may kill or carry off. */
  SHARE: { cozy: 0.5, standard: 0.5, hardcore: 0.75 } as Record<string, number>,
  /** Cozy and Standard: a raid never kills or carries off the last able adult of a small family, and for this many days after a raid took an adult the one who is left is spared too (a couple needs two raids and a breather to end). Hardcore has neither. */
  LAST_ADULT_SPARED: true, RECOVER_DAYS: 120, /** Standard: the breather is a year (docs/DECISIONS.md 2026-12-04 "Standard lethality"). */ RECOVER_DAYS_STANDARD: 365,LAST_WOUND_SEV: 15, LAST_WOUND_HP: 50, LAST_WOUND_CAP: 15,
  /** Crews that make `cover` available. */
  KINDS: ['looters', 'gang', 'militia', 'requisition', 'patrol'] as EncounterKind[],
  /** Cover: share of the crew's wants it takes (before the wall holds it out), and the chance help arrives (halves the take). */
  COVER_TAKE: 0.7, HELP_BASE: 0.35, HELP_ALLY: 0.1, HELP_CAP: 0.7,
  /** Cover: the chance somebody is hurt when there is no bunker or safe room (Hardcore doubles it). */
  HURT: 0.12,
} as const;

const alive = (s: GameState, i: number): boolean => s.personState[i]?.needs.died == null && s.personState[i].task !== 'gone';

/** Able adults at home (alive, not a child, not away). */
export function ableAdults(s: GameState): number {
  return s.people.reduce((a, p, i) => a + (!p.kid && alive(s, i) && s.personState[i].task !== 'town' ? 1 : 0), 0);
}

/** A raid killed or carried off an adult of the household within the last `days` days. */
export const recentRaidLoss = (s: GameState, days: number): boolean =>
  s.people.some((p, i) => !p.kid && s.personState[i]?.needs.cause === 'raid' && s.personState[i].needs.died != null && s.clock.t - (s.personState[i].needs.died as number) <= days);

/** Everyone alive in the household. */
export const householdSize = (s: GameState): number => s.people.reduce((a, _p, i) => a + (alive(s, i) ? 1 : 0), 0);

export const hasBunker = (s: GameState): boolean => s.structures.some(st => isFinished(st) && BUNKER_ENTRANCES.includes(st.kind));

/** Whether the protection applies now. */
export function smallFamilyOn(s: GameState): boolean {
  if (!s.disaster.kind) return false;
  if (s.clock.t - s.disaster.hitAt > SMALL.DAYS) return false;
  const n = ableAdults(s);
  return n >= 1 && n <= SMALL.ADULTS;
}

/** Most the household can lose in one raid (0 when the rule is off; a household of one is never protected: there is nobody to shield). */
export function lossCap(s: GameState): number {
  if (!smallFamilyOn(s)) return Infinity;
  const hh = householdSize(s);
  if (hh <= 1) return Infinity;
  return Math.max(1, Math.floor(hh * (SMALL.SHARE[s.disaster.difficulty ?? 'standard'] ?? 0.5)));
}

/**
 * A judge for one battle's deaths and captures, in event order. `spare(i, isKid)` is true when this loss is turned into a grave wound; otherwise the loss
 * is counted and stands.
 */
export type Judge = ((i: number, noDrag?: boolean) => boolean) & { lastAdult: Set<number> };
export function casualtyJudge(s: GameState, b?: Pick<Battle, 'units' | 'events'>): Judge {
  const base = capJudge(s, b);
  if (!dragOn(s)) return base;
  return Object.assign((i: number, noDrag?: boolean): boolean => {
    if (base(i)) return true;
    const nd = s.personState[i]?.needs;
    if (noDrag || !nd || nd.dragged != null || nd.died != null) return false;
    nd.dragged = Math.floor(s.clock.t);
    return true;
  }, { lastAdult: base.lastAdult });
}

/**
 * Standard only (docs/DECISIONS.md 2026-12-05 "Hamlet hazard"): a defender who would be killed in a fight is dragged to cover by the others and lives, gravely
 * wounded, once per person. The fight is still the main killer of a place that holds (about 60 percent of deaths in wiped games), and a place of fifteen
 * that buries two a raid cannot replace them; this is the same mercy the small family has, for a person once, at any size. Never a captive or an executed
 * man, never Cozy (nobody dies there) or Hardcore (permadeath). The wound is the same grave wound the cap makes: weeks out, and an untreated one still kills.
 */
export const DRAG = { ON: true } as const;
export const dragOn = (s: Pick<GameState, 'disaster'>): boolean => DRAG.ON && (s.disaster.difficulty ?? 'standard') === 'standard';

function capJudge(s: GameState, b?: Pick<Battle, 'units' | 'events'>): Judge {
  const cap = Math.min(lossCap(s), largePlaceCap(s, b));
  const lastAdult = new Set<number>();
  if (cap === Infinity) return Object.assign((): boolean => false, { lastAdult });
  const bunker = hasBunker(s), hard = s.disaster.difficulty === 'hardcore';
  let lost = 0, adultsLost = 0;
  const adults = ableAdults(s), recent = recentRaidLoss(s, s.disaster.difficulty === 'standard' ? SMALL.RECOVER_DAYS_STANDARD : SMALL.RECOVER_DAYS);
  return Object.assign((i: number): boolean => {
    const kid = s.people[i]?.kid === true;
    if (kid && ((!hard && adults - adultsLost > 0) || bunker)) return true;
    if (lost >= cap) return true;
    if (!kid && !hard && SMALL.LAST_ADULT_SPARED && (adults - adultsLost <= 1) && (adults >= 2 || recent)) { lastAdult.add(i); return true; }
    lost++;
    if (!kid) adultsLost++;
    return false;
  }, { lastAdult });
}

/** Can `cover` be offered for this crew? */
export const coverOffered = (s: GameState, e: Pick<Encounter, 'kind'>): boolean => smallFamilyOn(s) && SMALL.KINDS.includes(e.kind);

/** A large, long-lived place: from this many people alive, a fight with defenders present has a ceiling on the dead. */
export const LARGE = { HOUSEHOLD: 5, SHARE: { cozy: 1 / 3, standard: 1 / 3, hardcore: 0.5 } as Record<string, number>, DEFENDERS: 2, OVERRUN_DEFENDERS: 3 } as const;

/**
 * Most a large household loses in one raid when people were really defending (docs/DECISIONS.md 2026-12-01 "Hunger and long-run survival": seed 47
 * lost 5 of 6 in one raid in year 31). About a third (half in Hardcore). Off for a small family (its own cap above), with no battle to read, with
 * fewer than two defenders on the ground, and for an `overrun` (the houses fell) with fewer than three: nobody was holding the place.
 */
export function largePlaceCap(s: GameState, b?: Pick<Battle, 'units' | 'events'>): number {
  if (!b || smallFamilyOn(s)) return Infinity;
  const hh = householdSize(s);
  if (hh < LARGE.HOUSEHOLD) return Infinity;
  const defenders = b.units.filter(u => u.side === 'home' && u.personId && !u.machine && !s.people.find(p => p.id === u.personId)?.kid).length;
  const end = b.events.find(e => e.kind === 'end') as { result?: string } | undefined;
  if (defenders < LARGE.DEFENDERS || (end?.result === 'overrun' && defenders < LARGE.OVERRUN_DEFENDERS)) return Infinity;
  return Math.max(1, Math.round(hh * (LARGE.SHARE[s.disaster.difficulty ?? 'standard'] ?? 1 / 3)));
}

/**
 * Standard only (docs/DECISIONS.md 2026-12-05 "Small family wave cap"): in the first 18 months after the hit a siege wave is never more than `TIMES` times the
 * people of the household who can fight (adults and teens 15 and up, alive, at home or not), and never under `FLOOR` heads. A household of two to four meets
 * waves 3 to 8 with crews of 8 to 20 otherwise, which no wall-less place can hold. Past the window, or on Cozy and Hardcore, nothing changes.
 */
export const EARLY = { ON: true, DAYS: 548, TIMES: 2, FLOOR: 3 } as const;

/** People who can fight: alive, an adult or a teen of 15 or more. */
export const fighterCount = (s: GameState): number => s.people.reduce((a, p, i) => a + (alive(s, i) && (!p.kid || p.age >= 15) ? 1 : 0), 0);

/** The most heads a wave may bring now, or Infinity when the cap is off. */
export function earlyWaveCap(s: GameState): number {
  if (!EARLY.ON || (s.disaster.difficulty ?? 'standard') !== 'standard' || !s.disaster.kind) return Infinity;
  if (s.clock.t - s.disaster.hitAt > EARLY.DAYS) return Infinity;
  return Math.max(EARLY.FLOOR, Math.ceil(EARLY.TIMES * fighterCount(s)));
}
