/**
 * A moat may not be dug through something already standing: the wet bank (bed, batter, crest and the cut face, `MOAT_BANK` out from the
 * center line) would flood its foot. Pure. The tool refuses the line and names the building; the structure's own footprint comes from the kit.
 */
import { KIT, footprint } from '../buildkit/kit';
import type { Pt } from '../../sim/perimeter';
import type { Structure } from '../../sim/state';
import { MOAT } from './moatChannel';

/** Center line to the outer edge of the bank (units, 1 = 20 ft): the bed, the wet batter at its full water level, the crest and a little of the cut face. */
export const MOAT_BANK = MOAT.bedHalf + MOAT.wetRun * MOAT.waterMax + 0.45;

const STEP = 0.2;

/** The first structure whose footprint (plus the bank) the moat line `pts` touches, or null. Underground rooms and ground-cover pieces are not in the way. */
export function moatStructureClash(structures: readonly Pick<Structure, 'id' | 'kind' | 'x' | 'z' | 'rot'>[], pts: readonly Pt[]): { id: string; kind: string; name: string } | null {
  if (pts.length < 2) return null;
  const rects = structures.flatMap(st => {
    const def = KIT[st.kind];
    if (!def || def.level === 'underground' || def.level === 'cover') return [];
    const f = footprint(def, st.x, st.z, st.rot, false);
    return [{ st, def, x0: f.x0 - MOAT_BANK, x1: f.x1 + MOAT_BANK, z0: f.z0 - MOAT_BANK, z1: f.z1 + MOAT_BANK }];
  });
  if (!rects.length) return null;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / STEP));
    for (let k = 0; k <= n; k++) {
      const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
      const r = rects.find(q => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1);
      if (r) return { id: r.st.id, kind: r.st.kind, name: r.def.name };
    }
  }
  return null;
}

/** The refusal text for the tool, or null. */
export function moatClashProblem(structures: readonly Pick<Structure, 'id' | 'kind' | 'x' | 'z' | 'rot'>[], pts: readonly Pt[]): string | null {
  const c = moatStructureClash(structures, pts);
  return c ? `the moat would flood the ${c.name.toLowerCase()}: run the line around it (about ${Math.round(MOAT_BANK * 20)} ft clear)` : null;
}
