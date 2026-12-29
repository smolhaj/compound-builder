/**
 * The legacy works' numbers and the hold their stages keep (sim/legacyWorks.ts has the rules; docs/depth/legacy_projects.md the design).
 * A leaf module: sim/construction.ts asks `legacyHold` before it works on a stage, so nothing here may import the building code.
 */
import type { GameState, Structure } from './state';

export type LegacyKind = 'stone_chapel' | 'county_library' | 'observatory';
export const LEGACY_KINDS: readonly LegacyKind[] = ['stone_chapel', 'county_library', 'observatory'];
export const isLegacyKind = (k: string): k is LegacyKind => (LEGACY_KINDS as readonly string[]).includes(k);

export type Stone = 'local' | 'cut';
export type Names = 'founders' | 'lost' | 'hands';
export type Door = 'county' | 'family';

/** One work: under way, or done (`done` set). `id` is its structure. */
export interface LegacyWork {
  id: string; kind: LegacyKind;
  /** Day it was staked, and who began it (person id and the name as it was). */
  begun: number; byId: string | null; by: string;
  /** Stages paid for (0 to 5), money spent, the stage the masons are on and the days they have put into it. */
  paid: number; spent: number; stage: number; days: number;
  stone?: Stone; names?: Names; door?: Door;
  done?: { day: number; year: number; by: string };
  /** The last year its yearly moment was kept. */
  kept?: number;
}

/** What each stage costs the family in cash (masons, quarry, glass, bell, copper) and the least days it takes. */
export interface LegacyStage { usd: number; days: number }
export interface LegacyDef { kind: LegacyKind; name: string; stages: readonly LegacyStage[]; points: number; warning: number }
export const LEGACY: Record<LegacyKind, LegacyDef> = {
  stone_chapel: { kind: 'stone_chapel', name: 'Stone chapel', points: 60, warning: 4, stages: [{ usd: 10_000, days: 25 }, { usd: 45_000, days: 90 }, { usd: 120_000, days: 270 }, { usd: 60_000, days: 150 }, { usd: 55_000, days: 170 }] },
  county_library: { kind: 'county_library', name: 'County library', points: 60, warning: 0, stages: [{ usd: 12_000, days: 30 }, { usd: 63_000, days: 110 }, { usd: 150_000, days: 300 }, { usd: 70_000, days: 170 }, { usd: 85_000, days: 220 }] },
  observatory: { kind: 'observatory', name: 'Hilltop observatory', points: 60, warning: 3, stages: [{ usd: 10_000, days: 25 }, { usd: 50_000, days: 100 }, { usd: 130_000, days: 260 }, { usd: 90_000, days: 190 }, { usd: 140_000, days: 200 }] },
};
/** The five payments to the masons together (cut stone). */
export const masonsUsd = (kind: LegacyKind): number => LEGACY[kind].stages.reduce((a, s) => a + s.usd, 0);
export const STAGE_MASONRY: ReadonlySet<number> = new Set([1, 2]);   // the footing and the walls: laid stone, which waits for spring
/** Stone off the place: the share of the footing's and the walls' price, and how much longer they take. */
export const LOCAL = { USD: 0.8, DAYS: 1.35 } as const;

export const worksOf = (s: Pick<GameState, 'legacy'>): readonly LegacyWork[] => s.legacy?.works ?? [];
export const workOf = (s: Pick<GameState, 'legacy'>, id: string): LegacyWork | undefined => s.legacy?.works.find(w => w.id === id);

export const stageUsd = (w: Pick<LegacyWork, 'kind' | 'stone'>, i: number): number => Math.round(LEGACY[w.kind].stages[i].usd * (w.stone === 'local' && STAGE_MASONRY.has(i) ? LOCAL.USD : 1));
export const stageDays = (w: Pick<LegacyWork, 'kind' | 'stone'>, i: number): number => Math.round(LEGACY[w.kind].stages[i].days * (w.stone === 'local' && STAGE_MASONRY.has(i) ? LOCAL.DAYS : 1));

/** The question the work waits on now, or null. The stone is chosen before the footing; the names and the door before the last stage. */
export function openChoice(w: LegacyWork, stage: number): 'stone' | 'names' | 'door' | null {
  if (w.done) return null;
  if (stage >= 1 && !w.stone) return 'stone';
  if (stage >= 4 && !w.names) return 'names';
  if (stage >= 4 && !w.door) return 'door';
  return null;
}
/** The stage is paid for, its questions are answered. */
export const stageReady = (w: LegacyWork, stage: number): boolean => w.paid > stage && openChoice(w, stage) === null;
/** The share of a stage's work the masons' days have earned (0 to 1). */
export const earnedShare = (w: LegacyWork, stage: number): number => (w.stage === stage ? Math.min(1, w.days / stageDays(w, stage)) : 0);

/** Hours the masons' days still leave room for on this stage (Infinity: not a legacy work under way), so one long day of many hands never runs ahead of them. */
export function legacyRoom(s: Pick<GameState, 'legacy'>, st: Pick<Structure, 'id' | 'stage' | 'done'>, hours: number): number {
  const w = s.legacy ? workOf(s, st.id) : undefined;
  if (!w || w.done) return Infinity;
  const share = earnedShare(w, st.stage);
  return share >= 1 ? Infinity : Math.max(0, hours * share - st.done);
}

const usd = (n: number): string => `$${n.toLocaleString('en-US')}`;
/** A pace or a payment the building waits on (null: work can go on). `hours` is the stage's person-hours. A finished work that lost its roof is mended like any building. */
export function legacyHold(s: Pick<GameState, 'legacy'>, st: Pick<Structure, 'id' | 'kind' | 'stage' | 'done'>, hours: number): string | null {
  if (!s.legacy || !isLegacyKind(st.kind)) return null;
  const w = workOf(s, st.id);
  if (!w || w.done) return null;
  const q = openChoice(w, st.stage);
  if (q) return q === 'stone' ? 'Choose the stone first (Years, Works)' : q === 'names' ? 'Choose whose names go on the stone (Years, Works)' : 'Decide who the door is open to (Years, Works)';
  if (w.paid <= st.stage) return `The masons wait to be paid ${usd(stageUsd(w, st.stage))} for this stage (Years, Works)`;
  const share = earnedShare(w, st.stage);
  if (share >= 1 || st.done < hours * share - 1e-6) return null;
  return `${PACE}: day ${Math.floor(w.days)} of ${stageDays(w, st.stage)} on this stage`;
}
export const PACE = 'At the masons\' pace';
/** Held only by the calendar: nothing for the player to do. */
export const isPaceHold = (why: string | null): boolean => !!why && why.startsWith(PACE);
/** A work whose next stage is unpaid or unanswered: its materials are not wanted yet, so it is not a stalled project. */
export const legacyIdle = (s: Pick<GameState, 'legacy'>, st: Pick<Structure, 'id' | 'stage'>): boolean => { const w = workOf(s, st.id); return !!w && !w.done && !stageReady(w, st.stage); };
