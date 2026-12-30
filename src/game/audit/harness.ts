/**
 * Headless world harness for geometry audits: builds the real HomesteadWorld (no WebGL: a stub WorldScene and a fake canvas
 * DOM), stakes and finishes a compound on it through the sim's own build functions, syncs the layers as GameCanvas does and
 * returns the scene for the audits in `worldAudit.ts`.
 */
import { creekOff } from '../../sim/creekLine';
import { installFakeDom } from './fakeDom';
import * as THREE from 'three';
import { HomesteadWorld } from '../HomesteadWorld';
import { newGame, hourOf, type GameState } from '../../sim/state';
import { homeOutsideForty, type Site } from '../../sim/site';
import { parcelFor, roadPlanFor } from '../../sim/roadState';
import { pickCamp } from '../parcel/campSpot';
import { accessFromPlan, distToLine } from '../region/access';
import { ownsAt } from '../../sim/land';
import { KIT, domeCuts, footprint, snapCenter, type SiteQuery } from '../buildkit/kit';
import { siteProblem } from '../buildkit/underground';
import { padClash } from '../buildkit/padRules';
import { planStructure, planProblem } from '../../sim/construction';
import { stampHighGround } from '../../sim/towers';
import { applyForPermit } from '../../sim/paperwork';
import { layFortress, planFortress, type FortressOptions } from '../../sim/fortress';
import { cutRoadGates } from '../../sim/roadGate';
import { addRazor } from '../../sim/razor';
import { PERIMETER, planRun, type PerimeterKind, type Pt } from '../../sim/perimeter';
import { routeProblem } from '../../sim/terrainFx';
import { runMountainShowcase, segHitsRect, solidSegments, type ShowcaseIO, type ShowcaseReport } from '../../sim/showcase';

installFakeDom();

export interface AuditWorld { g: GameState; world: HomesteadWorld; scene: THREE.Scene; report: ShowcaseReport | null; drive: Pt[]; camp: Pt }

function stubScene(): { ws: unknown; scene: THREE.Scene } {
  const scene = new THREE.Scene();
  const ws = { scene, camera: new THREE.PerspectiveCamera(50, 1.6, 0.01, 4000), setSite() {}, invalidateShadows() {}, renderer: { localClippingEnabled: false }, outdoorLight: 1, indoorEye: 0, sunDirection: new THREE.Vector3(0.3, 0.8, 0.2).normalize(), nightFactor: 0, push() {}, quality: 'medium' };
  ws.camera.position.set(-40, 30, -40);   // (far outside the compound, so near-camera detail layers stay quiet)
  return { ws, scene };
}

/** Stake, fortify and finish a compound the way the mountain showcase does, on any site. */
/** The late-game kinds the visual sweep stakes around the camp (offset x, z), for audits of a full homestead. */
export const LATE_KINDS: Array<[string, number, number]> = [['stone_house', -14, 6], ['guest_house', -12, -10], ['workshop', 10, 12], ['metal_garage', 18, 4], ['greenhouse', -4, 14], ['sheep_barn', -18, -2], ['root_cellar', 6, -12], ['water_tower', -22, 12], ['barn', 14, -8], ['chicken_coop', -7, 4], ['cottage', -26, -12], ['equipment_yard', 22, 14], ['apiary', 12, -16]];

