/**
 * Blueprint view of the compound (docs/DECISIONS.md, "Blueprint view"): what stands where and what it is for, as a flat list of
 * labelled marks and outlines plus the readouts a defender wants (defense score, wall, how far the watch sees, the lanes in).
 * Pure: it reads the game and builds data; game/blueprint/BlueprintOverlay.ts draws it. Nothing here is saved.
 */
import { KIT, footprint } from '../buildkit/kit';
import { PERIMETER, needsMeans, runFinished, wallLength, type Pt } from '../../sim/perimeter';
import { hasGateMotor, hasIntercom, hasSallyGate } from '../../sim/gateSecurity';
import { hasGateHouse } from '../../sim/richSinks';
import { TOWERS, isTower } from '../../sim/towers';
import { yardRings } from '../../sim/compounds';
import { isFinished } from '../../sim/construction';
import { lightMode, type LightMode } from '../../sim/lights';
import { defenseReport } from '../../sim/defenseReport';
import { lanesOf } from '../../sim/terrainState';
import { terrainDefense } from '../../sim/terrainFx';
import { fogNow } from '../../sim/fogFx';
import { sensorSightM, fogReadout } from '../../sim/fog';
import { SALLY } from '../../sim/rings';
import { DOOR, doorTierOf, holdSeconds } from '../../sim/doorBreach';
import { gatesUsed } from '../../sim/gateVetting';
import type { GameState } from '../../sim/state';
import { lengthText } from '../../sim/units';
import { radiationKnown, radiationSub, radiationSummary, shelterRows, type RadTone } from '../../sim/shelterView';

export type MarkCat = 'home' | 'work' | 'food' | 'water' | 'power' | 'bunker' | 'tower' | 'gate' | 'ring' | 'tunnel' | 'bridge' | 'wall';

export interface BpMark {
  id: string;
  cat: MarkCat;
  x: number;
  z: number;
  /** The name (short), and one line under it (role / state). */
  label: string;
  sub?: string;
  /** Radiation view (nuclear run, warning out): colors the sub line by the dose a shelter here allows. */
  tone?: RadTone;
  /** Higher wins when labels crowd. */
  prio: number;
  /** Lift above the ground, world units, so a label floats clear of the roof. */
  lift: number;
}

export interface BpOutline {
  id: string;
  cat: MarkCat;
  pts: Pt[];
  closed: boolean;
  /** Dashed look for things underground. */
  under?: boolean;
}

export interface BpReadout {
  score: number;
  label: string;
  barrierPct: number;
  detectionPct: number;
  rings: number;
  gates: number;
  towers: number;
  /** Lanes the terrain gives a crew, hardest going first is the best for the defense. */
  lanes: number;
  laneHardness: number | null;
  chokeHeld: boolean;
  terrainScore: number;
  /** How far each sensor sees in today's fog (m). */
  sight: { eye: number; camera: number; nvg: number; thermal: number };
  fogLabel: string;
  /** Nuclear run with the warning out: the shelter summary line (sim/radiation.ts). */
  radiation?: string;
}

export interface BlueprintPlan { marks: BpMark[]; outlines: BpOutline[]; readout: BpReadout }

const CAT_OF: Record<string, MarkCat> = { home: 'home', work: 'work', food: 'food', sanitation: 'work', water: 'water', power: 'power', bunker: 'bunker', defense: 'tower' };
const PRIO: Record<MarkCat, number> = { home: 8, tower: 7, gate: 9, ring: 8, tunnel: 8, bridge: 8, bunker: 5, work: 5, food: 4, water: 3, power: 3, wall: 1 };

const corners = (b: { x0: number; z0: number; x1: number; z1: number }): Pt[] => [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]];

/** Point at distance d along a polyline. */
function along(pts: readonly Pt[], d: number): Pt {
  let left = Math.max(0, d);
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (left <= l || i === pts.length - 1) { const t = l > 0 ? Math.min(1, left / l) : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; }
    left -= l;
  }
  return pts[0];
}

