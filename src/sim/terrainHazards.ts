/**
 * Terrain hazards by region (docs/depth/terrain_hazards.md): slow, readable ground hazards tied to the lot's geometry and the region. Standard
 * difficulty only: on Cozy and Hardcore every entry point returns before it reads or writes state, so those runs replay exactly as before.
 *
 * Every hazard is `events a year` (region x lot kind) times `the chance one building is hit when it happens` (geometry, material, works). The
 * product is the yearly chance the readouts show, so the number the player reads is the number the dice roll. Events roll from a seeded stream
 * of their own. Pure; no three.js.
 */
import { sentenceName } from './kindName';
import { calendarOf, dayIndex, type GameState, type Structure } from './state';
import { mulberry32 } from './rng';
import { isFinished, knockBack } from './construction';
import { blueprintOf } from './construction';
import { isHome } from './blueprints';
import { premium, materialsValue } from './paperwork';
import { domeImmune, shelterLine } from './domeShelter';
import { wallHoldsAt, wallOf } from './retaining';
import { nearDrain } from './drainage';
import { rainStormOn, weatherOf } from './weatherThreats';
import { HAZARD_KINDS, HAZARD_NAME, RIDER, WORKS, groundFor, risksAt, riskLine, type HazardKind, type HazardRisk, type HazardGround, type Mitigation, type RiskBand } from './terrainHazardRisk';
export * from './terrainHazardRisk';
import { EVENTS, LOT_K, hazardRegionWords } from './terrainHazardRisk';
import { scarMult } from './fireAftermath';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const LABEL = (kind: string): string => sentenceName(kind);   // (called, never copied: scripts/importOrder.test.ts)
const UNDER = /^(bunker_|root_cellar|escape)/;
const LOW_KINDS = new Set(['root_cellar', 'garden', 'field', 'outhouse', 'well_hand']);
const eventsOf = (g: HazardGround, kind: HazardKind): number => (EVENTS[kind][g.region] ?? 0) * (LOT_K[kind] ? (g.lotKind ? LOT_K[kind]![g.lotKind] ?? 0.3 : 0.3) : 1);

// ── a game's state ──

export interface HazardWork { kind: HazardKind; structureId: string; day: number }
export interface HazardPending { kind: HazardKind; at: number }
export interface HazardState {
  works: HazardWork[];
  pending: HazardPending[];
  /** The ground rider on the insurance (earth movement). */
  rider?: boolean;
  /** Last day each hazard struck (a quiet spell between two). */
  last: Partial<Record<HazardKind, number>>;
}
export const hazardsOf = (s: GameState): HazardState => (s.hazards ??= { works: [], pending: [], last: {} });

/** Standard only: Cozy and Hardcore keep the ground they have always had. */
export const hazardsOn = (s: GameState): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';

const lived = (s: GameState): Structure[] => s.structures.filter(st => !st.unplaced && isFinished(st));

export function mitigationFor(s: GameState, st: Structure): Mitigation {
  const works = new Set<HazardKind>((s.hazards?.works ?? []).filter(w => w.structureId === st.id).map(w => w.kind));
  return { works, wall: wallHoldsAt(s, st.x, st.z) || !!wallOf(s, st)?.state && wallOf(s, st)!.state === 'standing', drained: nearDrain(s, st.x, st.z) };
}

const memo = new WeakMap<GameState, { key: string; map: Map<string, HazardRisk[]> }>();
/** The risks of a placed building (cached for the day's state of its works). */
export function structureRisks(s: GameState, st: Structure): HazardRisk[] {
  if (!hazardsOn(s) || st.unplaced || UNDER.test(st.kind) && st.kind !== 'root_cellar') return [];
  const g = groundFor(s.site), mit = mitigationFor(s, st);
  return risksAt(g, st.x, st.z, st.kind, mit, (st.grade ?? 0) >= 0.12);
}
void memo;

