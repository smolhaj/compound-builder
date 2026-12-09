/**
 * Medical depth, part 3 (docs/depth/medicine.md). Pure helpers for the Standard-only rules in sim/medical.ts: the first-aid kit, the medic's day (triage),
 * the antibiotic resistance a household builds by using courses badly, and the numbers for wound signs and the toothache clock.
 * Cozy never dies and Hardcore is left as it was: every rule here reads `depthOn`.
 */
import type { GameState } from './state';

export const MD = {
  /** The kit a small household starts with: half a medical kit (five dressings, a course's worth) and one loose antibiotics course. */
  KIT_MEDS: 0.5, KIT_ABX: 1, KIT_HOUSEHOLD: 4,
  /** A red wound clears with a dressing: this chance, plus this per medicine level, to the cap. */
  WARN_CLEAR: 0.55, WARN_SKILL: 0.05, WARN_CAP: 0.95,
  /** Days in a course; the day a patient starts to feel better and could stop; the medicine level that keeps them on it (a medical book counts as a level). */
  COURSE: 7, KEEP_SKILL: 2,
  /** A course stopped early comes back with this chance a day, between these days (about half the time) after the stop. */
  RELAPSE_DAY: 0.14, RELAPSE_FROM: 3, RELAPSE_TO: 8,
  /** Resistance: each point makes a course heal this much less, to a floor; a point fades every so many days. */
  RES_STEP: 0.12, RES_FLOOR: 0.5, RES_DAYS: 120,
  /** The medic fully tends this many cases a day, plus one per two levels of medicine, plus the bay's two, plus one per other adult who is on their feet (up to three) to hold the lamp and fetch water. */
  CAP_BASE: 3, CAP_BAY: 2, CAP_HELPERS: 3,
  /** A toothache on day `TOOTH_WARN` is called an abscess in waiting; a pull before day 7 works this often, plus this per level. */
  TOOTH_WARN: 3, PULL: 0.6, PULL_SKILL: 0.05,
} as const;

/** The new rules apply on Standard only. */
export const depthOn = (s: Pick<GameState, 'disaster'>): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';

/** Household of four or fewer on Standard starts with a first-aid kit (called once from `newGame`). Returns true when it was given. */
export function giveFirstAidKit(s: GameState): boolean {
  if (!depthOn(s) || s.people.length > MD.KIT_HOUSEHOLD) return false;
  s.stock.meds += MD.KIT_MEDS;
  s.stock.antibiotics = (s.stock.antibiotics ?? 0) + MD.KIT_ABX;
  return true;
}

/** Cases of hands-on care (wounds, burns, new courses) a medic can fully see to in a day. */
export const careCapacity = (skill: number, bay: boolean, bayF = 1, helpers = 0): number => MD.CAP_BASE + Math.floor(skill / 2) + (bay ? Math.round(MD.CAP_BAY * bayF) : 0) + Math.min(MD.CAP_HELPERS, helpers);

/** Resistance the household has built (0 when none). */
export const resistOf = (s: GameState): number => s.medical?.resist ?? 0;
/** What a course heals, as a share of what it should (1 with none, 0.5 at the worst). */
export const resistFactor = (s: GameState): number => Math.max(MD.RES_FLOOR, 1 - MD.RES_STEP * resistOf(s));
export function addResist(s: GameState, day: number): void {
  const M = (s.medical ??= { day: -1, lasting: {}, pregnancies: {}, epidemic: null, policy: 'serious', seen: 0, noted: [] });
  M.resist = Math.min(4, (M.resist ?? 0) + 1); M.resistDay = day;
}
/** One point fades every `RES_DAYS` days. */
export function fadeResist(s: GameState, day: number): void {
  const M = s.medical; if (!M || !(M.resist ?? 0)) return;
  if (day - (M.resistDay ?? day) >= MD.RES_DAYS) { M.resist = Math.max(0, (M.resist ?? 0) - 1); M.resistDay = day; }
}
/** A course on this case is a waste under the "everything" policy: not serious, a healthy adult. */
export const mildCase = (sev: number, p: { kid?: boolean; age: number; elder?: boolean }): boolean => sev < 45 && !(p.kid && p.age < 8) && !p.elder && p.age < 65;