const area = (p: readonly Pt[]): number => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a) / 2; };

const TUNNEL_NAME: Record<string, string> = { rock_tunnel: 'Rock tunnel', tunnel_bridge: 'Tunnel-bridge', slope_tunnel: 'Slope tunnel', escape_tunnel: 'Escape tunnel', underground_passage: 'Underground passage' };

/** What crowns a wall, in words for its label: razor coils or live wire stop climbers, a patrol deck puts guards on it (they stack: coils ride the deck's outer rail). */
function topWords(s: GameState, r: { id: string; razor?: boolean; electric?: boolean }): string {
  const bits: string[] = [];
  if (s.perimeter.some(x => x.hostId === r.id && x.kind === 'wall_walk' && runFinished(x))) bits.push('patrol deck');
  if (r.razor) bits.push('razor coils'); else if (r.electric) bits.push('live wire');
  return bits.length ? ` · ${bits.join(' and ')} on top` : '';
}

/** What stands on the drive's gate, in words for its label (sim/gateSecurity.ts, sim/richSinks.ts): the kit the drawing shows there. */
export function gateKitWords(s: GameState): string[] {
  const bits: string[] = [];
  if (hasSallyGate(s)) bits.push('double gate');
  if (hasIntercom(s)) bits.push('intercom and camera');
  if (hasGateMotor(s)) bits.push('caged motor');
  if (hasGateHouse(s)) bits.push('gate house');
  return bits;
}

/** What a tower is, in a line: its type, how much farther it sees, and what it carries. */
export function towerWords(st: { kind: string; high?: number }, light?: LightMode): string {
  const t = TOWERS[st.kind as keyof typeof TOWERS];
  const bits = [t.name.toLowerCase(), `sees ${lengthText(Math.round(t.viewR * 6))} farther`];
  // (a floodlight tower at rest shows only a faint lens glow at night: say when its lamps come on)
  if (t.turret) bits.push('automated turret'); else if (t.mount) bits.push('mounted gun'); else if (t.flood) bits.push(light === 'on' ? 'floodlights lit all night' : light === 'off' ? 'floodlights switched off' : 'floodlights wake on a threat');
  if ((st.high ?? 0) > 0.1) bits.push('high ground');
  return bits.join(' · ');
}

