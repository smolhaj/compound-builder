import { it } from 'vitest';
import { REGION_IDS } from './regions';
import { CLASSIC, HOME_RECT, type Site } from './site';
import { entrance2Range, onDrive, sidePlanFor } from './sideRoad';
import { roadPlanFor } from './roadState';
it('z', { timeout: 400000 }, () => { const out: string[] = [];
  for (const region of REGION_IDS) for (const road of ['cornerL', 'cornerR'] as const) for (const acres of [20, 40] as const) { const site = { ...structuredClone(CLASSIC), region, acres, home: HOME_RECT[acres], creek: false, layout: { facing: 'E', road } } as Site, [lo, hi] = entrance2Range(site)!, first = roadPlanFor(site, 7);
    for (const k of [0.1, 0.8]) { const sp = sidePlanFor(site, 7, lo + (hi - lo) * k)!; if (sp.problem) continue; const p = sp.plan.pts; let w = '';
      for (let i = 1; i < p.length; i++) { const ds = p[i].s - p[i - 1].s, gr = (p[i].y - p[i - 1].y) / ds; if (ds > .2 && Math.abs(gr) > .125) { const o = onDrive(first.pts, p[i].x, p[i].z); const f = first.pts.findIndex(q => q.s >= o.s), fg = f > 0 ? (first.pts[f].y - first.pts[f - 1].y) / (first.pts[f].s - first.pts[f - 1].s) : 0; w += ` s${(sp.plan.lengthU - p[i].s).toFixed(1)} g${gr.toFixed(3)} d${o.d.toFixed(2)} fg${fg.toFixed(3)}`; } }
      if (w) out.push(`${region} ${road} ${acres} ${k} joinS ${sp.joinS.toFixed(1)}/${first.lengthU.toFixed(1)} structs ${sp.plan.structures.map(x => x.kind + x.s0.toFixed(0) + '-' + x.s1.toFixed(0))} L${sp.plan.lengthU.toFixed(0)}:${w}`); } }
  console.log(out.join('\n')); throw new Error('x'); });
