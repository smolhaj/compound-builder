/**
 * Where a wall-top patrol deck and its stairs are, as walkable points (presentation only: no sim rule reads this). The deck geometry (`wall_walk` in
 * perimeterGeometry.ts) is drawn from the same numbers: the bay split, the deck's offset from the wall line, the stair's run. A guard on the wall watch
 * walks the ground to a stair's foot, up it onto the deck, along the deck's bays (never across a gate or garage gap, which has no deck), and down the
 * same way (game/people/FamilyRenderer, `planDeckRoute`). A deck with no stair has no walkable component, so nobody is sent up it. Pure (tested).
 */
import { PERIMETER, type PerimeterKind, type PerimeterRun, type Pt } from '../../sim/perimeter';
import { DECK_W, walkwayAccess } from '../../sim/walkway';
import { insideRing } from '../../sim/compounds';
import { along, solidSpans, trimSpans } from './perimeterGeometry';

const M = 1 / 6;

/** The side of the wall the compound is on (+1 / -1, as the deck geometry's `inSign`): a closed ring is judged by its inside. */
export function deckInSign(pts: readonly Pt[]): 1 | -1 {
  const closedRing = pts.length > 3 && Math.hypot(pts[0][0] - pts.at(-1)![0], pts[0][1] - pts.at(-1)![1]) < 0.6;
  if (!closedRing) return 1;
  const wl = pts.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
  const p0 = along(pts, Math.min(0.3, wl / 2)), left0 = { x: p0.x - p0.dz * 0.3, z: p0.z + p0.dx * 0.3 };
  return insideRing(pts as Pt[], left0.x, left0.z) ? 1 : -1;
}

/** The deck's offset from the wall line (thick walls carry it centered, thin ones on brackets set back inside) and the stair's shape, by host wall. */
export function deckShape(host: PerimeterKind): { off: number; uIn: number; rise: number; steps: number; run1: number; contLike: boolean; bayLen: number } {
  const contLike = host === 'container_wall' || host === 'container_stack';
  const thick = contLike || host === 'concrete_wall' || host === 'stone_wall';
  const off = thick ? 0 : 0.5 * M + DECK_W / 2 - 0.1 * M;
  const rise = PERIMETER[host].height, steps = Math.max(8, Math.round(rise / (0.19 * M)));
  return { off, uIn: off + DECK_W / 2, rise, steps, run1: steps * 0.26 * M, contLike, bayLen: contLike ? 12.2 * M : 3 * M };
}

/** The number of bays a span is cut into. */
export const bayCount = (s0: number, s1: number, bayLen: number): number => Math.max(1, Math.round((s1 - s0) / bayLen));

export interface DeckNode { x: number; z: number; /** Unit normal toward the compound (a figure's lateral offset goes along it). */ nx: number; nz: number; s: number }
export interface DeckStair {
  /** On the ground at the stair's foot. */ foot: [number, number];
  /** The stair's top step (the deck's inner edge). */ top: [number, number];
  /** The deck node the stair lands on. */ node: number;
}
export interface DeckLayout {
  hostKind: PerimeterKind;
  nodes: DeckNode[];
  /** `link[i]`: node i and node i+1 are joined by deck (false across a gate or garage gap). */
  link: boolean[];
  /** Extra joins between two nodes (the end of a closed ring meets its start). */
  joins: Array<[number, number]>;
  stairs: DeckStair[];
  /** The nodes a guard may be posted at: those on a stretch of deck that has a stair. */
  goalNodes: number[];
}