export function blueprintPlan(s: GameState): BlueprintPlan {
  const marks: BpMark[] = [], outlines: BpOutline[] = [];
  let towerNo = 0;
  const rad = radiationKnown(s) ? new Map(shelterRows(s).map(r => [r.id, r])) : null;

  // buildings
  for (const st of s.structures) {
    if (st.unplaced) continue;
    const def = KIT[st.kind];
    if (!def) continue;
    if (isTower(st.kind)) {
      towerNo++;
      marks.push({ id: st.id, cat: 'tower', x: st.x, z: st.z, label: `Tower ${towerNo}`, sub: isFinished(st) ? towerWords(st, lightMode(s, st.id)) : 'being built', prio: PRIO.tower, lift: 2.2 });
      continue;
    }
    const cat = CAT_OF[def.category] ?? 'work';
    const fp = footprint(def, st.x, st.z, st.rot, false);
    outlines.push({ id: st.id, cat, pts: corners(fp), closed: true, under: def.level === 'underground' });
    const role = def.sleeps > 0 ? `sleeps ${def.sleeps}` : def.shelters ? `shelters ${def.shelters}` : def.category === 'defense' ? 'defense and vehicles' : def.category === 'work' ? 'work' : def.category;
    const rr = rad?.get(st.id);
    marks.push({ id: st.id, cat: def.level === 'underground' ? 'bunker' : cat, x: st.x, z: st.z, label: def.name, sub: rr ? `${role} · ${radiationSub(rr)}` : isFinished(st) ? role : 'being built', tone: rr?.tone, prio: PRIO[cat] + (def.sleeps > 0 ? 1 : 0), lift: 1.2 });
  }

  // rings, gates, tunnels, bridges, long walls
  const rings = yardRings(s).sort((a, b) => area(b.pts) - area(a.pts));
  const ringIds = new Map(rings.map((r, i) => [r.id, i + 1]));
  let gates = 0, kitShown = false;
  const kit = gateKitWords(s);
  // which ring's gate checks visitors (sim/gateVetting.ts: the outer gate, the inner one, both or neither)
  const vetting = gatesUsed(s, s.gate.vet ?? 'none');
  for (const r of s.perimeter) {
    const d = PERIMETER[r.kind];
    if (d.wallTop || r.pts.length < 2) continue;
    const fin = runFinished(r);
    const ringNo = ringIds.get(r.id);
    const tunnel = d.bore || d.span || d.twoWay || d.egressOnly || r.kind === 'slope_tunnel';
    if (tunnel) {
      const name = TUNNEL_NAME[r.kind] ?? d.name;
      outlines.push({ id: r.id, cat: d.span ? 'bridge' : 'tunnel', pts: r.pts, closed: false, under: !d.span });
      const mid = along(r.pts, wallLength(r) / 2);
      // a tunnel with a door (a tunnel-bridge, a slope tunnel, a rock bore): the tier and how long it typically holds (sim/doorBreach.ts)
      const doored = r.kind === 'tunnel_bridge' || r.kind === 'slope_tunnel' || r.kind === 'rock_tunnel';
      const hold = doored ? holdSeconds(doorTierOf(r.kind, !!d.bore)) : null;
      const sec = (x: number) => x > DOOR.GIVE_UP ? 'longer than a crew stays' : `${Math.round(x)} s`;   // (a crew gives up after DOOR.GIVE_UP seconds)
      const doorWords = hold ? `${r.kind === 'rock_tunnel' ? 'blast' : 'steel'} door: by hand ${sec(hold.hand)}, a ram ${sec(hold.ram)}` : '';
      marks.push({ id: r.id, cat: d.span ? 'bridge' : 'tunnel', x: mid[0], z: mid[1], label: name, sub: !fin ? 'being built' : r.dropped ? 'dropped' : doorWords ? `${d.vehicleWay ? 'vehicles and people' : 'people'} · ${doorWords}` : d.vehicleWay ? 'vehicles and people' : d.egressOnly ? 'way out only' : 'people', prio: PRIO.tunnel, lift: 1.4 });
      continue;
    }
    if (ringNo) {
      outlines.push({ id: r.id, cat: 'ring', pts: r.pts, closed: true });
      // label the middle of the ring's longest side (the corners are where the towers' labels stand)
      let top: Pt = r.pts[0], bestLen = -1;
      for (let i = 1; i < r.pts.length; i++) { const l = Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]); if (l > bestLen) { bestLen = l; top = [(r.pts[i][0] + r.pts[i - 1][0]) / 2, (r.pts[i][1] + r.pts[i - 1][1]) / 2]; } }
      marks.push({ id: r.id, cat: 'ring', x: top[0], z: top[1], label: `${ringNo === 1 ? 'Outer' : 'Inner'} ring wall ${ringNo}`, sub: `${d.name.toLowerCase()} · stops ${Math.round(d.blocks.people * 100)}% of a crew${topWords(s, r)}`, prio: PRIO.ring, lift: 1.1 });
    } else if (d.blocks.people >= 0.3) {
      outlines.push({ id: r.id, cat: 'wall', pts: r.pts, closed: false });
      const mid = along(r.pts, wallLength(r) / 2);
      marks.push({ id: r.id, cat: 'wall', x: mid[0], z: mid[1], label: d.name, sub: fin ? `stops ${Math.round(d.blocks.people * 100)}% of a crew${needsMeans(r.kind) ? ' · a ladder or charge to get over' : ''}${topWords(s, r)}` : 'being built', prio: PRIO.wall, lift: 0.9 });
    }
    if (fin) for (const [i, g] of r.gates.entries()) {
      const p = along(r.pts, g.at);
      gates++;
      const checks = !g.sally && ringNo !== undefined && ((ringNo === 1 && vetting.includes('outer')) || (ringNo === rings.length && rings.length >= 2 && vetting.includes('inner')));
      // the drive's kit (double gate, intercom, motor, gate house) is drawn on the first way in: say so on that gate
      const kitHere = !g.sally && !g.garage && !kitShown && kit.length > 0;
      if (kitHere) kitShown = true;
      // the gate garage is one thing on the plan: its own building label says so, and takes the gate's width (a second 'Gate garage' label sat on top of it and the motor court's)
      const garageMark = g.garage && !g.sally ? marks.filter(m => m.cat === 'tower' && m.label === KIT.gate_garage?.name).sort((a, b) => Math.hypot(a.x - p[0], a.z - p[1]) - Math.hypot(b.x - p[0], b.z - p[1]))[0] : undefined;
      if (garageMark && Math.hypot(garageMark.x - p[0], garageMark.z - p[1]) < 6) { garageMark.sub = `drive-through gate, ${lengthText(g.w * 6)} wide${garageMark.sub ? ' · ' + garageMark.sub : ''}`; continue; }
      marks.push({ id: `${r.id}:g${i}`, cat: 'gate', x: p[0], z: p[1], label: g.sally ? 'Sally port' : g.garage ? 'Gate garage' : 'Gate', sub: g.sally ? `defenders counterattack from here · ${lengthText(Math.round(SALLY.W * 6 * 10) / 10)}` : `${lengthText(g.w * 6)} wide${checks ? ' · visitors checked here' : ''}${kitHere ? ` · ${kit.join(', ')}` : ''}`, prio: PRIO.gate, lift: 1.1 });
    }
  }

  // readout
  const rep = defenseReport(s);
  const lanes = lanesOf(s);
  const hardness = lanes.length ? Math.min(...lanes.map(l => l.hardness)) : null;
  const td = terrainDefense(s);
  const fog = fogNow(s);
  const sight = { eye: sensorSightM(fog, 'eye'), camera: sensorSightM(fog, 'camera'), nvg: sensorSightM(fog, 'nvg'), thermal: sensorSightM(fog, 'thermal') };
  const towers = marks.filter(m => m.cat === 'tower').length;
  return {
    marks, outlines,
    readout: {
      score: rep.score, label: rep.label, barrierPct: Math.round(rep.barrier), detectionPct: Math.round(rep.detection), rings: rings.length, gates, towers,
      lanes: lanes.length, laneHardness: hardness === null ? null : Math.round(hardness * 10) / 10, chokeHeld: td.held, terrainScore: Math.round(td.score * 100), sight, fogLabel: fogReadout(fog), radiation: rad ? radiationSummary(s) : undefined,
    },
  };
}

