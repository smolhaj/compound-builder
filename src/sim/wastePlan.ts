/**
 * Toilet and trash plan (docs/sanitation/waste_plan.md). Standard only, pure.
 * While the flush works nothing happens. When it stops (no sound septic, or
 * water ran short or came by the bucket yesterday) the family uses the privy
 * or a bucket; when the county trash service stops (deliveries track below a
 * half) trash piles up. A bad plan builds fouling over days: dysentery risk,
 * flies and rats in the sacks, a morale cost; a warning comes first, and
 * everything decays once the plan is fixed.
 */
import { isFinished } from './construction';
import { standardArms } from './armsKeeping';
import { sound } from './improvements';
import type { GameState } from './state';

export type ToiletPlan = 'pit' | 'compost';
export type TrashPlan = 'burn' | 'pit';
export interface Waste { toilet: ToiletPlan; trash: TrashPlan; load: number; trashLoad: number; warnedAt?: number; day: number }

export const WASTE = {
  SPAN: 30, DECAY: 0.4, FLUSH_DECAY: 4, PRIVY_SEATS: 6, BUCKET_HANDLED: 0.4, PIT_HANDLED: 0.9, COMPOST_HANDLED: 1, COMPOST_BARE: 0.5,
  COVER_BALES_PER_PERSON_DAY: 0.02, BURN: 0.85, TRASH_PIT: 0.7, WARN: 0.25, DISEASE: 0.006, MORALE: 6, MORALE_FROM: 0.1,
  PESTS: 5, COMPOST_SEEP: 0.2, WARN_EVERY_DAYS: 20,
} as const;

export const wasteOn = (s: GameState): boolean => standardArms(s);
export const newWaste = (): Waste => ({ toilet: 'pit', trash: 'burn', load: 0, trashLoad: 0, day: -1 });
export function wasteOf(s: GameState): Waste { s.waste ??= newWaste(); return s.waste; }
const read = (s: GameState): Waste => s.waste ?? newWaste();

const livingCount = (s: GameState): number => s.people.filter((_, i) => { const n = s.personState[i]?.needs; return n && n.died == null && !n.taken && !n.left; }).length;
const privies = (s: GameState): number => s.structures.filter(x => x.kind === 'outhouse' && !x.unplaced && isFinished(x)).length;

/** Do the toilets flush today: a sound septic on the place, and yesterday's water was not short or hauled by the bucket. */
export function flushing(s: GameState): boolean {
  const septic = s.structures.some(x => x.kind === 'septic' && !x.unplaced && isFinished(x) && sound(x, 'septic'));
  const u = s.utilities;
  return septic && !u.hauling && u.report.shortL <= 0 && (u.report.waterL > 0 || u.report.storedL > 0);
}
/** Does the county still take the trash (the roads and the dump are open)? */
export const trashService = (s: GameState): boolean => s.disaster.tracks.deliveries >= 0.5;
const burnBan = (s: GameState): boolean => s.disaster.kind === 'wildfire' && s.clock.t >= s.disaster.hitAt;

const unit = (v: number) => Math.max(0, Math.min(1, v));
/** 0 to 1 fouling from the toilet side and the trash side. */
export const toiletFouling = (s: GameState): number => (wasteOn(s) ? unit(read(s).load / WASTE.SPAN) : 0);
export const trashFouling = (s: GameState): number => (wasteOn(s) ? unit(read(s).trashLoad / WASTE.SPAN) : 0);
export const fouling = (s: GameState): number => Math.max(toiletFouling(s), trashFouling(s));
/** Flies near the privy and rats near the trash, 0 to 1. */
export const vermin = (s: GameState): number => unit(0.7 * trashFouling(s) + 0.4 * toiletFouling(s));
/** Daily dysentery chance from the waste plan (joins sim/medical.ts dysenteryBase). */
export const wasteDisease = (s: GameState): number => WASTE.DISEASE * toiletFouling(s);
/** Morale taken off every person's target. */
export const wasteMorale = (s: GameState): number => { const f = fouling(s); return f > WASTE.MORALE_FROM ? -WASTE.MORALE * f : 0; };
/** Pantry multiplier on the mice rate (traps halve it). */
export const pantryPests = (s: GameState): number => (wasteOn(s) ? vermin(s) * WASTE.PESTS * (s.shelf.traps > 0 || s.stock.traps >= 1 ? 0.5 : 1) : 0);
/** How much of the privy's seepage still reaches a well (a compost bin seals it). */
export const privySeep = (s: GameState): number => (wasteOn(s) && read(s).toilet === 'compost' ? WASTE.COMPOST_SEEP : 1);

