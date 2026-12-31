/** The raids of `cutEyes.test.ts`: a built place, a staged raid played headless through the real player, and what the lens stood in on every fourth frame. */
import * as THREE from 'three';
import { buildAuditWorld } from '../audit/harness';
import { listings, type Site } from '../../sim/site';
import { hourOf, type GameState } from '../../sim/state';
import { stageRaid } from '../../sim/raidCutscene';
import { useGameStore } from '../../store/gameStore';
import { useBattleStore } from '../../store/battleStore';
import type { HomesteadWorld } from '../HomesteadWorld';
import { isHome } from '../../sim/blueprints';
import { plankLeafBoxes, type Box } from './cameraObstacles';
import { cutObstaclesOf, notSolid } from './cutObstacles';
import { lensIn } from './eyeGuard';
import { nearLine } from './nearLine';
import { BattleRenderer } from './BattleRenderer';
import { CutscenePlayer } from './CutscenePlayer';

export const CUT_EYE_CASES: Array<[Site['region'], number, number, number, 'defend' | 'hide' | 'parley']> = [
  ['new_england', 11, 1, 4, 'defend'], ['appalachia', 3, 11, 7, 'defend'], ['mountain_west', 5, 23, 8, 'parley'], ['hill_country', 7, 15, 6, 'hide'],
  ['ozarks', 9, 2, 9, 'defend'], ['pnw', 2, 10, 5, 'parley'], ['upper_midwest', 4, 22, 10, 'defend'], ['rust_belt', 6, 13, 6, 'defend'],
  ['new_england', 21, 14, 10, 'parley'], ['appalachia', 13, 0, 10, 'defend'], ['mountain_west', 15, 9, 5, 'hide'], ['desert', 17, 3, 7, 'defend'],
  ['ozarks', 19, 16, 6, 'parley'], ['north_woods', 12, 23, 9, 'defend'], ['plains', 14, 12, 4, 'hide'], ['rust_belt', 16, 1, 8, 'parley'],
];

const DIRS = Array.from({ length: 26 }, (_, i) => { const y = 1 - 2 * (i + 0.5) / 26, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r] as const; });

/** The triangles of every solid prop, by cells of 2 units on the plan. */
function trianglesOf(scene: THREE.Object3D, skip: (o: THREE.Object3D) => boolean, x: number, z: number, R: number): Map<string, number[]> {
  const cells = new Map<string, number[]>(), v = new THREE.Vector3(), im = new THREE.Matrix4(), m4 = new THREE.Matrix4();
  const walk = (o: THREE.Object3D): void => {
    if (!o.visible || skip(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry.attributes.position) {
      const mat = Array.isArray(m.material) ? m.material[0] : m.material, pos = m.geometry.attributes.position, idx = m.geometry.index, n = idx?.count ?? pos.count, I = m as THREE.InstancedMesh;
      if (!mat.transparent && mat.visible) for (let k = 0; k < (I.isInstancedMesh ? I.count : 1); k++) {
        if (I.isInstancedMesh) { I.getMatrixAt(k, im); m4.multiplyMatrices(m.matrixWorld, im); } else m4.copy(m.matrixWorld);
        for (let i = 0; i + 2 < n; i += 3) {
          const t: number[] = []; for (let j = 0; j < 3; j++) { v.fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j).applyMatrix4(m4); t.push(v.x, v.y, v.z); }
          const x0 = Math.min(t[0], t[3], t[6]), x1 = Math.max(t[0], t[3], t[6]), z0 = Math.min(t[2], t[5], t[8]), z1 = Math.max(t[2], t[5], t[8]);
          if (x1 < x - R || x0 > x + R || z1 < z - R || z0 > z + R) continue;
          for (let a = Math.floor(x0 / 2); a <= Math.floor(x1 / 2); a++) for (let b = Math.floor(z0 / 2); b <= Math.floor(z1 / 2); b++) { const key = `${a},${b}`; (cells.get(key) ?? cells.set(key, []).get(key)!).push(...t); }
        }
      }
    }
    for (const c of o.children) walk(c);
  };
  for (const c of scene.children) walk(c);
  return cells;
}

/** Is the eye shut in (a surface within a step in nearly every direction, straight up included)? Möller-Trumbore, both faces. */
function shutIn(e: { x: number; y: number; z: number }, cells: Map<string, number[]>, reach = 1.2): boolean {
  const tris: number[][] = [];
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const c = cells.get(`${Math.floor(e.x / 2) + a},${Math.floor(e.z / 2) + b}`); if (c) tris.push(c); }
  if (!tris.length) return false;
  const hits = (d: readonly [number, number, number]): boolean => {
    for (const T of tris) for (let i = 0; i < T.length; i += 9) {
      const ax = T[i + 3] - T[i], ay = T[i + 4] - T[i + 1], az = T[i + 5] - T[i + 2], bx = T[i + 6] - T[i], by = T[i + 7] - T[i + 1], bz = T[i + 8] - T[i + 2];
      const px = d[1] * bz - d[2] * by, py = d[2] * bx - d[0] * bz, pz = d[0] * by - d[1] * bx, det = ax * px + ay * py + az * pz;
      if (Math.abs(det) < 1e-12) continue;
      const sx = e.x - T[i], sy = e.y - T[i + 1], sz = e.z - T[i + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue;
      const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, w = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (w < 0 || u + w > 1) continue;
      const t = (bx * qx + by * qy + bz * qz) / det; if (t > 0 && t < reach) return true;
    }
    return false;
  };
  if (!hits([0, 1, 0])) return false;
  let n = 0, up = 0; for (const d of DIRS) { if (d[1] < -0.2) continue; up++; if (hits(d)) n++; }
  return n / up > 0.85;
}

