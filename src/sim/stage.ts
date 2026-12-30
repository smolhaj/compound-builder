/**
 * The settlement stage label (GDS §5.3 "homestead -> compound -> hamlet -> walled village -> small town"), derived from head count, homes and rings.
 * Split out of settlement.ts so opsec.ts can read the stage without a module cycle. Pure (tested in settlement.test.ts).
 */
import { isHome } from './blueprints';
import { isFinished } from './construction';
import { ringCount } from './rings';
import type { GameState } from './state';

export type Stage = 'homestead' | 'compound' | 'hamlet' | 'walled_village' | 'small_town';
export const STAGE_NAME: Record<Stage, string> = { homestead: 'Homestead', compound: 'Compound', hamlet: 'Hamlet', walled_village: 'Walled village', small_town: 'Small town' };
export const STAGE_BLURB: Record<Stage, string> = {
  homestead: 'One family on its own land.',
  compound: 'A household with room for a few more; still easy to miss.',
  hamlet: 'Enough people that decisions are not only yours, and the smoke can be seen.',
  walled_village: 'A community behind a wall: strong, and a target.',
  small_town: 'Districts and a street of houses: a power, and the first thing a warlord looks for.',
};

export interface SizeFacts { heads: number; homes: number; rings: number }

/** The stage for a head count: size sets it, and a village needs a closed wall round it. */
export function stageOf(f: SizeFacts): Stage {
  if (f.heads >= 80 && f.homes >= 12) return 'small_town';
  if (f.heads >= 30 && f.rings >= 1) return 'walled_village';
  if (f.heads >= 15) return 'hamlet';
  if (f.heads >= 8) return 'compound';
  return 'homestead';
}

/** `rings` walks every wall, so it is worked out only when it is read (a stage below 30 heads never asks). */
export function sizeFacts(s: GameState): SizeFacts {
  const heads = s.personState.filter(ps => ps.needs.died == null && !ps.needs.left).length;
  const homes = s.structures.filter(st => isHome(st.kind) && isFinished(st)).length;
  return { heads, homes, get rings() { return ringCount(s); } };
}
export const stageNow = (s: GameState): Stage => stageOf(sizeFacts(s));

