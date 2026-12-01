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
import type { Encounter, EncounterKind } from './encounters';
import { isFinished } from './construction';
import { BUNKER_ENTRANCES } from './bunkerEntrances';
import { diffOf } from './difficulty';

export const SMALL = {
  /** At most this many able adults is a small family. */
  ADULTS: 4,
  /** Days after the collapse the protection lasts. */
  DAYS: 1460,
  /** Share of the household one raid may kill or carry off. */
  SHARE: { cozy: 0.5, standard: 0.5, hardcore: 0.75 } as Record<string, number>,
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
export function casualtyJudge(s: GameState): (i: number) => boolean {
  const cap = lossCap(s);
  if (cap === Infinity) return () => false;
  const bunker = hasBunker(s), hard = s.disaster.difficulty === 'hardcore';
  let lost = 0, adultsLost = 0;
  const adults = ableAdults(s);
  return (i: number) => {
    const kid = s.people[i]?.kid === true;
    if (kid && ((!hard && adults - adultsLost > 0) || bunker)) return true;
    if (lost >= cap) return true;
    lost++;
    if (!kid) adultsLost++;
    return false;
  };
}

/** Can `cover` be offered for this crew? */
export const coverOffered = (s: GameState, e: Pick<Encounter, 'kind'>): boolean => smallFamilyOn(s) && SMALL.KINDS.includes(e.kind);
