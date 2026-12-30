/** The walled family the road-lead tests play. */
import { newGame, type GameState } from './state';
import { planRun } from './perimeter';
import type { Encounter } from './encounters';

export function world(seed = 3, kind: 'grid_down' | 'pandemic' = 'grid_down'): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind, difficulty: 'cozy' });
  g.money = 1_200_000;
  const r = planRun(g, 'container_wall', [[0, 0], [20, 0], [20, 20], [0, 20], [0, 0]]);
  r.done = r.hours; r.supplied = true; r.finishedAt = 0;
  return g;
}
export const pickStance = (e: Encounter) => e.stances[0];
