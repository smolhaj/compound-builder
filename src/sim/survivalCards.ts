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
 * A card nobody answers closes by itself after `CARD_DAYS` and changes nothing, so a headless run never hangs and plays exactly as before.
 */
import type { GameState } from './state';
import { calendarOf } from './state';
import { climate } from './effects';
import { seasons } from './regions';
import { regionFor } from './climate';
import { daysOfFood, produce, needOf } from './needs';
import { defenseReport } from './defenseReport';
import { smallFamilyOn } from './smallFamily';
import { smallFamilyWarning } from './smallFamilyWarn';
import { ensureSurvival, survivalOf, rationK, quotaBoost, RATION_K, type SurvivalKind } from './survivalFx';
export * from './survivalFx';

/** Days a card waits before it closes by itself. */
export const STRETCH_LINE = 'Rations are stretched: a little less on every plate until the next harvest is in.';
export const CARD_DAYS = 3;
/** Days after the hit before a yearly advice card may come. */
export const SETTLE_DAYS = 14;
/** Days after a famine card before a second one may come in the same year (only when the food runs out inside 30 days). */
export const FAMINE_AGAIN_DAYS = 120;
/** Morale a head a day while rations are stretched. */
export const MORALE_RATION = 0.15;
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
  /** Why the card is up: a poor harvest forecast, or the shelf and the trusted harvest running out inside 90 days. */
  cause: 'harvest' | 'shelf';
  /** Days from now the shelf plus a cautious share of the harvest run out (Infinity: not within the horizon). */
  runOutDays: number;
}

/** Days from now the shelf plus 80 percent of what the place will grow run out, read forward in ten-day steps over 90 days (the same reading as sim/spendIt.ts pantryOutlook, kept here to stay out of the shop's import graph). */
export function runOutDays(s: GameState): number {
  const need = s.people.reduce((a, p, i) => a + (s.personState[i]?.needs?.died == null ? needOf(p) : 0), 0);
  if (need <= 0) return Infinity;
  let kcal = Math.max(0, daysOfFood(s)) * need;
  for (let d = 0; d < 90; d += 10) {
    const at = { ...s, clock: { ...s.clock, t: s.clock.t + d + 5 } } as GameState;
    kcal += produce(at) * 10 * 0.8 - need * 10;
    if (kcal < 0) return d + 10;
  }
  return Infinity;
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
  if (s.disaster.phase === 'impact') return null;
  const grow = climate(s).grow, hc = harvestClock(s), shelf = daysOfFood(s);
  const base = { grow, shelfDays: Math.max(0, shelf), stretchedDays: Math.max(0, shelf) / RATION_K, daysToHarvestEnd: hc.toEnd, harvestOpen: hc.open };
  // a poor harvest, forecast in the four months before it opens or while it is open, with a shelf that will not carry the year
  if (grow <= POOR_GROW && (hc.open || hc.toStart <= FORECAST_DAYS) && shelf < SHELF_SHORT_DAYS) return { ...base, cause: 'harvest', runOutDays: runOutDays(s) };
  // or any year the shelf and a cautious share of the harvest run out within 90 days (the audit's hunger wipes after thousands of fed days)
  const out = runOutDays(s);
  if (out <= 90 && s.clock.t - s.disaster.hitAt > 14) return { ...base, cause: 'shelf', runOutDays: out };
  return null;
}

export function famineText(_s: GameState, f: FamineFacts): string {
  if (f.cause === 'shelf') return `The shelf and a cautious share of the harvest run out in about ${f.runOutDays} days (${Math.floor(f.shelfDays)} days of food on the shelf now). Pick what you will do now; each can be taken once.`;
  const pct = Math.round(f.grow * 100);
  return `${f.harvestOpen ? 'This year\'s harvest is coming in poor' : 'A poor harvest is on the way'}: about ${pct} percent of a normal year. `
    + `The shelf holds ${Math.floor(f.shelfDays)} days of food at full rations (about ${Math.floor(f.stretchedDays)} with rations stretched), and the lean stretch runs past the next harvest. `
    + 'Pick what you will do now. Each can be taken once.';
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
    const n = (rationK(s) < 1 ? MORALE_RATION : 0) + (quotaBoost(s) > 1 ? 0.2 : 0);
    for (const ps of s.personState) if (ps.needs.died == null) ps.needs.morale = Math.max(0, ps.needs.morale - n);
  }
  if (sv?.card) {
    if (s.clock.t - sv.card.since < CARD_DAYS) return out;
    // nobody answered: the card closes and nothing is done for the player (an earlier build took the free ration lever here; on Cozy seeds 47 and 48 that wiped runs the base build carried to year 30, so it stays a choice)
    delete sv.card;
    return out;
  }
  if (!calm(s)) return out;
  const year = yearsSince(s);
  // (advice about fences and rifles waits until the disaster itself is over: it came up in the hour the fire stood at the door)
  if (sv?.smallYear !== year && s.clock.t - d.hitAt >= SETTLE_DAYS && smallFamilyCardText(s)) {
    const v = ensureSurvival(s); v.smallYear = year; v.card = { kind: 'small', since: s.clock.t, year, taken: [] };
    return out;
  }
  // once a year; and again when four months on the shelf is still draining and runs out inside a month (the audit's hunger wipes after the one card was answered)
  const again = sv?.famineYear === year && sv.famineAt !== undefined && s.clock.t - sv.famineAt >= FAMINE_AGAIN_DAYS;
  if (sv?.famineYear !== year || again) {
    const f = famineFacts(s);
    if (f && (!again || f.runOutDays <= 30)) { const v = ensureSurvival(s); v.famineYear = year; v.famineAt = s.clock.t; v.card = { kind: 'famine', since: s.clock.t, year, taken: [] }; }
  }
  return out;
}

/** Whether the card on screen is the small-family one (for the UI). */
export const cardKind = (s: Pick<GameState, 'disaster'>): SurvivalKind | null => survivalOf(s)?.card?.kind ?? null;
