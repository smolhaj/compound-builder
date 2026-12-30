/**
 * Is a spot by a gate, or by the fence or wall? A caption that puts the crew "at the gate" or "along the fence" is only true with somebody of it there (sim/captionShows.ts).
 * Gates: those in the family's own walls and the ones on the property line. Pure (tested).
 */
import { PERIMETER, runFinished, type Pt } from '../../sim/perimeter';
import type { GameState } from '../../sim/state';
import { approachesOf } from '../../sim/roadSide';
import { pointAtArc } from '../perimeter/gateKitLayout';

/** "At" is within this far (units): 80 ft of a gate, 100 ft of the line. */
export const AT_GATE = 4, AT_LINE = 5;

export function nearLine(game: () => GameState): { gate: (x: number, z: number) => boolean; wall: (x: number, z: number) => boolean } {
  let of: GameState | null = null, gates: Pt[] = [], runs: Array<readonly Pt[]> = [];
  const read = (): void => {
    const g = game(); if (of === g) return;
    of = g;
    const up = g.perimeter.filter(r => runFinished(r) && PERIMETER[r.kind].height > 0 && PERIMETER[r.kind].blocks.people > 0 && !PERIMETER[r.kind].egressOnly);
    runs = up.map(r => r.pts);
    gates = [...approachesOf(g).map(a => a.gate), ...up.flatMap(r => r.gates.map(q => pointAtArc(r.pts, q.at)))];
  };
  const seg = (x: number, z: number, a: Pt, b: Pt): number => { const dx = b[0] - a[0], dz = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * k, z - a[1] - dz * k); };
  return {
    gate: (x, z) => { read(); return gates.some(q => Math.hypot(q[0] - x, q[1] - z) < AT_GATE); },
    wall: (x, z) => { read(); return runs.some(p => p.some((q, i) => i > 0 && seg(x, z, p[i - 1], q) < AT_LINE)); },
  };
}
