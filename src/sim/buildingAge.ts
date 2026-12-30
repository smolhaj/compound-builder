/**
 * How old a building looks (docs/buildkit/weathering.md): new, lived-in or worn, read off what the save already holds (the day it
 * was finished, what came with the land, the repairs still owed). It uses the same years the shader weathering uses
 * (game/atmosphere/aging.ts `structureAge`: moss, rust, fade and graying), so the label always agrees with the picture.
 * No new state. The world draws a building again only when its tier changes (HomesteadWorld.syncLooks). A look only: no other
 * system reads it.
 */
import { structureAge } from '../game/atmosphere/aging';
import { isFinished } from './construction';
import { isFinishable } from './finishes';
import { takesSets } from './furnishSets';
import { isHome } from './blueprints';
import { isLegacyKind } from './legacyDefs';
import { calendarOf, type GameState, type Structure } from './state';

export type AgeState = 'new' | 'lived_in' | 'worn';
export interface AgeInfo { state: AgeState; tier: 0 | 1 | 2; years: number; behind: number }

/** Tier thresholds in years of effective age: gray wood from the second year, rust and peeling paint from about the seventh. */
export const LIVED_IN_YEARS = 2, WORN_YEARS = 8;

/** Pieces whose drawing takes the geometry of age (sagging trim, patched roof panels): the gabled shells. */
export const agesLook = (kind: string): boolean => takesSets(kind) || isFinishable(kind) || isLegacyKind(kind) || kind === 'workshop' || kind === 'metal_garage';

/** Years of weather on the walls: since it was finished, plus the years a piece that came with the land had behind it. */
export function wallYears(s: Pick<GameState, 'clock' | 'site'>, st: Pick<Structure, 'finishedAt' | 'pre' | 'kind'>): number {
  const imp = s.site?.improvements;
  const builtYear = !st.pre ? null : isHome(st.kind) ? imp?.house?.built ?? null : st.kind === 'barn' ? imp?.barn?.built ?? null : null;
  return structureAge({ finishedAt: st.finishedAt, t: s.clock.t, pre: st.pre, builtYear, nowYear: calendarOf(s.clock).year, startYear: s.clock.startYear });
}

export function ageOf(s: Pick<GameState, 'clock' | 'site'>, st: Structure): AgeInfo {
  if (!isFinished(st) || st.finishedAt === null) return { state: 'new', tier: 0, years: 0, behind: 0 };
  const years = wallYears(s, st);
  // upkeep: each repair still owed (old roof, wiring, glass) counts a year and a half more weather, a lost roof three
  const behind = (st.fixes ?? []).filter(f => f.done < f.hours).length * 1.5 + (st.roofLost ? 3 : 0);
  const eff = years + behind;
  const tier = eff >= WORN_YEARS ? 2 : eff >= LIVED_IN_YEARS ? 1 : 0;
  return { state: (['new', 'lived_in', 'worn'] as const)[tier], tier, years, behind };
}

/** Just the tier, for a per-frame key (0 for a piece that does not show age in its geometry). */
export const ageTier = (s: Pick<GameState, 'clock' | 'site'>, st: Structure): 0 | 1 | 2 => (agesLook(st.kind) ? ageOf(s, st).tier : 0);

const NAME: Record<AgeState, string> = { new: 'New', lived_in: 'Lived-in', worn: 'Worn' };
/** "Worn: 12 years old, repairs owed" for the Spotlight and Blueprint. */
export function ageWords(a: AgeInfo): string {
  const r = Math.round(a.years);
  const y = a.years < 1 ? 'under a year old' : `${r} year${r === 1 ? '' : 's'} old`;
  return `${NAME[a.state]}: ${y}${a.behind > 0 ? ', repairs owed' : ''}`;
}
