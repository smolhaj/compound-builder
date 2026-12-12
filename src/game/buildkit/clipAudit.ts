/**
 * The clip audit's runner (pure TS, no rendering): builds every kit piece with the interior recorder on and reports every solid that
 * stands in a wall, in another piece, outside its room or in a doorway or stair landing. `clipAudit.test.ts` fails on any report
 * that is not on the named allowlist; `scripts/clipAudit.mjs` reads the same kind of boxes from a live scene.
 */
import { CLIP, outsideRoom, penetration, type Solid } from './clip';

/** Overlap that counts as clipping, world units (1 = 6 m): 3 cm. Never loosen it to get green; fix the placement. */
export const TOL = 0.005;

export interface Violation { owner: string; kind: 'wall' | 'item' | 'room' | 'door'; a: string; b: string; depth: number }

const label = (s: Solid): string => `${s.tag}#${s.item}@${s.cx.toFixed(2)},${s.cz.toFixed(2)}y${s.y0.toFixed(2)}`;
const aabb = (s: Solid) => { const c = Math.abs(Math.cos(s.rot)), n = Math.abs(Math.sin(s.rot)); const ex = c * s.hx + n * s.hz, ez = n * s.hx + c * s.hz; return { x0: s.cx - ex, x1: s.cx + ex, z0: s.cz - ez, z1: s.cz + ez }; };

/** Check the solids recorded since `clipReset` for one building. */
export function checkRecorded(owner: string, solids: readonly Solid[] = CLIP.solids, rooms = CLIP.rooms): Violation[] {
  const out: Violation[] = [];
  const mine = [...solids];
  const items = mine.filter(s => s.kind === 'item'), walls = mine.filter(s => s.kind === 'wall'), clears = mine.filter(s => s.kind === 'clear');
  const boxes = new Map<Solid, ReturnType<typeof aabb>>();
  const bb = (s: Solid) => { let b = boxes.get(s); if (!b) boxes.set(s, b = aabb(s)); return b; };
  const near = (a: Solid, b: Solid) => { const p = bb(a), q = bb(b); return p.x0 < q.x1 && p.x1 > q.x0 && p.z0 < q.z1 && p.z1 > q.z0; };
  // one report per piece pair / piece and wall (a table clipping a wall with four legs is one problem)
  const seen = new Set<string>();
  const add = (kind: Violation['kind'], a: Solid, b: Solid | null, depth: number) => {
    const key = `${kind}|${a.item}|${b ? b.item + b.tag + b.cx.toFixed(2) + b.cz.toFixed(2) : ''}`;
    const prev = out.find(v => (v as Violation & { key?: string }).key === key);
    if (prev) { prev.depth = Math.max(prev.depth, depth); return; }
    seen.add(key);
    out.push(Object.assign({ owner, kind, a: label(a), b: b ? label(b) : '', depth }, { key }));
  };
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    for (const w of walls) if (near(a, w)) { const d = penetration(a, w); if (d > TOL) add('wall', a, w, d); }
    for (const r of rooms) if (a.y0 < r.y1 && a.y1 > r.y0 && a.cx > r.left && a.cx < r.right && a.cz > r.back && a.cz < r.front) { const d = outsideRoom(a, r); if (d > TOL) add('room', a, null, d); }
    if (a.solid) for (const c of clears) if (c.item !== a.item && near(a, c)) { const d = penetration(a, c); if (d > TOL) add('door', a, c, d); }
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j];
      if (a.item === b.item || !near(a, b)) continue;
      const d = penetration(a, b);
      if (d > TOL) add('item', a, b, d);
    }
  }
  return out;
}

/**
 * Allowed clips: fragments of `owner|kind|piece a|piece b`, each with the reason it stays (each family has a line in docs/BACKLOG.md).
 * A raw box is a part a builder adds straight to the shell (tag `raw:<layer>:<material>`); the oriented boxes make every other check exact.
 */
export const CLIP_OK: Record<string, string> = {
  'raw:interior:trim': 'window sill board (5 cm thick, 20 cm deep) runs into the back of a piece that stands under the window: the board end is hidden inside the piece',
  'raw:loft:pine_panel': 'loft knee-wall cladding is drawn twice, as a raw panel and as the loft wall run, so the two coincide: one wall, no visible overlap',
  'raw:loft:deck': 'the loft floor slab bears 12 cm into the walls, the chimney breast and the stair top meets it (no stairwell hole is cut): all hidden inside solid mass',
  'raw:loft:wood_dark': 'loft floor beam ends bear into the wall: hidden inside the wall',
  'raw:interior:concrete': 'wet-wall and floor panels of the basement rooms are drawn on the wall line: the panel is inside the wall thickness, not visible',
  'raw:interior:bulb': 'the lamp bulb sits inside its iron cage: one object drawn as two parts',
  'raw:interior:steel': 'the floor hatch frame sits on the shaft wall top: hidden seam',
  'bunker_corridor/bunker|wall|bench#4@0.17': 'a bunk-room bench ends 3 cm into the board lining: flush against the wall',
  'root_cellar/': 'the chest freezer lid hinge reaches 7 cm into the cellar door leaf (door and freezer share the entry bay)',
  'micro_hydro/': 'the dump-load heater box touches the door leaf by 4 cm',
};

/** Is this report on the named allowlist? */
export const namedClip = (v: Violation): boolean => Object.keys(CLIP_OK).some(k => `${v.owner}|${v.kind}|${v.a}|${v.b}`.includes(k));

export { CLIP };
