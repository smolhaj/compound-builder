import { it } from 'vitest';
import { makeLotSite } from './lotListing';
import { makeScene } from './sceneAudit';
it('probe', () => {
  const rows: string[] = [];
  const site = makeLotSite({ region: 'mountain_west', kind: 'plateau', seed: 1, relief: 7, acres: 40, elevM: 1800 });
  const sc = makeScene(site, 8, 'x');
  const p = sc.parcel; p.sparseCover = true;
  for (let z = 4; z < 66; z += 6) { let s = ''; for (let x = 4; x < 66; x += 4) { const n = p.natural(x, z); s += (n.forest > 0.05 ? '#' : '.') ; } rows.push(`z${z} ${s}`); }
  rows.push(`camp ${sc.camp.x} ${sc.camp.z}`);
  console.log(rows.join('\n'));
});
