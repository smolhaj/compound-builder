import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildSiteDress, disposeSiteDress, ladderUp, siteDressPlan, SITE_BOX_CAP, SITE_MESH_CAP, SITE_WORKER_HEIGHT, SITE_WORKERS_MAX, type SiteSpec } from './siteDress';
import { siteHands, SITE_HANDS_MAX } from '../../sim/siteHands';
import { newGame } from '../../sim/state';

const base: SiteSpec = { hx: 0.5, hz: 0.75, eave: 0.4, stage: 2, f: 0.5, supplied: true, left: 0.6, hands: 2, seed: 7 };
const counts = (g: THREE.Group) => { let tris = 0, meshes = 0; g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { meshes++; tris += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3; } }); return { tris, meshes }; };

describe('site dressing plan', () => {
  it('is empty once the building is done, and the same spec gives the same plan', () => {
    expect(siteDressPlan({ ...base, stage: 5 })).toEqual([]);
    expect(siteDressPlan(base)).toEqual(siteDressPlan({ ...base }));
  });

  it('brings lumber once the stage is supplied, and the stack shrinks with the work left', () => {
    expect(siteDressPlan({ ...base, stage: 0, supplied: false }).some(i => i.kind === 'lumber')).toBe(false);
    const stack = (left: number) => siteDressPlan({ ...base, left }).find(i => i.kind === 'lumber') as { courses: number };
    expect(stack(0.9).courses).toBeGreaterThan(stack(0.2).courses);
    expect(stack(0.01).courses).toBeGreaterThanOrEqual(1);
    expect(siteDressPlan({ ...base, stage: 4, f: 0.97 }).some(i => i.kind === 'lumber')).toBe(false);
  });

  it('stands a ladder only from framing to the last of the siding', () => {
    const has = (stage: number, f: number) => siteDressPlan({ ...base, stage, f }).some(i => i.kind === 'ladder');
    expect(has(0, 0.5)).toBe(false); expect(has(1, 0.5)).toBe(false);
    expect(has(2, 0.1)).toBe(true); expect(has(3, 0.5)).toBe(true); expect(has(4, 0.5)).toBe(true);
    expect(has(4, 0.95)).toBe(false); expect(has(5, 0)).toBe(false);
    expect(ladderUp(3, 0)).toBe(true);
  });

  it('draws one worker per hand, never more than the cap, and none on an empty site', () => {
    const w = (hands: number) => siteDressPlan({ ...base, hands }).filter(i => i.kind === 'worker').length;
    expect(w(0)).toBe(0); expect(w(1)).toBe(1); expect(w(3)).toBe(3);
    expect(w(40)).toBe(SITE_WORKERS_MAX);
  });

  it('keeps every item next to the building, none inside its footprint', () => {
    for (let seed = 1; seed < 40; seed++) for (const stage of [0, 1, 2, 3, 4]) for (const it of siteDressPlan({ ...base, stage, hands: 4, seed })) {
      if (it.kind === 'ladder') continue;   // (it leans on the wall)
      expect(Math.abs(it.x) > base.hx || Math.abs(it.z) > base.hz).toBe(true);
      expect(Math.hypot(it.x, it.z)).toBeLessThan(2);
    }
  });
});

describe('site dressing geometry', () => {
  it('is at most three meshes and a small triangle count, at every stage with a full crew', () => {
    for (const stage of [0, 1, 2, 3, 4]) for (const f of [0, 0.5, 0.99]) {
      const g = buildSiteDress(siteDressPlan({ ...base, stage, f, hands: 4, left: 1 }));
      if (!g) continue;
      const c = counts(g);
      expect(c.meshes).toBeLessThanOrEqual(SITE_MESH_CAP);
      expect(c.tris).toBeLessThanOrEqual(SITE_BOX_CAP * 12 + 4 * 40 * 12);
      disposeSiteDress(g);
    }
  });

  it('keeps a worker at 0.28 tall (a person, for scale)', () => {
    const g = buildSiteDress(siteDressPlan({ ...base, stage: 1, hands: 1, left: 0.5 }))!;
    const crew = g.getObjectByName('site_crew') as THREE.Mesh;
    const box = new THREE.Box3().setFromObject(crew);
    expect(box.max.y - box.min.y).toBeGreaterThan(SITE_WORKER_HEIGHT * 0.9);
    expect(box.max.y - box.min.y).toBeLessThan(SITE_WORKER_HEIGHT * 1.15);
  });
});

describe('who is on a site', () => {
  it('counts people building a structure, caps the crowd, and lists a hired crew only in its weekday hours', () => {
    const g = newGame(1);
    g.personState.forEach(p => { p.task = 'idle'; p.target = null; });
    expect(siteHands(g)).toEqual({});
    if (g.personState[0]) { g.personState[0].task = 'build'; g.personState[0].target = 's1'; }
    expect(siteHands(g).s1).toBe(g.personState[0] ? 1 : undefined);
    g.clock.t = Math.floor(g.clock.t / 7) * 7 + 4 / 24;   // a Monday, 10 a.m.
    g.crews.push({ id: 'c1', target: 's2', hiredAt: 0, hours: 0, paid: 0 }, { id: 'c2', target: 's1', hiredAt: 0, hours: 0, paid: 0 });
    const h = siteHands(g);
    expect(h.s2).toBe(4);
    expect(h.s1).toBeLessThanOrEqual(SITE_HANDS_MAX);
    g.clock.t = Math.floor(g.clock.t / 7) * 7 + 18 / 24;   // midnight
    expect(siteHands(g).s2).toBeUndefined();
  });
});