function buildOut(g0: GameState, rings: number, late: boolean, extra: ReadonlyArray<[string, number, number]>): { g: GameState; drive: Pt[]; camp: Pt; report: ShowcaseReport | null } {
  const g = g0;
  const parcel = parcelFor(g.site, g.seed), plan = roadPlanFor(g.site, g.seed, parcel), access = accessFromPlan(plan), camp = pickCamp(parcel, g.site.home);
  const q: SiteQuery = {
    height: (x, z) => parcel.naturalH(x, z), owned: (x, z) => ownsAt(g, x, z), water: (x, z) => parcel.isCreek(x, z),
    blocked: (x, z) => Math.hypot(x - camp.x, z - camp.z) < 1.1 || distToLine(access.driveQ, x, z) < 0.375 || Math.hypot(x - access.yard.x, z - access.yard.z) < 0.9,
  };
  const geo = { creekZ: (x: number) => parcel.creek.zAt(x), creekOff: (x: number, z: number) => creekOff(parcel.creek, x, z), creekHalf: parcel.creek.halfWidth, wet: (x: number, z: number) => parcel.isCreek(x, z), roadGate: [access.gate.x, access.gate.z] as Pt, drive: access.drive, center: [camp.x, camp.z] as Pt, ground: (x: number, z: number) => parcel.naturalH(x, z) };
  const io: ShowcaseIO = {
    game: () => g, ground: (x, z) => parcel.naturalH(x, z), camp: [camp.x, camp.z], fall: parcel.lot?.fall ?? 0,
    findSpot: (kind, x, z, rot, maxR) => {
      const def = KIT[kind];
      for (let r = 0; r <= maxR; r += 0.5) {
        const n = Math.max(1, Math.ceil(2 * Math.PI * r / 0.5));
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, [sx, sz] = snapCenter(def, x + Math.cos(a) * r, z + Math.sin(a) * r, rot); if (siteProblem(def, sx, sz, rot, q, g.structures) === null) return [sx, sz]; }
      }
      return null;
    },
    stake: (kind, x, z, rot) => { if (planProblem(g, kind)) return false; const st = planStructure(g, kind, x, z, rot); stampHighGround(st); applyForPermit(g, st); return true; },
    stakeTerraces: spots => { const why = planProblem(g, 'garden'); if (why) return why; for (const [x, z] of spots) applyForPermit(g, planStructure(g, 'garden', x, z, 0)); return null; },
    fortify: (opts, center) => { const gg = { ...geo, ...(center ? { center } : {}) }; const n = layFortress(g, planFortress(g, gg, opts as Partial<FortressOptions>)); cutRoadGates(g, geo.drive); return n; },
    razor: id => addRazor(g, id),
    drawRun: (kind, pts) => { const why = routeProblem(g, kind as PerimeterKind, pts); if (why) return { problem: why }; return planRun(g, kind as PerimeterKind, pts, []).id; },
    road: () => null,
    fund: () => { g.money += 1_500_000; for (const k of Object.keys(g.stock) as Array<keyof GameState['stock']>) g.stock[k] = Math.max(g.stock[k], 400); g.clock.speed = 0; },
    buyVehicle: () => 'not in the audit',
    finishAll: () => { for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } for (const st of g.structures) { st.stage = 99; st.done = 0; st.supplied = true; st.finishedAt = 0; st.permit = 'ok'; } g.utilities.lit = ['x']; },
  };
  let report: ShowcaseReport | null = null;
  try { report = runMountainShowcase(io, { rings, wall: 'stone' }); } catch { report = null; io.finishAll(); }
  if (late || extra.length) {
    // (not across a wall that is already standing: the clip audit fails a wall through a building)
    const acrossWall = (k: string, x: number, z: number) => { const r = footprint(KIT[k], x, z, 0); return g.perimeter.some(w => PERIMETER[w.kind].blocks.people >= 0.5 && !PERIMETER[w.kind].walkway && !PERIMETER[w.kind].wallTop && solidSegments(w).some(([a, b]) => segHitsRect(a, b, r, 0))); };
    const nearest = (k: string, dx: number, dz: number): Pt | null => {
      const first = io.findSpot(k, camp.x + dx, camp.z + dz, 0, 10);
      if (!first || !acrossWall(k, first[0], first[1])) return first;
      for (let r = 1; r <= 12; r++) for (let i = 0, n = r * 6; i < n; i++) {
        const a = (i / n) * Math.PI * 2, c = io.findSpot(k, camp.x + dx + Math.cos(a) * r, camp.z + dz + Math.sin(a) * r, 0, 0.5);
        if (c && !acrossWall(k, c[0], c[1])) return c;
      }
      return null;
    };
    for (const [k, dx, dz] of [...(late ? LATE_KINDS : []), ...extra]) {
      const sp = nearest(k, dx, dz);
      const ok = sp ? io.stake(k, sp[0], sp[1], 0) : null; void ok;
    }
    io.finishAll();
  }
  return { g, drive: access.drive, camp: [camp.x, camp.z], report };
}

const builtMemo = new Map<string, { g: GameState; drive: Pt[]; camp: Pt; report: ShowcaseReport | null }>();

