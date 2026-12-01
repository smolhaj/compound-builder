/**
 * Mid-game attrition recovery (docs/DECISIONS.md 2026-12-01 "Attrition recovery"). Two small levers, both pure, seeded and capped, both read
 * through the gate (`encounters.gateDay`), neither a second raid or joiner system:
 *
 *  Rebuilding window  after a wave is HELD (the line stood), the crews pull back: raids and threat rolls at the gate are paused for a calm of
 *                     N days that grows with the size of the wave (`calmDays`), so a place that just paid for a hard fight gets to bury, mend
 *                     and restock before the next crew. The wave clock is pushed back the same days (`sim/waves.nextWaveDay` is raised to the
 *                     end of the calm); nothing else about the schedule changes. A wave that broke the line starts no calm.
 *  Word gets out      a place that is hard to get at (fortress reputation, sim/reputation.ts), fed, at peace with its neighbors and with a bed to
 *                     spare draws the occasional family on the county road. It is an ordinary `arrival` card (the same vetting questions, trial
 *                     stay and insider risk as any stranger, sim/newcomers.ts, sim/insider.ts, sim/joinerHome.ts) with one line saying why they
 *                     came. The rate rises with the drain (more people gone than the place has had at its peak) and falls to nothing when there
 *                     is no room, no food, a raid in the last days, or the place is already full. Capped per year and by a minimum gap.
 *
 * Difficulty is one weight each (`RECOVERY`): Cozy kinder, Hardcore a smaller effect (a shorter calm, fewer, slower arrivals), so the recovery
 * loop does not trivialize it. The dome rule (sim/domeShelter.ts) is untouched: nothing here hurts or takes a person, and a dome only ever
 * covers more of what comes; the arrivals still pass the card.
 */
import { mulberry32 } from './rng';
import type { Difficulty } from './difficulty';
import { hardness, goodRecord, type Look } from './reputation';
import { daysOfFood } from './needs';
import { cachedPlan } from './housing';
import { makeThreat, type Encounter } from './encounters';
import type { GameState } from './state';

/** What the run saves (absent on an old save: nothing recorded, nothing owed). */
export interface Recover {
  /** `gate.raidsHeld` as last seen, so a newly held raid is noticed once. */
  heldSeen: number;
  /** The wave that came last (size, day), until its outcome is read. */
  waveSize: number; waveDay: number;
  /** The first day raids resume after a calm (0 or past: none). */
  calmUntil: number;
  /** The most people the place has had alive at once. */
  peak: number;
  /** Days families came because word got out (only the last year is kept). */
  words: number[];
}
export const newRecover = (): Recover => ({ heldSeen: 0, waveSize: 0, waveDay: -1, calmUntil: 0, peak: 0, words: [] });
export const recoverOf = (s: GameState): Recover => (s.gate.recover ??= newRecover());

/** Every number here is tunable (named so they can be tuned together). */
export const RECOVERY = {
  /** Calm: days = BASE + PER_HEAD x crew size, at most CAP, times the difficulty weight. Only for a wave that was held, read within READ_DAYS of its arrival. */
  CALM_BASE: 5, CALM_PER_HEAD: 2, CALM_CAP: 45, READ_DAYS: 12,
  /** Word: chance a day at every good condition, before the weights below. */
  RATE: 0.03,
  /** Days after the hit before word can spread, minimum days between families, and the days a raid keeps people away. */
  START: 21, GAP: 14, RAID_SHY: 10,
  /** Food (days in the larder) at which the road calls it fed; below FED_MIN nobody comes. */
  FED_FULL: 30, FED_MIN: 8,
  /** The place stops drawing people at this many alive (the drain counts toward the peak): the cap on people, not on arrivals. */
  FULL: 12,
  /** The drain bonus: up to this share more at a place that has lost most of its peak. */
  DRAIN: 0.8,
} as const;
/** Difficulty weights: calm length, arrival rate, arrivals a year (Hardcore is the small effect). */
export const RECOVERY_WEIGHT: Record<Difficulty, { calm: number; rate: number; year: number }> = {
  cozy: { calm: 1.25, rate: 1.2, year: 4 },
  standard: { calm: 1, rate: 1, year: 3 },
  hardcore: { calm: 0.4, rate: 0.4, year: 1 },
};
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const living = (s: GameState): number => s.personState.filter(p => p.needs.died == null && !p.needs.left && !p.needs.taken).length;

/** Days of calm after a held wave of `size` heads at a difficulty. */
export function calmDays(size: number, d: Difficulty | undefined): number {
  const w = RECOVERY_WEIGHT[d ?? 'standard'].calm;
  return Math.round(Math.min(RECOVERY.CALM_CAP, RECOVERY.CALM_BASE + RECOVERY.CALM_PER_HEAD * Math.max(0, size)) * w);
}

/** Is the rebuilding window open on this day? */
export const inCalm = (s: GameState, day: number): boolean => day < (s.gate.recover?.calmUntil ?? 0);

/** Called by `gateDay` when a wave arrives: remember it until the fight is read. */
export function noteWave(s: GameState, size: number, day: number): void {
  const r = recoverOf(s);
  r.waveSize = size; r.waveDay = day; r.heldSeen = s.gate.raidsHeld;
}