/** Share of today's toilet waste handled (1 = all). */
export function toiletHandled(s: GameState, coverOk: boolean): number {
  const n = Math.max(1, livingCount(s)), seats = Math.min(n, privies(s) * WASTE.PRIVY_SEATS);
  const w = read(s), seat = w.toilet === 'compost' ? (coverOk ? WASTE.COMPOST_HANDLED : WASTE.COMPOST_BARE) : WASTE.PIT_HANDLED;
  return (seats * seat + (n - seats) * WASTE.BUCKET_HANDLED) / n;
}
export function trashHandled(s: GameState): number {
  const w = read(s);
  return w.trash === 'burn' ? (burnBan(s) ? WASTE.TRASH_PIT : WASTE.BURN) : WASTE.TRASH_PIT;
}

/** Once a day (Standard): the load, the cover material, the warning. Returns log lines. */
export function wasteDay(s: GameState): string[] {
  if (!wasteOn(s) || !s.disaster.kind || s.clock.t < s.disaster.hitAt) return [];   // peacetime: the family has town services and the weekender phase
  const w = wasteOf(s), out: string[] = [], n = livingCount(s), day = Math.floor(s.clock.t);
  if (w.day === day) return out;
  w.day = day;
  if (flushing(s)) w.load = Math.max(0, w.load - WASTE.FLUSH_DECAY);
  else {
    let coverOk = true;
    if (w.toilet === 'compost' && privies(s) > 0) {
      const need = n * WASTE.COVER_BALES_PER_PERSON_DAY;
      if (s.stock.hay >= need) s.stock.hay -= need; else { coverOk = false; s.stock.hay = 0; }
    }
    w.load = Math.min(WASTE.SPAN * 2, Math.max(0, w.load + n * (1 - toiletHandled(s, coverOk)) - WASTE.DECAY));
  }
  const tr = trashService(s) ? 0 : n * (1 - trashHandled(s));
  w.trashLoad = Math.min(WASTE.SPAN * 2, Math.max(0, w.trashLoad + tr - WASTE.DECAY - (trashService(s) ? WASTE.FLUSH_DECAY : 0)));
  const f = fouling(s);
  if (f >= WASTE.WARN && (w.warnedAt === undefined || day - w.warnedAt >= WASTE.WARN_EVERY_DAYS)) { w.warnedAt = day; out.push(`${wasteLine(s)} ${wasteFix(s)}`); }
  if (f < WASTE.WARN / 2) w.warnedAt = undefined;
  return out;
}

/** What is going on, in one plain line. */
export function wasteLine(s: GameState): string {
  const t = toiletFouling(s), r = trashFouling(s);
  if (t >= r) return t >= WASTE.WARN ? (flushing(s) ? 'The toilets are backed up.' : 'The toilets are not keeping up: flies around the privy and a smell on the wind.') : 'Waste is handled.';
  return 'Trash is piling up: flies, and rats working at the sacks.';
}
/** The cheapest fix, in one sentence. */
export function wasteFix(s: GameState): string {
  const t = toiletFouling(s), r = trashFouling(s);
  if (t >= r) {
    if (privies(s) * WASTE.PRIVY_SEATS < livingCount(s)) return 'Build another privy: a bucket and bags is the worst plan for a house this size.';
    if (read(s).toilet === 'compost' && s.stock.hay < 1) return 'The compost toilet is out of cover (hay or straw): stock a few bales or switch to the pit.';
    return 'Dig the privy away from the well and keep hand soap on the shelf.';
  }
  return burnBan(s) ? 'No burning during a wildfire: switch to the trash pit.' : 'Keep burning or digging: the pile shrinks once it is covered each day.';
}

export interface WasteReadout { line: string; fix: string | null; level: 'ok' | 'watch' | 'bad'; flushing: boolean; trashService: boolean; toilet: ToiletPlan; trash: TrashPlan; toiletPct: number; trashPct: number }
/** What the Utilities page shows (null off Standard). */
export function wasteReadout(s: GameState): WasteReadout | null {
  if (!wasteOn(s)) return null;
  const f = fouling(s), w = read(s);
  return { line: wasteLine(s), fix: f >= WASTE.WARN / 2 ? wasteFix(s) : null, level: f >= 0.6 ? 'bad' : f >= WASTE.WARN ? 'watch' : 'ok', flushing: flushing(s), trashService: trashService(s), toilet: w.toilet, trash: w.trash, toiletPct: Math.round(toiletFouling(s) * 100), trashPct: Math.round(trashFouling(s) * 100) };
}

export function setWastePlan(s: GameState, what: { toilet?: ToiletPlan; trash?: TrashPlan }): void {
  const w = wasteOf(s);
  if (what.toilet) w.toilet = what.toilet;
  if (what.trash) w.trash = what.trash;
}