export interface EyeRow { frames: number; solids: number; inside: string[]; enclosed: string[]; freed: string[]; shots: string[]; note: string }
export async function cutEyeCase(region: Site['region'], seed: number, hour: number, size: number, stance: 'defend' | 'hide' | 'parley', /** the camera as it was: no boxes read from the scene, no guard (what the audit finds then) */ before = false): Promise<EyeRow> {
  const a = buildAuditWorld(listings(seed, region)[seed % 3], seed, 'built', 1, 'medium', true), g: GameState = a.g, w = a.world;
  g.disaster.phase = 'collapse' as never;
  g.clock.t = Math.floor(g.clock.t) + 60 - 0.25 + hour / 24; g.clock.speed = 0;
  Object.assign(g.stock, { lumber: 900, plywood: 60, concrete: 80, block: 300, firewood: 6, canned: 400, fuel: 60, water: 200 });
  for (const [i, p] of g.people.entries()) if (!p.kid || p.age >= 15) { g.armory.guns.push({ id: `q${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 5; }
  g.armory.ammo['556'] = 2000;
  w.syncTents(g); w.updateDeliveries(0.1, g, 1);
  w.lived.update(g, 1e9, { night: 0, lightsOut: false });
  a.scene.updateMatrixWorld(true);
  g.gate.pending = { id: `e${seed}`, kind: 'gang', day: Math.floor(g.clock.t), title: 'A crew', dossier: [], size, armed: true, strength: size * 11, wants: { canned: 3 }, stances: ['hide', 'parley', 'defend'], temper: 'hard' } as never;
  return playEyes(a.scene, w, g, stance, before);
}

/** Play the raid at the gate of `g` headless on its world and look round from the lens. */
export function playEyes(scene: THREE.Object3D, w: HomesteadWorld, g: GameState, stance: 'defend' | 'hide' | 'parley', before = false): EyeRow {
  const st = stageRaid(g, stance);
  useGameStore.setState({ game: g, cutscene: { phase: 'playing', hour: hourOf(g.clock.t), narration: 'x', stance, plan: st.plan, battles: st.battles, staged: st.staged, report: st.report, t0: st.t0, raid: st } as never });
  const house = g.structures.find(s => isHome(s.kind)) ?? g.structures[0], home = { x: house.x, y: 0, z: house.z };
  const boxes: Box[] = cutObstaclesOf(w, scene, g, home), tris = trianglesOf(scene, notSolid(w, scene), home.x, home.z, 45);
  const battle = new BattleRenderer(new THREE.Scene(), w.roadTopAt, () => g.people as never);
  battle.onEnd = () => useBattleStore.getState().endBattle();
  const player = new CutscenePlayer({ battle, ground: w.roadTopAt, house: () => home, commit: () => { useGameStore.setState({ cutscene: null }); }, seed: g.seed, obstacles: () => (before ? boxes.filter(b => b.what === undefined) : boxes), leaves: () => plankLeafBoxes(g), roofTops: () => w.roofTops(), near: nearLine(() => g) });
  if (before) player.guard = false;
  player.start(useGameStore.getState().cutscene!);
  const out: EyeRow = { frames: 0, solids: boxes.filter(b => b.what !== undefined).length, inside: [], enclosed: [], freed: [], shots: [], note: '' };
  for (let i = 0; i < 12_000 && useGameStore.getState().cutscene; i++) {
    const pose = player.update(1 / 8), bs = useBattleStore.getState();
    if (bs.battle && bs.battle !== battle.battle) battle.play(bs.battle); else if (!bs.battle && battle.playing) battle.stop();
    battle.update(1 / 8);
    if (useGameStore.getState().cutscene?.offer != null) { useGameStore.getState().midStance(null); continue; }
    if (!pose || i % 4) continue;
    out.frames++;
    const h = battle.battle?.invasion?.house, looking = player.indoors;
    const hit = lensIn(pose.eye, looking && h ? boxes.filter(b => b.what !== undefined || !(b.kind === 'building' && b.x0 <= h.x1 + 0.05 && b.x1 >= h.x0 - 0.05 && b.z0 <= h.z1 + 0.05 && b.z1 >= h.z0 - 0.05)) : boxes, w.roadTopAt);
    const say = `${(i / 8).toFixed(1)}s ${player.audit()?.kind} ${pose.eye.x.toFixed(2)},${pose.eye.y.toFixed(2)},${pose.eye.z.toFixed(2)}`;
    if (hit) out.inside.push(`${say} ${hit.what ?? hit.id ?? hit.kind}`);
    if (shutIn(pose.eye, tris)) out.enclosed.push(say);
  }
  out.freed = player.freed; out.note = `boxes ${boxes.length} of them props ${out.solids}; moved out: ${player.freed.slice(0, 12).join(' | ')}`;
  player.stop(); battle.dispose(); useGameStore.setState({ cutscene: null });
  return out;
}