/** Every placed building with its risks (the worst first), for the overlay and the Defense tab. */
export function allRisks(s: GameState): Array<{ st: Structure; risks: HazardRisk[] }> {
  if (!hazardsOn(s)) return [];
  return s.structures.filter(st => !st.unplaced).map(st => ({ st, risks: structureRisks(s, st) })).filter(x => x.risks.length).sort((a, b) => Math.max(...b.risks.map(r => r.pYear)) - Math.max(...a.risks.map(r => r.pYear)));
}

export const worstBand = (risks: readonly HazardRisk[]): RiskBand | null => risks.reduce<RiskBand | null>((a, r) => (a === 'high' || r.band === 'high' ? 'high' : a === 'moderate' || r.band === 'moderate' ? 'moderate' : 'low'), null);

// ── works and the rider ──

export const workPrice = (kind: HazardKind, structureKind: string): number => Math.round(WORKS[kind].usd * (isHome(structureKind) ? 1 : 0.5));

/** Why this work cannot be bought for this building (null: it can). */
export function workProblem(s: GameState, structureId: string, kind: HazardKind): string | null {
  if (!hazardsOn(s)) return 'Not on this difficulty.';
  const st = s.structures.find(x => x.id === structureId);
  if (!st || st.unplaced) return 'No such building.';
  if ((s.hazards?.works ?? []).some(w => w.structureId === structureId && w.kind === kind)) return 'Already done.';
  if (!structureRisks(s, st).some(r => r.kind === kind)) return 'Nothing here for it to cut.';
  if (s.disaster.tracks.banks < 0.5 || s.disaster.tracks.deliveries < 0.3) return 'No contractor is working now.';
  const price = workPrice(kind, st.kind);
  if (s.money < price) return `It costs $${price.toLocaleString('en-US')}.`;
  return null;
}

/** Buy a work for a building. Returns a log line, or a refusal beginning "Cannot". */
export function buyWork(s: GameState, structureId: string, kind: HazardKind): string {
  const why = workProblem(s, structureId, kind);
  if (why) return `Cannot do that: ${why}`;
  const st = s.structures.find(x => x.id === structureId)!, price = workPrice(kind, st.kind);
  s.money -= price;
  hazardsOf(s).works.push({ kind, structureId, day: dayIndex(s.clock.t) });
  const line = `${WORKS[kind].name} at the ${LABEL(st.kind)}: $${price.toLocaleString('en-US')}. ${WORKS[kind].blurb}`;
  return line;
}

/** Yearly price of the ground rider (0: no policy to add it to). */
export const riderPrice = (s: GameState): number => (s.paper.insured ? Math.round(premium(s) * RIDER.SHARE) : 0);

export function toggleRider(s: GameState): string {
  const H = hazardsOf(s);
  if (!H.rider) {
    if (!s.paper.insured || riderPrice(s) <= 0) return 'Cannot add it: there is no homeowner policy to add it to.';
    H.rider = true;
    return `Added the ground rider: $${riderPrice(s).toLocaleString('en-US')} a year, paid monthly. It pays ${Math.round(RIDER.PAYS * 100)}% of the materials after a slide, rockfall, avalanche, sinkhole or earthquake.`;
  }
  H.rider = false;
  return 'Dropped the ground rider. Earth movement is excluded again.';
}

function groundClaim(s: GameState, st: Structure, share: number): string {
  const H = s.hazards;
  if (!s.paper.insured) return '';
  if (!H?.rider) return ' The policy excludes earth movement, so nothing was paid.';
  if (s.disaster.tracks.banks < 0.5) return '';
  const pay = Math.round(materialsValue(st.kind) * share * RIDER.PAYS);
  if (pay <= 0) return '';
  s.money += pay;
  return ` The ground rider paid $${pay.toLocaleString('en-US')}.`;
}

// ── the days ──

