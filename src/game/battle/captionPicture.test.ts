/**
 * Whole raids played headless (the real plan, player, operator and figure walk; no WebGL): on every frame outside the wake, the envoy and the gate-shutting beat, the caption
 * under the picture names only what the picture shows, and a shot can nearly always be found for the scene's own words (docs/DECISIONS.md, "Every raid shot shows what its
 * caption names").
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { game } from '../../sim/cutFixtures';
import { hourOf } from '../../sim/state';
import { stageRaid } from '../../sim/raidCutscene';
import { sceneCaption } from '../../sim/siege';
import { namedIn, shownIn, trueToCount } from '../../sim/captionShows';
import { captionForPoses } from '../../sim/captionPose';
import { useGameStore } from '../../store/gameStore';
import { useBattleStore } from '../../store/battleStore';
import { useCutsceneView } from '../../store/cutsceneStore';
import { obstaclesOf } from './cameraObstacles';
import { seenIn } from './director';
import { nearLine } from './nearLine';
import type { Encounter } from '../../sim/encounters';
import { LONG_TEST_MS } from '../../testTime';

const ctx2d = (): unknown => new Proxy({}, { get: (_t, k) => (k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k === 'getImageData' || k === 'createImageData' ? (_a: number, _b: number, w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true });
beforeAll(() => { vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: ctx2d }) }); vi.spyOn(THREE.Texture.prototype, 'needsUpdate', 'set').mockImplementation(() => {}); });
afterAll(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

interface Row { scene: number; seg: string; caption: string; line: string; kind: string; ok: boolean; about: boolean; t: number }
async function playRaid(seed: number, hour: number, kind: Encounter['kind'], size: number, stance: 'defend' | 'hide' | 'parley', wall: string): Promise<{ rows: Row[] }> {
  const { BattleRenderer } = await import('./BattleRenderer');
  const { CutscenePlayer } = await import('./CutscenePlayer');
  const g = game(seed, hour, wall);
  for (const [i, p] of g.people.entries()) if (!p.kid || p.age >= 15) { g.armory.guns.push({ id: `q${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 5; }
  g.armory.ammo['556'] = 2000;
  g.gate.pending = { id: 'e1', kind, day: 40 + seed, title: 'A crew', dossier: [], size, armed: true, strength: size * 11, wants: { canned: 3 }, stances: ['hide', 'parley', 'defend'], temper: 'hard' } as never;
  const st = stageRaid(g, stance);
  useGameStore.setState({ game: g, cutscene: { phase: 'playing', hour: hourOf(g.clock.t), narration: 'x', stance, plan: st.plan, battles: st.battles, staged: st.staged, report: st.report, t0: st.t0, raid: st } as never, tool: null });
  const battle = new BattleRenderer(new THREE.Scene(), () => 0, () => g.people as never), boxes = obstaclesOf(g), near = nearLine(() => g);
  battle.onEnd = () => useBattleStore.getState().endBattle();
  const player = new CutscenePlayer({ battle, ground: () => 0, house: () => ({ x: 0, y: 0, z: 0 }), commit: () => { useGameStore.setState({ cutscene: null }); }, seed: g.seed, obstacles: () => boxes, near });
  player.start(useGameStore.getState().cutscene!);
  const rows: Row[] = [], lines = new Map<string, string>();
  for (let i = 0; i < 12_000 && useGameStore.getState().cutscene; i++) {
    const pose = player.update(1 / 15), bs = useBattleStore.getState();
    if (bs.battle && bs.battle !== battle.battle) battle.play(bs.battle); else if (!bs.battle && battle.playing) battle.stop();
    battle.update(1 / 15);
    const c = useGameStore.getState().cutscene;
    if (c?.offer != null) { useGameStore.getState().midStance(null); continue; }
    if (!pose || i % 15 !== 14) continue;
    const v = useCutsceneView.getState().view;
    if (!v?.caption || v.seg === 'gap' || v.wake || v.lock || battle.quiet || player.audit()?.kind === undefined) continue;
    const part = v.seg as 'lead' | 'fight' | 'tail', key = `${v.scene}|${part}`;
    if (!lines.has(key)) lines.set(key, trueToCount(sceneCaption(st.plan, st.plan.scenes[v.scene], part, g.seed), st.battles[v.scene].units.filter(u => u.side === 'raider' && !u.machine).length));
    const marks = { trucks: battle.trucks, fires: battle.battle?.burn ?? [], near };
    const seen = seenIn(pose, battle.actors(), marks, boxes, () => 0);
    rows.push({ scene: v.scene, seg: part, caption: v.caption, line: captionForPoses(lines.get(key)!, battle.crewPostures()), kind: player.audit()!.kind, ok: shownIn(namedIn(v.caption), seen), about: namedIn(lines.get(key)!).crew ? seen.crew > 0 : seen.family > 0, t: i / 15 });
  }
  player.stop(); battle.dispose();
  return { rows };
}

const CASES: Array<Parameters<typeof playRaid>> = [[3, 11, 'gang', 6, 'defend', 'container_wall'], [5, 2, 'gang', 10, 'defend', 'log_palisade'], [7, 14, 'looters', 5, 'defend', 'chain_link'], [9, 23, 'looters', 3, 'defend', 'stone_wall'], [11, 10, 'militia', 8, 'parley', 'container_wall'], [13, 1, 'gang', 12, 'hide', 'chain_link']];
describe('the picture and the words of a whole raid agree', () => {
  it.each(CASES)('seed %i, %i:00, %s of %i, %s, %s', { timeout: LONG_TEST_MS }, async (...a) => {
    const { rows } = await playRaid(...a);
    const log = rows.map(r => `${r.t.toFixed(0)}s ${r.scene}${r.seg} ${r.kind} ${r.ok ? '' : 'BAD '}| ${r.caption}${r.caption === r.line ? '' : ` [for: ${r.line}]`}`).join('\n');
    expect(rows.length, log).toBeGreaterThan(3);
    // (a man may step behind a post in the second a line is up: the words stay for the shot, so a small share is allowed)
    expect(rows.filter(r => !r.ok).length / rows.length, log).toBeLessThan(0.25);
    // the approach and the quiet after show whom the scene's line is about, whether or not the line itself can stand
    const quiet = rows.filter(r => r.seg !== 'fight');
    if (quiet.length) expect(quiet.filter(r => r.about).length / quiet.length, log).toBeGreaterThan(0.6);
  });
});
