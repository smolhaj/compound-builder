import { it, vi } from 'vitest';
import * as THREE from 'three';
vi.mock('./materials', () => ({ kitMaterial: (m: string) => { const x = new THREE.MeshStandardMaterial(); x.name = `kit_${m}`; return x; }, setWindowGlow: () => {} }));
import { buildLayers } from './buildings';
import { KIT } from './kit';
import { AUDIT } from './shell';
import { ALL_SETS, ROOM_KITS, takesSets } from '../../sim/furnishSets';
it('counts', () => {
  const rows: string[] = [];
  for (const kind of Object.keys(KIT).filter(takesSets)) {
    const cnt = (s: readonly any[]) => { AUDIT.on = true; AUDIT.shells.length = 0; AUDIT.furniture.length = 0; buildLayers(KIT[kind], 1, { furnish: s }); const n = AUDIT.furniture.filter(f => f.kind === 'I').length; const sp = AUDIT.shells[0]?.spec; AUDIT.on = false; return [n, sp] as const; };
    const [b, sp] = cnt([]); const [a] = cnt(ALL_SETS);
    const per = ROOM_KITS.map(k => cnt([k])[0] - b).join(',');
    rows.push(`${kind} sleeps=${KIT[kind].sleeps} W=${sp?.W?.toFixed(2)} D=${sp?.D?.toFixed(2)} base=${b} all=+${a - b} perKit[${per}]`);
  }
  console.log(rows.join('\n'));
});