/** Days of each hazard's window (day of year, from-to; wraps), and how long it is. */
const WINDOW: Record<HazardKind, { from: number; to: number; days: number; lead: number }> = {
  slump: { from: 60, to: 150, days: 91, lead: 2 },
  rockfall: { from: 60, to: 120, days: 61, lead: 1 },
  avalanche: { from: 335, to: 90, days: 121, lead: 1 },
  ice_jam: { from: 60, to: 110, days: 51, lead: 1 },
  canyon_flood: { from: 150, to: 270, days: 121, lead: 0 },
  quake: { from: 1, to: 365, days: 365, lead: 2 },
  sinkhole: { from: 60, to: 150, days: 91, lead: 3 },
};
const inWindow = (doy: number, a: number, b: number) => (a <= b ? doy >= a && doy <= b : doy >= a || doy <= b);

/** How much likelier an event is today than the window's average (a rain storm, just after a blizzard, the fall freeze-thaw). */
function dayWeight(s: GameState, kind: HazardKind, doy: number, day: number): number {
  const rain = rainStormOn(s, day), w = weatherOf(s);
  const blizzard = w.active?.kind === 'blizzard' || (day - w.last <= 3 && w.last > 0);
  if (kind === 'slump') return rain ? 5 : inWindow(doy, 60, 150) ? 1 : 0;
  if (kind === 'sinkhole') return rain ? 4 : inWindow(doy, 60, 150) ? 1 : 0;
  if (kind === 'avalanche') return inWindow(doy, 335, 90) ? (blizzard ? 6 : 1) : 0;
  if (kind === 'rockfall') return inWindow(doy, 60, 120) || inWindow(doy, 280, 340) ? (inWindow(doy, 60, 120) ? 1 : 0.8) : 0;
  if (kind === 'ice_jam') return inWindow(doy, 60, 110) ? 1 : 0;
  if (kind === 'canyon_flood') return inWindow(doy, 150, 270) ? (w.active?.kind === 'flash_flood' ? 0 : 1) : 0;
  return 1;
}

const WARNING: Record<HazardKind, (where: string) => string> = {
  slump: w => `The slope is moving: cracks have opened in the hillside above ${w} and the springs are running muddy. A slide could come in a day or two.`,
  rockfall: w => `Stones are rattling down the face above ${w} in the night: the frost is working the rock loose.`,
  avalanche: w => `Avalanche bulletin: danger is considerable on the steep slopes above ${w}. Snow is loaded and unstable.`,
  ice_jam: w => `The ice is breaking up and piling at the bend near ${w}: the creek is backing up behind it.`,
  canyon_flood: w => `The creek has gone brown and is rising fast: a storm broke upstream. Stay out of the channel near ${w}.`,
  quake: () => 'A small shock rattled the dishes and the dogs are uneasy: foreshocks, perhaps.',
  sinkhole: w => `A pond has drained overnight and a dimple has opened in the ground near ${w}: the ground is going down.`,
};

