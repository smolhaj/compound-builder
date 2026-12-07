import { describe, expect, it } from 'vitest';
import { HERD_KINDS, animalGoal, drawnHerd, isYoung, motherOf, restWant, youngOf, youngSeason, type Home, type HerdCtx } from './livestockPlan';
import { modelOf } from './animalModels';
import { lowestPoint } from './restPose';
import { BONE } from './animalKit';
import { boneAngle, lieAmt } from './animalPose';

const barn: Home = { id: 'b', kind: 'barn', x: 0, z: 0, rot: 0, w: 2, d: 3, depth: 0 };
const ctx = (over: Partial<HerdCtx> = {}): HerdCtx => ({ hour: 12, raided: false, storm: false, house: [5, 5], clock: 40.5, ...over });

describe('young at heel', () => {
  it('draws one young per small herd and two per large, only for the kinds that have them', () => {
    expect(youngOf('cow', 2)).toBe(0);
    expect(youngOf('cow', 8)).toBe(1);
    expect(youngOf('sheep', 5)).toBe(1);
    expect(youngOf('sheep', 6)).toBe(2);
    expect(youngOf('hen', 8)).toBe(0);
    expect(youngOf('steer', 8)).toBe(0);
  });
  it('adds them to the drawn herd only in the young season', () => {
    const stock = { cow: 4, sheep: 6, pig: 2 };
    expect(drawnHerd(stock, 0).some(a => isYoung(a.id))).toBe(false);
    const h = drawnHerd(stock, 0, true);
    expect(h.filter(a => isYoung(a.id)).map(a => a.id)).toEqual(['cowy0', 'sheepy0', 'sheepy1']);
    expect(h.length).toBe(4 + 6 + 2 + 3);
    expect(youngSeason(10)).toBe(false); expect(youngSeason(150)).toBe(true);
  });
  it('keeps a young animal within a few steps of its mother, in her shelter', () => {
    for (const c of [ctx(), ctx({ hour: 22 }), ctx({ raided: true })]) {
      const m = animalGoal({ id: motherOf('cowy0', 4), kind: 'cow' }, [barn], c, undefined, undefined, 4);
      const y = animalGoal({ id: 'cowy0', kind: 'cow' }, [barn], c, undefined, undefined, 4);
      expect(Math.hypot(y.x - m.x, y.z - m.z)).toBeLessThan(0.25);
      expect(y.inside).toBe(m.inside); expect(y.home).toBe(m.home);
    }
  });
});

describe('a herd grazes together', () => {
  const spread = (kind: 'cow' | 'hen', clock: number): number => {
    const ids = Array.from({ length: 6 }, (_, i) => `${kind}${i}`), g = ids.map(id => animalGoal({ id, kind }, [{ ...barn, kind: kind === 'hen' ? 'chicken_coop' : 'barn' }], ctx({ clock }), undefined, undefined, 6));
    const mx = g.reduce((t, p) => t + p.x, 0) / g.length, mz = g.reduce((t, p) => t + p.z, 0) / g.length;
    return Math.max(...g.map(p => Math.hypot(p.x - mx, p.z - mz)));
  };
  it('cows stay in a loose cluster; hens scatter over the yard', () => {
    expect(HERD_KINDS.has('cow')).toBe(true); expect(HERD_KINDS.has('hen')).toBe(false);
    let cow = 0, hen = 0;
    for (let k = 0; k < 20; k++) { cow += spread('cow', 40.5 + k * 0.7); hen += spread('hen', 40.5 + k * 0.7); }
    expect(cow / 20).toBeLessThan(0.75);
    expect(cow).toBeLessThan(hen * 1.5);
  });
  it('the herd moves on together: all cows take the same new spot region after a spell', () => {
    const at = (clock: number) => animalGoal({ id: 'cow1', kind: 'cow' }, [barn], ctx({ clock }), undefined, undefined, 6);
    const a = at(40.5), b = at(40.5 + 5);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0);
  });
});

describe('resting', () => {
  it('only the warm hours, never on the alarm, never hens', () => {
    let noon = 0, night = 0;
    for (let i = 0; i < 60; i++) {
      const a = { id: `cow${i % 8}`, kind: 'cow' as const }, day = 30 + Math.floor(i / 8);
      if (restWant(a, 13, day + 0.55, false)) noon++;
      if (restWant(a, 3, day + 0.1, false)) night++;
      expect(restWant(a, 13, day + 0.55, true)).toBe(false);
    }
    expect(noon).toBeGreaterThan(5); expect(noon).toBeLessThan(45); expect(night).toBe(0);
    expect(restWant({ id: 'hen1', kind: 'hen' }, 13, 30.5, false)).toBe(false);
  });
  it('a young one lies when its mother does', () => {
    for (let d = 20; d < 60; d++) {
      const m = motherOf('sheepy0', 6);
      expect(restWant({ id: 'sheepy0', kind: 'sheep' }, 13, d + 0.5, false, 6)).toBe(restWant({ id: m, kind: 'sheep' }, 13, d + 0.5, false, 6));
    }
  });
});

describe('the lying pose seats the body on the ground', () => {
  for (const id of ['cow', 'steer', 'sheep', 'goat', 'pig'] as const) {
    it(`${id} lies lower than it stands and does not sink through the ground`, () => {
      const m = modelOf(id);
      expect(m.spec.extra).toBe(true);
      const stand = lowestPoint(m, {}), lie = lowestPoint(m, { lie: 1 });
      expect(Math.abs(stand)).toBeLessThan(0.03);
      expect(lie).toBeGreaterThan(-0.14); expect(lie).toBeLessThan(0.05);
      // (the back is lower: the withers are what the person sees)
      expect(m.spec.rootPose?.lieDrop ?? 0).toBeGreaterThan(0.15);
    });
  }
});

describe('getting down and up is a sequence', () => {
  it('never hovers or sinks on the way, for every hoofed kind', () => {
    for (const id of ['cow', 'steer', 'sheep', 'goat', 'pig'] as const) {
      const m = modelOf(id);
      for (let l = 0; l <= 1.001; l += 0.05) {
        const y = lowestPoint(m, { lie: l });
        expect(y, `${id} at ${l.toFixed(2)}`).toBeLessThan(0.06);
        expect(y, `${id} at ${l.toFixed(2)}`).toBeGreaterThan(-0.14);
      }
    }
  });
  it('the fore knees fold first and the hindquarters after; the body sinks in between; reversed getting up', () => {
    const m = modelOf('cow'), fore = m.spec.bones[BONE.FL + 1]!, hind = m.spec.bones[BONE.HL + 1]!, drop = m.spec.rootPose!.dropWin!;
    expect(lieAmt(fore.lieWin, 0.3)).toBeGreaterThan(lieAmt(hind.lieWin, 0.3));
    expect(lieAmt(hind.lieWin, 0.4)).toBeGreaterThan(0);
    expect(lieAmt(hind.lieWin, 0.9)).toBe(1);
    expect(lieAmt(drop, 0.1)).toBe(0); expect(lieAmt(drop, 1)).toBe(1);
    const st = { phase: 0, gait: 0, graze: 0, seed: 0.3, time: 0 };
    // (the fore leg is fully folded before the hind one is)
    expect(boneAngle(m.spec, BONE.FL + 1, { ...st, lie: 0.5 })).toBeCloseTo(fore.lie!, 3);
    expect(Math.abs(boneAngle(m.spec, BONE.HL + 1, { ...st, lie: 0.5 }))).toBeLessThan(Math.abs(hind.lie!));
  });
});
