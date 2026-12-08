/**
 * Seasonal rhythm cues (docs/depth/regions.md): the stretch of the year the place is in, said plainly, from the
 * region's own frost dates. Pure, derived from the date alone (no saved state); the world already draws frost, mud,
 * snow and foliage, this tells the player what it means. A cue changes on a known day, so the engine logs it once.
 */
import { calendarOf, type GameState } from './state';
import { regionFor } from './climate';
import type { RegionDef } from './regions';

export type CueId = 'deep_winter' | 'thaw' | 'frost_watch' | 'planting' | 'growing' | 'harvest' | 'first_frost' | 'late_fall';
export interface SeasonCue { id: CueId; label: string; text: string; tone: 'good' | 'warn' | null; from: number; to: number }

const wrap = (d: number): number => ((Math.round(d) - 1) % 365 + 365) % 365 + 1;
const inSpan = (doy: number, from: number, to: number): boolean => (from <= to ? doy >= from && doy <= to : doy >= from || doy <= to);

/** The year's cues for a region, in order, each with its first and last day. They tile the year. */
export function cuesOf(r: RegionDef): SeasonCue[] {
  const [last, first] = r.frost, snowy = r.snowCm >= 40;
  const L = (id: CueId, label: string, from: number, to: number, text: string, tone: SeasonCue['tone'] = null): SeasonCue => ({ id, label, from: wrap(from), to: wrap(to), text, tone });
  const thaw0 = last - 24, frost0 = last - 8, plant0 = last + 8, grow0 = last + 45, harv0 = first - 38, ff0 = first - 7, late0 = first + 7, win0 = first + 32;
  return [
    snowy
      ? L('thaw', 'Mud season', thaw0, frost0 - 1, 'The thaw has the ground soft and the drive rutted. Wait to sow, keep boots at the door, and expect a late frost.', 'warn')
      : L('thaw', 'Late winter', thaw0, frost0 - 1, 'Days lengthen and the ground wakes. Seed orders and pruning now; sowing waits for the last frost.'),
    L('frost_watch', 'Last-frost watch', frost0, plant0 - 1, 'A hard frost can still take blossoms and seedlings. Cover the tender plants on clear, still nights.', 'warn'),
    L('planting', 'Planting weather', plant0, grow0 - 1, 'The soil is warm enough. Sowing, the garden and the first hay cutting are on.', 'good'),
    L('growing', 'Growing season', grow0, harv0 - 1, 'Weed, water and watch the fields; preserving starts as the garden comes in.'),
    L('harvest', 'Harvest light', harv0, ff0 - 1, 'Low gold light and full fields. Dig, thresh and store before the first frost.', 'good'),
    L('first_frost', 'First-frost watch', ff0, late0 - 1, 'The first killing frost is due. Pick the tender crops and bring the potted herbs in.', 'warn'),
    L('late_fall', 'Late fall', late0, win0 - 1, snowy ? 'Leaves down, the woodpile and hay put up, animals under a roof before the snow.' : 'Leaves down and the days short. Plant garlic, finish the woodpile and mulch the beds.'),
    L('deep_winter', snowy ? 'Deep winter' : 'Winter', win0, thaw0 - 1, snowy ? 'Snow on the ground and the longest nights. Wood, feed and the stores carry the family through.' : 'The cool, dormant months. Mend, plan and keep the stores in order.'),
  ];
}

/** The cue for a day of the year. */
export function cueOn(r: RegionDef, doy: number): SeasonCue {
  const all = cuesOf(r);
  return all.find(c => inSpan(doy, c.from, c.to)) ?? all[all.length - 1];
}

/** Today's cue and what comes next, with the days until it. */
export function seasonCue(s: GameState): { cue: SeasonCue; next: SeasonCue; days: number } {
  const r = regionFor(s.site), { doy } = calendarOf(s.clock), all = cuesOf(r);
  const cue = cueOn(r, doy), i = all.indexOf(cue), next = all[(i + 1) % all.length];
  return { cue, next, days: (next.from - doy + 365) % 365 || 365 };
}

/** One log line on the day a cue begins. */
export function seasonCueDay(s: GameState): string[] {
  const r = regionFor(s.site), { doy } = calendarOf(s.clock);
  const was = cueOn(r, wrap(doy - 1)), now = cueOn(r, doy);
  return was.id === now.id ? [] : [`${now.label}. ${now.text}`];
}

const sstep = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Harvest light, 0 to 1: eases in over the 12 days before the harvest weeks, holds, and eases out after the first frost. Smooth, so the grade never jumps. */
export function harvestGlow(r: RegionDef, doy: number): number {
  const first = r.frost[1], from = first - 38, to = first + 4;
  return sstep(from - 12, from, doy) * (1 - sstep(to, to + 14, doy));
}
