import { describe, expect, it } from 'vitest';
import { landSeen, trueToLand, type LandSeen } from './captionLand';
import { planSiege, promptNarration, sceneCaption, unfenced, type SceneKind } from './siege';
import { scenes } from './cutFixtures';
import { newGame, type GameState } from './state';
import { planRun } from './perimeter';
import { LONG_TEST_MS } from '../testTime';
import type { EncounterKind } from './encounters';
import type { RegionId } from './regions';

const FULL: LandSeen = { fence: true, wire: true, wall: true, ditch: true, trees: true, barn: true, shed: true, tower: true, gravel: true, truck: true };
/** Every word that names a thing, and what must be there for it. */
const NAMES: Array<[RegExp, (l: LandSeen) => boolean]> = [
  [/ditch/i, l => l.ditch], [/tree ?line/i, l => l.trees], [/\bbarn\b/i, l => l.barn], [/\btower\b/i, l => l.tower], [/\bsheds?\b/i, l => l.shed], [/gravel/i, l => l.gravel], [/\btrucks\b|\bengines\b/i, () => false],
  [/\bfence\b/i, l => l.fence], [/\bwire\b/i, l => l.wire], [/\bwall\b/i, l => l.wall],
];
const KINDS: EncounterKind[] = ['gang', 'militia', 'looters', 'patrol', 'requisition'];
/** Every caption the scenes can show: all crews, hours, scene kinds, endings and many seeds. */
function lines(land: LandSeen): Set<string> {
  const out = new Set<string>();
  for (const kind of KINDS) for (const hour of [2, 13]) for (const size of [3, 6, 11]) for (let seed = 0; seed < 14; seed++) {
    const plan = { ...planSiege({ kind, size, temper: 'hard', hour, seed, fought: true, fightSeconds: 60, armed: true }), land };
    for (const sc of plan.scenes) for (const k of ['gate', 'probe', 'harass', 'fires', 'assault'] as SceneKind[]) for (const part of ['lead', 'fight', 'tail'] as const) for (const ending of [undefined, 'fled', 'overrun'] as const) out.add(sceneCaption(plan, { ...sc, kind: k, ending }, part, seed));
  }
  return out;
}

describe('raid captions name only what is on the place', () => {
  it('over every line, with each thing taken away and with everything gone', { timeout: LONG_TEST_MS }, () => {
    expect(lines(FULL).size).toBeGreaterThan(60);
    const all = Object.keys(FULL) as Array<keyof LandSeen>, none = Object.fromEntries(all.map(k => [k, false])) as unknown as LandSeen, bad: string[] = [];
    const cases: LandSeen[] = [none, { ...FULL, fence: false, wire: false, wall: false }, { ...FULL, fence: false, wire: false }, { ...none, fence: true }, { ...none, wall: true }, ...all.map(k => ({ ...FULL, [k]: false, ...(k === 'fence' ? { wire: false } : {}) }))];
    for (const land of cases) for (const l of lines(land)) {
      for (const [re, has] of NAMES) if (re.test(l) && !has(land)) bad.push(`${re}: ${l}`);
      if (!/^[A-Z]/.test(l) || /\b(the the|at the at|\s\s)\b|(\b\w+\b) \2 /.test(l)) bad.push(`reads badly: ${l}`);
    }
    expect([...new Set(bad)]).toEqual([]);
  });
  it('leaves a line alone where everything it names is there', () => {
    for (const l of ['The men check their rifles and spread out along the ditch.', 'Men break from the treeline and run for the wall.', 'They saw the gate, the tower and the barn.']) expect(trueToLand(l, FULL, unfenced)).toBe(l);
    expect(trueToLand('The men check their rifles and spread out along the ditch.', { ...FULL, ditch: false }, unfenced)).toBe('The men check their rifles and spread out along the road.');
  });
  it('reads the place: the open Plains have no treeline, the Ozarks do; a ditch is one that was dug', () => {
    const g = (region: RegionId): GameState => { const s = newGame(7); s.site = { ...s.site, region, creek: false }; return s; };
    const p = g('plains'), o = g('ozarks');
    expect(landSeen(p).trees).toBe(false); expect(landSeen(o).trees).toBe(true);
    expect(landSeen(p)).toMatchObject({ ditch: false, fence: false, wall: false });
    for (const k of ['ditch', 'chain_link', 'container_wall'] as const) { const r = planRun(p, k, [[10, 10], [20, 10]]); r.done = r.hours; r.finishedAt = 0; }
    expect(landSeen(p)).toMatchObject({ ditch: true, fence: true, wire: true, wall: true });
  });
  it('a staged raid carries it, and the Watch prompt follows it', () => {
    const { g, battles } = scenes(5, 11, 'gang', 10, 'hard', 'stone_wall'); expect(battles.length).toBeGreaterThan(0);
    const land = landSeen(g); expect(land).toMatchObject({ wall: true, fence: false });
    for (let i = 0; i < 12; i++) for (const hour of [2, 11]) { const l = promptNarration({ ...g, seed: i }, { kind: 'gang', size: 6, id: 'e1' }, hour); expect(l).not.toMatch(/\bfence\b/); }
  });
});