/** The slow ground hazards of one day. Standard difficulty only. Returns log lines. */
export function hazardDay(s: GameState): string[] {
  if (!hazardsOn(s)) return [];
  const out: string[] = [];
  const day = dayIndex(s.clock.t), { doy } = calendarOf(s.clock);
  const g = groundFor(s.site);
  const built = lived(s);
  const H = s.hazards;
  // the ground rider is paid monthly with the policy
  if (H?.rider && s.paper.insured && day % 30 === 0 && s.disaster.tracks.banks >= 0.5) s.money -= Math.round(riderPrice(s) / 12);
  // warnings that come due
  if (H?.pending.length) {
    const due = H.pending.filter(p => p.at <= day);
    H.pending = H.pending.filter(p => p.at > day);
    for (const p of due) strike(s, g, p.kind, day, out);
  }
  if (!built.length) return out;
  for (let i = 0; i < HAZARD_KINDS.length; i++) {
    const kind = HAZARD_KINDS[i];
    const ev = eventsOf(g, kind) * (kind === 'slump' ? scarMult(s) : 1);   // a burn scar sheds slides (sim/fireAftermath.ts)
    if (ev <= 0) continue;
    const wt = dayWeight(s, kind, doy, day);
    if (wt <= 0) continue;
    if (H && day - (H.last[kind] ?? -999) < 30) continue;
    if (H?.pending.some(p => p.kind === kind)) continue;
    const r = mulberry32(s.seed * 7121 + day * 131 + i * 977 + 11);
    // daily chance: the year's events spread over the window, weighted by today
    const p = kind === 'quake' ? ev / 365 : ev * wt / WINDOW[kind].days;
    if (r() >= p) continue;
    // nothing exposed enough to matter: the event passes unseen (the risk lines already said so)
    const exposed = built.some(st => structureRisks(s, st).some(x => x.kind === kind));
    if (!exposed) continue;
    const lead = kind === 'quake' ? (r() < 0.33 ? WINDOW.quake.lead : 0) : WINDOW[kind].lead;
    const hard = built.filter(st => structureRisks(s, st).some(x => x.kind === kind)).sort((a, b) => Math.max(...structureRisks(s, b).filter(x => x.kind === kind).map(x => x.pBare)) - Math.max(...structureRisks(s, a).filter(x => x.kind === kind).map(x => x.pBare)))[0];
    if (lead > 0) {
      hazardsOf(s).pending.push({ kind, at: day + lead });
      const line = WARNING[kind](`the ${LABEL(hard.kind)}`);
      out.push(line);
      s.disaster.news.push({ t: s.clock.t, text: line, tone: 1 });
    } else strike(s, g, kind, day, out, WARNING[kind](`the ${LABEL(hard.kind)}`));
  }
  return out;
}

/** The event comes: each exposed building rolls against its own chance. */
function strike(s: GameState, g: HazardGround, kind: HazardKind, day: number, out: string[], lead?: string): void {
  hazardsOf(s).last[kind] = day;
  if (lead) out.push(lead);
  const r = mulberry32(s.seed * 9173 + day * 53 + HAZARD_KINDS.indexOf(kind) * 389 + 5);
  const mag = 0.6 + 0.8 * r();     // a big one and a small one (quakes, floods)
  let hit = 0;
  for (const st of lived(s)) {
    const rk = structureRisks(s, st).find(x => x.kind === kind);
    if (!rk) continue;
    // the conditional chance: the yearly chance over the year's events
    const ev = Math.max(0.0001, eventsOf(g, kind));
    const cond = clamp(rk.pYear / ev * (kind === 'quake' ? mag / 1 : 1), 0, 0.95);
    if (r() >= cond) continue;
    if (domeImmune(s, kind === 'quake' ? 'quake' : kind === 'avalanche' ? 'snow' : 'storm', { structure: st })) { out.push(`${shelterLine(kind === 'quake' ? 'quake' : 'storm')}`); continue; }
    hit++;
    out.push(damage(s, st, kind, mag));
  }
  // a quake also brings down the tall retaining walls that are not tied back
  if (kind === 'quake') for (const st of lived(s)) {
    const w = wallOf(s, st);
    if (w && w.state === 'standing' && w.tall && r() < (mitigationFor(s, st).works.has('quake') ? 0.25 : 0.5) * mag) { st.slumpedAt = day; hit++; out.push(`The retaining wall behind the ${LABEL(st.kind)} came down in the shaking: ${w.pallets > 0 ? 'restack it from the fieldstone pile' : 'it needs restacking'}.`); }
  }
  if (!hit) out.push(EMPTY[kind]);
}

const EMPTY: Record<HazardKind, string> = {
  slump: 'The slope slid in the night, but nothing of ours was in the way.',
  rockfall: 'Rock came down the face and stopped short of the buildings.',
  avalanche: 'A slide ran down the slope and stopped in the meadow below us.',
  ice_jam: 'The ice jam let go downstream before the water reached anything of ours.',
  canyon_flood: 'The flood roared down the channel and missed the buildings.',
  quake: 'The earthquake shook everything and broke dishes, but the buildings came through.',
  sinkhole: 'The ground dropped in a field away from the buildings.',
};