export function buildAuditWorld(site0: Site, seed: number, mode: 'bare' | 'built' = 'built', rings = 1, quality: 'low' | 'medium' | 'high' = 'medium', late = false, extra: ReadonlyArray<[string, number, number]> = []): AuditWorld {
  const site: Site = { ...site0, improvements: { ...site0.improvements, drive: true } };   // (a built-up place has its drive: the road bed is benched into the ground)
  let g = newGame(seed, undefined, undefined, { site });
  let drive: Pt[] = [], camp: Pt = [0, 0], report: ShowcaseReport | null = null;
  if (mode === 'built') {
    // the sim half (stake, fortify, finish) is a pure function of (site, seed, rings, late): a file that audits the same place twice (drapeLayers' bare and snow runs, placement's
    // clip and moat cases) builds it once and each world gets its own copy of the finished game (the tests mutate theirs)
    const key = `${seed}|${rings}|${late}|${JSON.stringify(extra)}|${JSON.stringify(site)}`, hit = builtMemo.get(key);
    if (hit) { g = structuredClone(hit.g); drive = structuredClone(hit.drive); camp = hit.camp; report = hit.report; }
    else {
      const r = buildOut(g, rings, late, extra); g = r.g; drive = r.drive; camp = r.camp; report = r.report;
      try { builtMemo.set(key, { g: structuredClone(g), drive: structuredClone(drive), camp, report }); } catch { /* (a game that cannot be cloned is simply rebuilt next time) */ }
    }
  }
  const { ws, scene } = stubScene();
  const world = new HomesteadWorld(ws as never, g.seed, g.site);
  world.setQuality(quality);
  world.setOwnedLand([...homeOutsideForty(g.site), ...g.land.parcels.filter(p => p.owner === 'you').map(p => p.rect)]);
  world.syncStructures(g.structures.filter(x => !x.unplaced));
  world.syncProgress(g.structures);
  world.syncPerimeter(g.perimeter, g.clock.t);
  world.syncServices(g);
  world.simTime = g.clock.t;
  for (let i = 0; i < 3; i++) world.tick(0.1, 120, 200, 'auto' as never, undefined, 0);
  scene.updateMatrixWorld(true);
  return { g, world, scene, report, drive, camp };
}

/**
 * A stocked world (collide-18): `per` of every livestock kind on the sim's stock and the animal layers run for `steps` quarter-second frames over the daylight
 * hours, so the herd is out at its pens and the wildlife has wandered. Mutates the world's game state.
 */
export function stockAuditWorld(a: AuditWorld, per = 4, steps = 400): AuditWorld {
  for (const k of ['hen', 'goat', 'cow', 'sheep', 'pig', 'steer', 'rabbit'] as const) (a.g.stock as unknown as Record<string, number>)[k] = per;
  for (let i = 0; i < steps; i++) {
    const t = a.g.clock.t + i * 0.0015, h = hourOf(t);
    a.world.updateWildlife(0.25, a.g, 1); a.world.updateLivestock(0.25, a.g, h, 1);
  }
  return a;
}

/**
 * Stake and finish one dome by the camp of a built world, where the placement tool would first allow it (as the perf scenes "dome_*" do, `GameCanvas` `&domekind=`),
 * and run the world until its plant, ports and retaining walls stand. Returns the spot.
 */
export function stakeDome(a: AuditWorld, kind: string): Pt {
  const { g, world: w } = a, def = KIT[kind];
  const site: SiteQuery = {
    height: (x, z) => w.parcel.naturalH(x, z), owned: (x, z) => ownsAt(g, x, z), water: (x, z) => w.parcel.isCreek(x, z) || w.stream.depthAt(x, z) > 0,
    blocked: (x, z) => w.onCamp(x, z) || w.onAccess(x, z, 0.1) || w.onRoadBed(x, z), fenced: (x, z) => w.onSolidLine(x, z, 0.15), roadway: (x, z) => w.onAccess(x, z, 0.1) || w.onRoadBed(x, z), lot: !!w.parcel.lot,
  };
  const find = (): Pt | null => {
    for (let r = 0; r <= 60; r += 0.5) for (let i = 0, n = Math.max(1, Math.ceil(2 * Math.PI * r / 0.5)); i < n; i++) {
      const t = (i / n) * Math.PI * 2, [x, z] = snapCenter(def, a.camp[0] - 1 + Math.cos(t) * r, a.camp[1] - 1 + Math.sin(t) * r, 0);
      if (domeCuts(def, x, z, g.structures)) continue;
      if (siteProblem(def, x, z, 0, site, g.structures) === null && !padClash(def, x, z, 0, site.height, g.structures, site.blocked, site.lot)) return [x, z];
    }
    return null;
  };
  const at = find(); if (!at) throw new Error('no spot for ' + kind);
  const st = planStructure(g, kind, at[0], at[1], 0); st.stage = 99; st.done = 0; st.supplied = true; st.finishedAt = 0;
  w.syncStructures(g.structures.filter(x => !x.unplaced)); w.syncProgress(g.structures); w.syncPerimeter(g.perimeter, g.clock.t); w.syncServices(g);
  const inner = w as unknown as Record<'_domeAir' | '_syncLinks' | '_syncPorts', (g: GameState) => void>;   // (the dome's half of `updateAtmosphere`, which wants the canvas's weather frame)
  inner._domeAir(g); inner._syncLinks(g); inner._syncPorts(g);
  for (let i = 0; i < 30; i++) w.tick(0.6, 120, 200, 'auto' as never, undefined, 0);
  a.scene.updateMatrixWorld(true);
  return at;
}