/** Lay out the deck of `walk` (a finished wall-top run) on `hostKind`. `inside`: ground inside a dome's shell (a stair whose foot would stand there is left out, as drawn). */
export function deckLayout(walk: Pick<PerimeterRun, 'pts' | 'gates'>, hostKind: PerimeterKind, inside?: (x: number, z: number) => boolean): DeckLayout | null {
  if (walk.pts.length < 2) return null;
  const sh = deckShape(hostKind), inSign = deckInSign(walk.pts);
  const wl = walk.pts.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - walk.pts[i - 1][0], p[1] - walk.pts[i - 1][1]) : 0), 0);
  const spans = inside ? trimSpans(solidSpans(walk, wl), walk.pts, inside) : solidSpans(walk, wl);
  const gx = (a: { x: number; dz: number }, u: number) => a.x - a.dz * u * inSign, gz = (a: { z: number; dx: number }, u: number) => a.z + a.dx * u * inSign;
  // stairs that are drawn: clear of a dome, on a span
  const stairs: Array<{ at: number; q: ReturnType<typeof along> }> = [];
  for (const q of walkwayAccess(walk)) {
    const a = along(walk.pts, q.at);
    const reach = sh.uIn + sh.run1;
    if (inside && [0, 0.5, 1].some(f => inside(a.x - a.dz * inSign * reach * f, a.z + a.dx * inSign * reach * f))) continue;
    if (!spans.some(([s0, s1]) => q.at > s0 + 1e-6 && q.at < s1 - 1e-6)) continue;
    // a stair drawn at a corner has its foot on the next wall: nobody is sent up it
    const fx = gx(a, reach), fz = gz(a, reach);
    let acc = 0, own = -1;
    for (let i = 1; i < walk.pts.length && own < 0; i++) { const l = Math.hypot(walk.pts[i][0] - walk.pts[i - 1][0], walk.pts[i][1] - walk.pts[i - 1][1]); if (q.at <= acc + l) own = i; acc += l; }
    const near = (px: number, pz: number) => walk.pts.some((_, i) => i > 0 && i !== own && segDist(px, pz, walk.pts[i - 1], walk.pts[i]) < 0.25);
    if (near(fx, fz) || near(gx(a, sh.uIn), gz(a, sh.uIn))) continue;
    stairs.push({ at: q.at, q: a });
  }
  const nodes: DeckNode[] = [], link: boolean[] = [], dstairs: DeckStair[] = [];
  const nodeAt = (s: number): DeckNode => { const a = along(walk.pts, s); return { x: gx(a, sh.off), z: gz(a, sh.off), nx: -a.dz * inSign, nz: a.dx * inSign, s }; };
  for (const [s0, s1] of spans) {
    const n = bayCount(s0, s1, sh.bayLen);
    nodes.push(nodeAt(s0)); link.push(true);
    for (let i = 0; i < n; i++) {
      const sa = s0 + (s1 - s0) * i / n, sb = s0 + (s1 - s0) * (i + 1) / n;
      const ca = nodes[nodes.length - 1];
      const cb = nodeAt(sb);
      // a stair that lands in this bay joins the deck at its own node on the bay's chord
      for (const st of stairs.filter(t => t.at > sa + 1e-6 && t.at < sb - 1e-6).sort((p, q) => p.at - q.at)) {
        const f = (st.at - sa) / (sb - sa);
        const q = st.q, id = nodes.length;
        nodes.push({ x: ca.x + (cb.x - ca.x) * f, z: ca.z + (cb.z - ca.z) * f, nx: -q.dz * inSign, nz: q.dx * inSign, s: st.at }); link.push(true);
        dstairs.push({ foot: [gx(q, sh.uIn + sh.run1), gz(q, sh.uIn + sh.run1)], top: [gx(q, sh.uIn), gz(q, sh.uIn)], node: id });
      }
      nodes.push(cb); link.push(true);
    }
    link[nodes.length - 1] = false;      // the span's last node does not join the next span's first
  }
  if (nodes.length < 2) return null;
  // a stair exactly at a bay end is joined to the node there
  for (const st of stairs) {
    if (dstairs.some(d => Math.abs(nodes[d.node].s - st.at) < 1e-6)) continue;
    let bi = -1, bd = 1e-3;
    nodes.forEach((nd, i) => { const d = Math.abs(nd.s - st.at); if (d < bd) { bd = d; bi = i; } });
    if (bi >= 0) dstairs.push({ foot: [gx(st.q, sh.uIn + sh.run1), gz(st.q, sh.uIn + sh.run1)], top: [gx(st.q, sh.uIn), gz(st.q, sh.uIn)], node: bi });
  }
  const joins: Array<[number, number]> = [];
  if (spans.length && spans[0][0] < 1e-6 && spans.at(-1)![1] > wl - 1e-6 && Math.hypot(nodes[0].x - nodes.at(-1)!.x, nodes[0].z - nodes.at(-1)!.z) < 0.6) joins.push([0, nodes.length - 1]);
  const layout: DeckLayout = { hostKind, nodes, link, joins, stairs: dstairs, goalNodes: [] };
  const comp = components(layout);
  const withStair = new Set(dstairs.map(d => comp[d.node]));
  layout.goalNodes = nodes.map((_, i) => i).filter(i => withStair.has(comp[i]));
  return layout;
}

const segDist = (px: number, pz: number, a: Pt, b: Pt): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2)) : 0;
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
};

/** Neighbors of deck node `i` (along the deck, across no gap). */
export function deckNeighbors(l: DeckLayout, i: number): number[] {
  const out: number[] = [], n = l.nodes.length;
  if (i > 0 && l.link[i - 1]) out.push(i - 1);
  if (i < n - 1 && l.link[i]) out.push(i + 1);
  for (const [a, b] of l.joins) { if (i === a && !out.includes(b)) out.push(b); if (i === b && !out.includes(a)) out.push(a); }
  return out;
}

/** The connected piece of deck each node belongs to. */
export function components(l: DeckLayout): number[] {
  const comp = new Array<number>(l.nodes.length).fill(-1);
  let c = 0;
  for (let i = 0; i < comp.length; i++) {
    if (comp[i] >= 0) continue;
    const stack = [i]; comp[i] = c;
    while (stack.length) { const k = stack.pop()!; for (const j of deckNeighbors(l, k)) if (comp[j] < 0) { comp[j] = c; stack.push(j); } }
    c++;
  }
  return comp;
}

const dist = (l: DeckLayout, a: number, b: number) => Math.hypot(l.nodes[a].x - l.nodes[b].x, l.nodes[a].z - l.nodes[b].z);

/** Shortest walk along the deck from node `a` to node `b` (node ids, both included), or null when they are on separate pieces. */
export function deckPath(l: DeckLayout, a: number, b: number): number[] | null {
  if (a === b) return [a];
  const n = l.nodes.length, d = new Array<number>(n).fill(Infinity), prev = new Array<number>(n).fill(-1), done = new Array<boolean>(n).fill(false);
  d[a] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && d[i] < Infinity && (u < 0 || d[i] < d[u])) u = i;
    if (u < 0) return null;
    if (u === b) break;
    done[u] = true;
    for (const v of deckNeighbors(l, u)) { const nd = d[u] + dist(l, u, v); if (nd < d[v]) { d[v] = nd; prev[v] = u; } }
  }
  const out = [b];
  while (out[0] !== a) out.unshift(prev[out[0]]);
  return out;
}

export const pathLength = (l: DeckLayout, p: readonly number[]): number => { let L = 0; for (let i = 1; i < p.length; i++) L += dist(l, p[i - 1], p[i]); return L; };

/** The deck node nearest to (x, z). */
export function nearestNode(l: DeckLayout, x: number, z: number): number {
  let best = 0, bd = Infinity;
  l.nodes.forEach((n, i) => { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; best = i; } });
  return best;
}
