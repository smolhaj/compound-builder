/**
 * The picture behind the gate card (docs/DECISIONS.md, "Every raid shot shows what its caption names"): while the player reads "Trucks at the mailbox. Men get out and
 * spread along the fence" and chooses, the trucks and the men stand there. A `Battle` with no events, held on its first frame (`waiting`): the renderer draws it,
 * the canvas frames it, and it is taken away when the cutscene starts. Presentation only: it is made from the encounter and thrown away, and nothing reads it back.
 *
 * They stand on the road the raid really comes in by (sim/roadSide.ts), outside the gate on the property line. Pure (tested).
 */
import type { GameState } from './state';
import type { Encounter } from './encounters';
import type { Battle, BattleUnit, BattleVehicle } from './battleTypes';
import { isNight, promptView } from './siege';
import { crewStyle, decorateRaiders } from './raiderKinds';
import { onWay, raidRoad, wayIn } from './roadSide';
import { routeAt } from './laneWalk';
import { isFinished } from './construction';
import { isHome } from './blueprints';

const r2 = (n: number): number => Math.round(n * 100) / 100;
/** The most men drawn while they wait (the card says how many there are). */
const MOST = 8;

/** A spot beside a truck instead of in it (where the drive bends, a place off to the side of it is across the truck's bed): out over its nearer side. */
function clearOf(p: { x: number; z: number }, trucks: readonly BattleVehicle[]): { x: number; z: number } {
  let q = p;
  for (const t of trucks) {
    const c = Math.cos(t.rot), s = Math.sin(t.rot), dx = q.x - t.x, dz = q.z - t.z, side = dx * c - dz * s, along = dx * s + dz * c;
    if (Math.abs(side) >= 0.34 || Math.abs(along) >= 0.62) continue;
    const to = side < 0 ? -0.36 : 0.36;
    q = { x: r2(t.x + to * c + along * s), z: r2(t.z - to * s + along * c) };
  }
  return q;
}

/** The crew where the prompt's line says it is, or null when nobody is out on the road (a break-in). */
export function promptScene(s: GameState, e: Pick<Encounter, 'kind' | 'size' | 'id' | 'day' | 'armed' | 'temper'>, hour: number): Battle | null {
  const { picture } = promptView(s, e, hour);
  if (!picture) return null;
  const fin = s.structures.filter(isFinished), h = fin.find(st => isHome(st.kind)) ?? fin[0];
  const home = h ? { x: h.x, z: h.z } : { x: (s.site.home.x0 + s.site.home.x1) / 2, z: (s.site.home.z0 + s.site.home.z1) / 2 };
  const road = raidRoad(s, e.id), way = wayIn(road, home, s.perimeter);
  // outside whatever stands across the drive first: the gate on the property line, or the family's own wall where that is further out
  const line = Math.max(road.gateRd, way.cross?.rd ?? 0), mouth = Math.max(road.mouthRd, line + 1.2);
  const at = (rd: number, lat: number): { x: number; z: number } => { const p = onWay(road, rd, lat); return { x: r2(p.x), z: r2(p.z) }; };
  const truckAt = (rd: number, lat: number): BattleVehicle => { const p = routeAt(road.path, rd); return { kind: 'pickup', ...at(rd, lat), rot: Math.atan2(p.dx, p.dz) }; };
  const front = picture.stop === 'mailbox' ? Math.max(line + 1.5, mouth - 0.4) : picture.stop === 'gate' ? line + 1.9 : Math.max(line + 1.3, (line + mouth) / 2);
  const trucks: BattleVehicle[] = [];
  for (let i = 0; i < picture.trucks; i++) trucks.push(truckAt(front + i * 1.7, i ? 0.22 : 0));
  const n = Math.max(1, Math.min(MOST, e.size)), units: BattleUnit[] = [];
  for (let i = 0; i < n; i++) {
    const sd = i % 2 ? -1 : 1, k = i >> 1;
    // on foot with no truck: a loose column on the road; else out of the cab, to both sides of the nose and along the line
    const p = picture.trucks === 0 ? at(front + 0.7 * i, sd * (0.18 + 0.12 * (i % 3)))
      : picture.stop === 'gate' && i === 0 ? at(line + 0.45, 0)
        : at(Math.max(line + 0.55, front - 0.75 + 0.3 * (i % 3)), sd * (0.55 + 0.62 * k));
    units.push({ id: `r${i}`, side: 'raider', ...clearOf(p, trucks), post: 'open' });
  }
  const night = isNight(hour), bare: Battle = { night, units, events: [], duration: 1 };
  const style = crewStyle(e.kind, e.size, e.temper ?? 'desperate', e.armed ?? true, s.seed * 131 + e.day * 7 + 1);   // (the seed `stageRaid` dresses them by: the same men come on)
  const drest = style ? decorateRaiders(bare, style, 'rushing', night, s.seed * 131 + e.day * 7 + 1) : bare;
  return { night, units: drest.units, events: [], duration: 1, waiting: { toward: home, trucks } };
}
