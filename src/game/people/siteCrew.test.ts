/** Hired hands and road folk are people of the figure kit: true size, dressed for the work, tools in hand, on their marks. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FIG_POSE, FIG_SCALE, FIG_TOOL, HEADWEAR, SEAT_Y, seatLift } from '../../engine/world/people/figureKit';
import { buildSiteDress, siteDressPlan, sitesIn, type SiteSpec } from '../buildkit/siteDress';
import { crewFigures, workerAt, CARRY_PACE } from './siteCrew';
import { roadFigure } from './roadFolk';
import { withPullers } from '../RoadTraffic';
import type { RoadParty } from '../../sim/roadTraffic';

const spec: SiteSpec = { hx: 0.5, hz: 0.75, eave: 0.4, stage: 2, f: 0.5, supplied: true, left: 0.6, hands: 4, seed: 7 };
const site = () => {
  const scene = new THREE.Scene(), g = buildSiteDress(siteDressPlan(spec), 's1', 11)!, home = new THREE.Group();
  home.position.set(10, 2, -5); home.rotation.y = 0.8; home.add(g); scene.add(home);
  return { g, home, crew: sitesIn(scene)[0].crew };
};
const ctx = { season: 'summer', climate: 'mild' } as const;

describe('the hired crew', () => {
  it('is as many figures as are hired, each full size, in a hard hat, the same men every frame', () => {
    const { g, crew } = site();
    expect(crewFigures(g, crew, 0, 3, ctx)).toHaveLength(0);
    expect(crewFigures(g, crew, 2, 3, ctx)).toHaveLength(2);
    const a = crewFigures(g, crew, 4, 3, ctx), b = crewFigures(g, crew, 4, 9, ctx);
    expect(a).toHaveLength(4);
    a.forEach((f, i) => { expect(f.pose.scale).toBe(1); expect(f.wear.headwear).toBe(HEADWEAR.HARD); expect(b[i].wear).toBe(f.wear); });
    expect(a.some(f => f.pose.tool === FIG_TOOL.HAMMER)).toBe(true);
  });

  it('stands where the site puts them, turned with the building', () => {
    const { g, home, crew } = site(), f = crewFigures(g, crew, 4, 3, ctx);
    f.forEach((p, i) => {
      const a = workerAt(crew.workers[i], 3), w = home.localToWorld(new THREE.Vector3(a.x, a.y, a.z));
      expect(Math.hypot(p.pose.x - w.x, p.pose.y - w.y, p.pose.z - w.z)).toBeLessThan(1e-6);
      expect(p.pose.rot).toBeCloseTo(a.rot + 0.8, 6);
    });
  });

  it('a carrier walks out loaded and back with empty hands, never faster than his pace and never in a jump', () => {
    const { crew } = site(), w = crew.workers.find(c => c.walk)!;
    let last = workerAt(w, 0), loaded = 0, empty = 0;
    for (let t = 0.05; t < 60; t += 0.05) {
      const a = workerAt(w, t);
      expect(Math.hypot(a.x - last.x, a.z - last.z)).toBeLessThanOrEqual(CARRY_PACE * 0.05 + 1e-6);
      if (a.pose === FIG_POSE.CARRY) loaded++; else empty++;
      last = a;
    }
    expect(loaded).toBeGreaterThan(100); expect(empty).toBeGreaterThan(100);
  });
});

describe('people on the road', () => {
  it('walk with a stride that follows the ground covered, ride, sit or stand, with the pack they carry', () => {
    const at = (s: number, how: 'walk' | 'stand' | 'ride' | 'sit') => roadFigure('p1:0', 'neighbor', how, true, 1, 2, 3, 0, s);
    expect(at(1, 'walk').pose.amp).toBeGreaterThan(0);
    expect(at(1, 'walk').pose.phase).not.toBeCloseTo(at(1.1, 'walk').pose.phase!, 3);
    expect(at(1, 'stand').pose.amp).toBe(0);
    expect(at(1, 'ride').pose.pose).toBe(FIG_POSE.BIKE);
    expect(at(1, 'sit').pose.pose).toBe(FIG_POSE.LAWN);
    expect(at(1, 'walk').wear.hasPack).toBe(true);
    expect(at(1, 'walk').wear).toBe(at(9, 'walk').wear);
  });
});

describe('a small child on a bench', () => {
  it('sits with the hips at the height the bench has for a grown-up, whatever the size of the child', () => {
    for (const k of [0.4, 0.55, 0.8, 1]) expect(SEAT_Y * FIG_SCALE * k + seatLift(k)).toBeCloseTo(SEAT_Y * FIG_SCALE, 9);
    expect(seatLift(1.05)).toBe(0);
  });
});

describe('the crew by a porch', () => {
  it('works in front of the deck, not inside it', () => {
    for (let seed = 1; seed < 30; seed++) for (const w of siteDressPlan({ ...spec, porch: 0.42, seed })) if (w.kind === 'worker' && w.z > spec.hz) expect(w.z).toBeGreaterThan(spec.hz + 0.42 + 0.1);
  });
});

describe('a handcart', () => {
  it('has one of its party at the pull bar, and nobody is added', () => {
    const m = (kind: 'cart' | 'walker', gap: number, lat: number) => ({ kind, gap, lat, tint: 0.5, riders: 0, loaded: true });
    const s = { id: 'x', cls: 'wanderers', dir: 1, speed: 0.4, members: [m('cart', 0, 0.4), m('walker', 0.3, 0.5), m('walker', 0.6, 0.35)], lights: false, heads: 2 } as RoadParty;
    const l = withPullers(s);
    expect(l).toHaveLength(3);
    expect(l[1]).toMatchObject({ kind: 'walker', lat: 0.4 });
    expect(l[1].gap).toBeCloseTo(-0.31, 6);
    expect(l[2]).toEqual(s.members[2]);
    expect(withPullers(s)).toBe(l);
  });
});