const NARRATIVE: Record<HazardKind, (what: string, big: boolean) => string> = {
  slump: what => `The hillside slid and took the ${what}: the pad is racked and the walls are cracked.`,
  rockfall: what => `A rock fall hit the ${what} and went through the roof.`,
  avalanche: what => `The avalanche hit the ${what} and filled it with snow.`,
  ice_jam: what => `The ice jam backed the creek up over its bank and the water and ice got into the ${what}.`,
  canyon_flood: what => `The flash flood hit the ${what} in the channel.`,
  quake: (what, big) => `The earthquake ${big ? 'racked' : 'cracked'} the ${what}.`,
  sinkhole: what => `The ground dropped under the ${what}: it has settled and cracked.`,
};

/** Share of the building lost and the stage it is knocked back to, by hazard (0 = from the foundation, 1 = from the frame, a roof = the roof). */
function damage(s: GameState, st: Structure, kind: HazardKind, mag: number): string {
  const stages = blueprintOf(st).stages;
  const roof = stages.findIndex(x => x.id === 'roof');
  const frame = Math.min(stages.length - 1, Math.max(0, Math.floor(stages.length * 0.4)));
  const share = kind === 'rockfall' ? 0.25 : kind === 'slump' || kind === 'avalanche' ? 0.6 : kind === 'quake' ? 0.3 + 0.4 * mag : 0.5;
  const to = kind === 'rockfall' ? (roof >= 0 ? roof : stages.length - 1) : kind === 'quake' && mag < 0.9 ? (roof >= 0 ? roof : frame) : LOW_KINDS.has(st.kind) ? 0 : frame;
  knockBack(s, st, to, kind);
  const what = LABEL(st.kind);
  return `${NARRATIVE[kind](what, mag >= 0.9)} It has to be rebuilt from ${to === roof && roof >= 0 ? 'the roof' : to === 0 ? 'the foundation' : 'the frame'}.${groundClaim(s, st, share)}`;
}

/** Plain lines for the Defense tab: each building's worst risks, and the rider. */
export function hazardLines(s: GameState): string[] {
  if (!hazardsOn(s)) return [];
  const rows = allRisks(s);
  const out: string[] = [];
  for (const { st, risks } of rows.slice(0, 6)) for (const r of risks.slice(0, 2)) out.push(riskLine(r, st.kind));
  if (scarMult(s) > 1.05) out.push(`The burn scar above the place makes slides about ${scarMult(s).toFixed(1)} times as likely until the slope greens over (mulch or check dams cut it).`);
  if (rows.length > 6) out.push(`${rows.length - 6} more buildings have a ground risk (Terrain overlay: Hazards).`);
  const H = s.hazards;
  if (H?.pending.length) out.push(`Watch: ${H.pending.map(p => HAZARD_NAME[p.kind].toLowerCase()).join(', ')} expected within days.`);
  return out;
}

/** The note under the Hazards overlay: the worst building's worst risk and its fix. */
export function hazardOverlayNote(s: GameState): string | null {
  if (!hazardsOn(s)) return 'Ground hazards are part of the Standard game only.';
  const rows = allRisks(s);
  const g = groundFor(s.site);
  if (!rows.length) return s.structures.some(st => !st.unplaced && isFinished(st)) ? 'No finished building stands in a ground hazard of 1 chance in 100 a year or worse.' : `The tint shows where the ground can hurt a building here (${hazardRegionWords(g)}). Nothing is built yet: rings appear on buildings.`;
  const { st, risks } = rows[0], r = risks.slice().sort((a, b) => b.pYear - a.pYear)[0];
  return riskLine(r, st.kind);
}