/** Once a day: track the peak, and open the calm when the wave just fought was held. Returns a log line when it opens. */
export function recoverDay(s: GameState, day: number): string | null {
  const g = s.gate, r = recoverOf(s);
  r.peak = Math.max(r.peak, living(s));
  r.words = r.words.filter(d => day - d < 365);
  if (g.raidsHeld > r.heldSeen) {
    r.heldSeen = g.raidsHeld;
    if (r.waveSize > 0 && day - r.waveDay <= RECOVERY.READ_DAYS) {
      const n = calmDays(r.waveSize, s.disaster.difficulty);
      r.waveSize = 0;
      if (n > 0) {
        r.calmUntil = Math.max(r.calmUntil, day + n);
        return `The crews have pulled back. The county is quiet for a while (about ${n} days): bury, mend and restock before the next one.`;
      }
    }
  } else if (r.waveSize > 0 && day - r.waveDay > RECOVERY.READ_DAYS) r.waveSize = 0;   // a wave that broke the line starts no calm
  return null;
}

export interface WordRead {
  /** Chance of a family today (0 when something rules it out), and the reason when it is 0. */
  rate: number; why: string | null;
  /** The weights, for the Board and the tests. */
  parts: { hard: number; standing: number; fed: number; drain: number; calm: number; weight: number };
}

/** How likely a family is to come today because word got out; pure of dice. */
export function wordRead(s: GameState, day: number, look: Look): WordRead {
  const r = recoverOf(s), d = s.disaster, w = RECOVERY_WEIGHT[d.difficulty ?? 'standard'];
  const parts = { hard: 0, standing: 0, fed: 0, drain: 0, calm: 0, weight: w.rate };
  const no = (why: string): WordRead => ({ rate: 0, why, parts });
  if (!d.kind || s.clock.t < d.hitAt + RECOVERY.START) return no('too soon after the hit');
  const alive = living(s);
  if (alive <= 0) return no('nobody left');
  if (alive >= RECOVERY.FULL) return no('the place is full');
  if (r.words.length >= w.year) return no('enough families this year');
  if (r.words.length && day - r.words[r.words.length - 1] < RECOVERY.GAP) return no('one family just came');
  const lastRaid = s.gate.waves?.last ?? -1e9;
  if (day - lastRaid < RECOVERY.RAID_SHY && !inCalm(s, day)) return no('a raid just hit the road');
  if (s.gate.incoming) return no('a raid is on its way');
  const food = daysOfFood(s);
  if (food < RECOVERY.FED_MIN) return no('not enough food to be known for it');
  if (cachedPlan(s).bedsFree < 1) return no('no bed to spare');
  const { hard } = hardness(s, look);
  parts.hard = 0.4 + 0.6 * hard;
  const home = s.neighbors.filter(n => n.status === 'home' && n.members > 0);
  const good = home.length ? clamp(home.reduce((a, n) => a + n.disposition, 0) / home.length / 70, -1, 1) : 0;
  parts.standing = 0.7 + 0.3 * (clamp(goodRecord(s), -1, 1) + good);   // 0.1 to 1.3
  parts.fed = clamp((food - RECOVERY.FED_MIN) / (RECOVERY.FED_FULL - RECOVERY.FED_MIN));
  parts.drain = 1 + RECOVERY.DRAIN * clamp((r.peak - alive) / Math.max(1, r.peak));
  parts.calm = inCalm(s, day) ? 1.25 : 1;
  const rate = RECOVERY.RATE * w.rate * parts.hard * Math.max(0, parts.standing) * parts.fed * parts.drain * parts.calm;
  return { rate, why: null, parts };
}

/** A family at the gate because word got out, or null. Deterministic in the seed and the day. */
export function wordDay(s: GameState, day: number, look: Look): Encounter | null {
  const rd = wordRead(s, day, look);
  if (rd.rate <= 0 || mulberry32(s.seed * 6113 + day * 37 + 11)() >= rd.rate) return null;
  const r = mulberry32(s.seed * 6131 + day * 41 + 3);
  const e = makeThreat('arrival', r, `e${s.nextId++}`, day, s);
  const why = rd.parts.hard >= 0.7 ? 'that it is hard to get at' : rd.parts.fed >= 0.8 ? 'that these people eat' : 'that there is room';
  e.title = `Word got out: ${e.title[0].toLowerCase()}${e.title.slice(1)}`;
  e.dossier = [`They heard on the county road ${why} and walked the rest of the way.`, ...e.dossier];
  const rec = recoverOf(s);
  rec.words.push(day);
  return e;
}

/** One Board line about the recovery levers, or null when neither is doing anything. */
export function recoveryLine(s: GameState, day: number, look: Look): string | null {
  if (inCalm(s, day)) return `Rebuilding window: raids are paused for ${Math.max(1, (s.gate.recover?.calmUntil ?? 0) - day)} more days.`;
  const rd = wordRead(s, day, look);
  if (rd.rate > 0) return 'Word is getting out: a family may come looking for a safe place.';
  return null;
}
