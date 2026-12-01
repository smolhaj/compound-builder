/**
 * Two once-a-year warning cards for the long run (docs/DECISIONS.md 2026-12-01 "Hunger and long-run survival"). Pure, seeded, JSON-safe; the
 * state lives in `disaster.fx.survival` (the same bag the felt layer uses), so there is no save bump.
 *
 *  1 The small-family card. A household of four or fewer able adults, under four years from the collapse, with Defense under 40: ONE modal card a
 *    year with a one-click path to the Defense tab. It replaces the 14-day log line (sim/smallFamilyWarn.ts still words the advice).
 *  2 The famine-year card. When this year's harvest is forecast (or turns out) poor (`climate().grow` low: a drought, runaway heat, a famine year,
 *    ash) and the shelf does not cover the lean stretch, ONE pantry plan card a year: stretch rations, a hunt / fish / forage quota, buy ahead,
 *    ask the neighbors for a share. Each lever is taken once; "Done" closes the card.
 *
 * A card nobody answers closes by itself after `CARD_DAYS` (a stretch of rations is the default for a famine year), so a headless run never hangs.
 */
import type { GameState } from './state';
import { dayIndex, calendarOf } from './state';
import { climate } from './effects';
import { seasons } from './regions';
import { regionFor } from './climate';
import { daysOfFood } from './needs';
import { defenseReport } from './defenseReport';
import { smallFamilyOn } from './smallFamily';
import { smallFamilyWarning } from './smallFamilyWarn';
import { log } from './economy';
import { ensureSurvival, survivalOf, rationK, quotaBoost, RATION_K, RATION_DAYS, QUOTA_DAYS, QUOTA_BOOST, type FamineLever, type SurvivalKind } from './survivalFx';
export * from './survivalFx';

/** Days a card waits before it closes by itself. */
export const STRETCH_LINE = 'Rations are stretched: a little less on every plate until the next harvest is in.';
export const CARD_DAYS = 3;
/** Same cut as the checklist's Defense row (sim/operational.ts DEFENSE_OK; repeated, to stay out of an import cycle). */
export const DEFENSE_OK = 40;

/** A harvest is "poor" at or under this growing factor (climate().grow; 1 is a normal year). */
export const POOR_GROW = 0.7;
/** A famine card needs the shelf to be short of this many days of food (a year's lean stretch). */
export const SHELF_SHORT_DAYS = 300;
/** The card forecasts this many days before the harvest opens. */
export const FORECAST_DAYS = 120;
/** The neighbors' share, and what asking costs. */
export const HELP_CANNED = 8, HELP_STANDING = 4;


/** Years (whole) since the collapse. */
export const yearsSince = (s: GameState): number => Math.floor((s.clock.t - s.disaster.hitAt) / 365);

// ── the small-family card ──

/** Why the small-family card applies today (the old log line's words), or null. */
export function smallFamilyCardText(s: GameState): string | null {
  if (!smallFamilyOn(s)) return null;
  if (defenseReport(s).score >= DEFENSE_OK) return null;
  return smallFamilyWarning(s);
}

// ── the famine card ──

export interface FamineFacts {
  /** The growing factor now (1 normal). */
  grow: number;
  /** Days of food on the shelf at full rations and at stretched rations. */
  shelfDays: number; stretchedDays: number;
  /** Days to the next harvest window's end. */
  daysToHarvestEnd: number;
  harvestOpen: boolean;
}

/** The harvest window (day of year) and where we are in it. */
function harvestClock(s: GameState): { toStart: number; toEnd: number; open: boolean } {
  const doy = calendarOf(s.clock).doy, H = seasons(regionFor(s.site)).harvest;
  const toStart = (H[0] - doy + 365) % 365, toEnd = (H[1] - doy + 365) % 365;
  return { toStart, toEnd, open: doy >= H[0] && doy < H[1] };
}

/** The famine facts when a poor harvest is forecast or on, else null. */
export function famineFacts(s: GameState): FamineFacts | null {
  if (!s.disaster.kind || s.clock.t < s.disaster.hitAt) return null;
  const grow = climate(s).grow;
  if (grow > POOR_GROW) return null;
  const hc = harvestClock(s);
  // forecast in the four months before the harvest opens, or while it is open
  if (!hc.open && hc.toStart > FORECAST_DAYS) return null;
  const shelf = daysOfFood(s);
  if (shelf >= SHELF_SHORT_DAYS) return null;
  return { grow, shelfDays: Math.max(0, shelf), stretchedDays: Math.max(0, shelf) / RATION_K, daysToHarvestEnd: hc.toEnd, harvestOpen: hc.open };
}

export function famineText(s: GameState, f: FamineFacts): string {
  const pct = Math.round(f.grow * 100);
  return `${f.harvestOpen ? 'This year\'s harvest is coming in poor' : 'A poor harvest is on the way'}: about ${pct} percent of a normal year. `
    + `The shelf holds ${Math.floor(f.shelfDays)} days of food at full rations (about ${Math.floor(f.stretchedDays)} with rations stretched), and the lean stretch runs past the next harvest. `
    + 'Pick what you will do now. Each can be taken once.';
}

/** Take the free lever (the default when nobody answers). */
function stretchRations(s: GameState): string {
  ensureSurvival(s).ration = { k: RATION_K, until: s.clock.t + RATION_DAYS };
  return STRETCH_LINE;
}

/** Close the card (mutates the draft). */
export function closeCard(s: GameState): void {
  const sv = survivalOf(s);
  if (sv) delete sv.card;
}

// ── the daily step ──

const calm = (s: GameState): boolean => !s.gate.pending && !s.gate.incoming && !s.gate.card && !s.gate.aftermath && !(s.ending && !s.ending.continued);

/** Once a day: time out a stale card, morale for stretched rations, or raise the next card. Returns log lines. */
export function survivalDay(s: GameState): string[] {
  const d = s.disaster;
  if (!d.kind || s.clock.t < d.hitAt) return [];
  const sv = survivalOf(s);
  const out: string[] = [];
  // stretched rations and a quota cost a little spirit a day
  if (sv && (rationK(s) < 1 || quotaBoost(s) > 1)) {
    const n = (rationK(s) < 1 ? 0.35 : 0) + (quotaBoost(s) > 1 ? 0.2 : 0);
    for (const ps of s.personState) if (ps.needs.died == null) ps.needs.morale = Math.max(0, ps.needs.morale - n);
  }
  if (sv?.card) {
    if (s.clock.t - sv.card.since < CARD_DAYS) return out;
    // nobody answered: a famine year takes the free lever, then the card closes
    if (sv.card.kind === 'famine' && sv.card.taken.length === 0) { sv.card.taken.push('stretch'); const line = stretchRations(s); log(s, line); out.push(`You did not decide, so: ${line}`); }
    delete sv.card;
    return out;
  }
  if (!calm(s)) return out;
  const year = yearsSince(s);
  if (sv?.smallYear !== year && smallFamilyCardText(s)) {
    const v = ensureSurvival(s); v.smallYear = year; v.card = { kind: 'small', since: s.clock.t, year, taken: [] };
    return out;
  }
  if (sv?.famineYear !== year) {
    const f = famineFacts(s);
    if (f) { const v = ensureSurvival(s); v.famineYear = year; v.card = { kind: 'famine', since: s.clock.t, year, taken: [] }; }
  }
  return out;
}

/** Whether the card on screen is the small-family one (for the UI). */
export const cardKind = (s: Pick<GameState, 'disaster'>): SurvivalKind | null => survivalOf(s)?.card?.kind ?? null;