export interface ScreenMark { id: string; x: number; y: number; prio: number }

/**
 * The point `declutter` should test for a label drawn with `translate(-50%, -100%)` at (x, y): the box sits above its anchor, so its centre is half a
 * box higher. Testing the anchor itself let two labels a half-box apart overlap on screen (Lanes overlay, small compound).
 */
export const labelCentre = (m: { x: number; y: number; h: number }): { x: number; y: number } => ({ x: m.x, y: m.y - m.h / 2 });

/**
 * Greedy declutter: highest priority first, a label stays when it clears every label already placed (a box of w × h around the point).
 * Marks off screen (`x`/`y` null) are dropped. At most `max` labels so a crowded compound stays readable.
 */
export function declutter(marks: ReadonlyArray<{ id: string; x: number; y: number; prio: number; w: number; h: number }>, max = 60): string[] {
  const placed: Array<{ x: number; y: number; w: number; h: number }> = [], out: string[] = [];
  for (const m of [...marks].sort((a, b) => b.prio - a.prio || (a.id < b.id ? -1 : 1))) {
    if (out.length >= max) break;
    if (placed.some(p => Math.abs(p.x - m.x) < (p.w + m.w) / 2 && Math.abs(p.y - m.y) < (p.h + m.h) / 2)) continue;
    placed.push(m); out.push(m.id);
  }
  return out;
}
