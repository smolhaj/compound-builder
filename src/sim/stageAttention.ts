/**
 * What the settlement stage does to how much the county notices you and how hard it comes (GDS §5.3: "each stage also raises visibility and
 * threat attention: a town is a target, but also a power"). Before, only the head count fed OPSEC and raid size; the stage label (homestead,
 * compound, hamlet, walled village, small town) was a readout. Now it feeds three things, all read from the derived stage (nothing saved):
 *
 *  visibility   points on the OPSEC exposure (opsec.ts `stage` source): a bigger place shows from the road, with its smoke, its wall and its traffic
 *  attention    a multiplier on raidPressure (how often they come and how many look)
 *  crew         a multiplier on a raiding crew's size at the gate (encounters.ts), so the bigger place draws the bigger crew
 *
 * Difficulty only scales the part above a homestead, in the order Cozy < Standard < Hardcore, so Cozy never feels a bigger place more than
 * Standard does (tested). A homestead is exactly the old game at every difficulty. Pure.
 */
import type { Stage } from './stage';
import { stageNow } from './stage';
import type { GameState } from './state';

/** How much of the stage's pull each difficulty feels (Standard is the intended game). */
export const STAGE_WEIGHT: Record<string, number> = { cozy: 0.5, standard: 1, hardcore: 1.5 };

/** Exposure points a stage adds (before the weight), the pressure multiplier and the crew-size multiplier (at Standard). */
export const STAGE_PULL: Record<Stage, { visibility: number; attention: number; crew: number }> = {
  homestead: { visibility: 0, attention: 1, crew: 1 },
  compound: { visibility: 2, attention: 1.03, crew: 1 },
  hamlet: { visibility: 5, attention: 1.07, crew: 1.05 },
  walled_village: { visibility: 9, attention: 1.12, crew: 1.12 },
  small_town: { visibility: 14, attention: 1.2, crew: 1.25 },
};

const weight = (s: Pick<GameState, 'disaster'>): number => STAGE_WEIGHT[s.disaster?.difficulty ?? 'standard'] ?? 1;

export interface StageAttention { stage: Stage; visibility: number; attention: number; crew: number }

/** The stage's pull on this game at its difficulty. */
export function stageAttentionOf(stage: Stage, s: Pick<GameState, 'disaster'>): StageAttention {
  const w = weight(s), p = STAGE_PULL[stage];
  return { stage, visibility: Math.round(p.visibility * w * 10) / 10, attention: 1 + (p.attention - 1) * w, crew: 1 + (p.crew - 1) * w };
}

export const stageAttention = (s: GameState): StageAttention => stageAttentionOf(stageNow(s), s);
