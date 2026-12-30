import { expect, it } from 'vitest';
import { gateScene } from './siege';
import { CLASSIC } from './site';
import { newGame } from './state';
import { parseLayout } from './layout';
import { planRun, type Pt } from './perimeter';

it('a crew that talks at the gate stays outside the wall, whichever way it runs and whether or not the drive crosses it', () => {
  const inside: string[] = [];
  let n = 0;
  for (const lay of ['road:cornerR', 'facing:E', 'facing:S,road:across', 'facing:N,road:bendL']) for (const [ox, oz] of [[0, 0], [6, -8], [-9, 7]]) {
    const g = newGame(7, undefined, undefined, { site: { ...CLASSIC, region: 'mountain_west', layout: parseLayout(lay) } }), h = g.site.home, cx = (h.x0 + h.x1) / 2 + ox, cz = (h.z0 + h.z1) / 2 + oz;
    g.structures.push({ id: 'h', kind: 'timber_cabin', x: cx, z: cz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as never);
    const pts: Pt[] = [[cx - 10, cz - 10], [cx + 10, cz - 10], [cx + 10, cz + 10], [cx - 10, cz + 10], [cx - 10, cz - 10]], r = planRun(g, 'container_wall', pts); r.done = r.hours; r.finishedAt = 0;
    for (let seed = 1; seed < 5; seed++) for (const e of gateScene(g, { size: 8, kind: 'gang', id: 'e1' }, 'defend', 'good', seed).events) if (e.kind === 'move' && e.unit.startsWith('r')) { n++; if (Math.abs(e.x - cx) < 10 && Math.abs(e.z - cz) < 10) inside.push(`${lay} ${ox} seed ${seed} ${e.unit} at ${e.t}`); }
  }
  expect(n).toBeGreaterThan(500);
  expect(inside).toEqual([]);
});
