/**
 * Construction: a placed structure is built stage by stage (GDS §2.2). A
 * stage starts once its materials are in the stockpile (they are taken
 * then); builders add person-hours at their work rate; when the stage's
 * hours are done the next one begins.
 */
import { mudFactor } from './terrainFx';
import { drillExtra, siteProblem } from './site';
import { gradedBlueprint, stampGrade } from './slope';
import { permitHold } from './paperwork';
import { keepsWalls, stampStyle, styledBlueprint } from './housingStyles';
import { BLUEPRINTS, totalBill } from './blueprints';
import { hasAll, shortfall, waitingFor, type Stock } from './materials';
import { atTheRoad, log } from './economy';
import { chronicleUpkeep } from './lineage';
import { payUpkeep, toolHold, wearTools, workSpeed } from './tools';
import type { GameState, Structure } from './state';
import { bunkerBlueprint, footedBlueprint, holdDome, holdFor, type Piece } from './dome/bunker';
import { tierOfKind } from './dome/tiers';
import { stampPort } from './dome/portSite';
import { lengthText } from './units';
import { reportPowerLoss } from './powerLoss';
import { handFactor } from './hands';
import { sentenceName } from './kindName';
import { isLegacyKind, legacyHold, legacyRoom } from './legacyDefs';
import { beginWork, legacyProblem } from './legacyWorks';

export function blueprintOf(st: Structure) {
  let bp = BLUEPRINTS[st.kind];
  if (st.underDome) bp = bunkerBlueprint(bp, st.underDome);
  else if (st.domeFoot) bp = footedBlueprint(bp, st.domeFoot.yd, st.domeFoot.goods);
  return st.grade ? gradedBlueprint(styledBlueprint(bp, st.mat), st.grade) : styledBlueprint(bp, st.mat);
}

const stageCount = new Map<string, number>();
export function isFinished(st: Structure): boolean {
  // every blueprint variant (bunker, footed, graded, styled) keeps the base stage count, so skip building one per call (this runs for every structure many times a tick)
  let n = stageCount.get(st.kind);
  if (n === undefined) { n = BLUEPRINTS[st.kind].stages.length; stageCount.set(st.kind, n); }
  return st.stage >= n;
}

/** Share of the old tier's materials that comes back when its upgrade is finished (same as the walls: sim/perimeter.ts SALVAGE). */
export const STRUCTURE_SALVAGE = 0.5;

/** An upgrade is done: the old tier goes, and half its materials come back to the stockpile. */
function completeUpgrade(s: GameState, st: Structure): void {
  const old = s.structures.find(x => x.id === st.replaces);
  st.replaces = undefined;
  if (!old) return;
  for (const [k, n] of Object.entries(totalBill(blueprintOf(old))) as Array<[keyof Stock, number]>) s.stock[k] += Math.floor(n * STRUCTURE_SALVAGE);
  s.structures = s.structures.filter(x => x.id !== old.id);
  log(s, `The old ${sentenceName(old.kind)} comes down; half its materials are back in the stockpile.`);
  chronicleUpkeep(s, `The ${sentenceName(old.kind)} was upgraded to a ${sentenceName(st.kind)}.`);
}

/** Plan a structure at a placed spot (mutates the draft). */
/** Why this piece can't be planned here (null = it can). */
export function planProblem(s: GameState, kind: string): string | null {
  return siteProblem(s.site, kind) ?? legacyProblem(s, kind);
}

export function planStructure(s: GameState, kind: string, x: number, z: number, rot: number): Structure {
  const st: Structure = { id: `s${s.nextId++}`, kind, x, z, rot, stage: 0, done: 0, supplied: false, finishedAt: null };
  stampGrade(s, st);
  stampStyle(s, st);
  stampPort(s, st);
  s.structures.push(st);
  beginWork(s, st);   // (a legacy work opens its record: sim/legacyWorks.ts)
  log(s, `Staked out the ${sentenceName(kind)}.`);
  return st;
}

/** The order a dome and the bunker built with it keep (sim/dome/bunker.ts): the bunker digs when the crater is deep enough, the dome backfills when the bunker has walls and a roof. */
export function orderHold(s: GameState, st: Structure): string | null {
  if (s.legacy && isLegacyKind(st.kind)) return isFinished(st) ? null : legacyHold(s, st, blueprintOf(st).stages[st.stage].hours);   // (its stage is unpaid, unanswered or at the masons' pace)
  if (st.underDome?.with) {
    const d = s.structures.find(x => x.id === st.underDome!.id), tier = d && tierOfKind(d.kind);
    if (!d || !tier || isFinished(d)) return null;
    const bp = BLUEPRINTS[d.kind].stages[d.stage];
    return holdFor(st as unknown as Piece, { tier, stage: d.stage, f: d.supplied && bp ? d.done / bp.hours : 0 }, st.underDome.floorFt);
  }
  if (st.stage === 2 && !isFinished(st) && tierOfKind(st.kind)) {
    const linked = s.structures.filter(x => x.underDome?.id === st.id && x.underDome.with) as unknown as Piece[];
    return linked.length ? holdDome(st.stage, linked) : null;
  }
  return null;
}

/** Why work on this structure can't go on now (null = it can). */
export function blockedReason(s: GameState, st: Structure): string | null {
  if (isFinished(st)) return 'finished';
  const hold = permitHold(s, st) ?? orderHold(s, st);
  if (hold) return hold;
  if (st.supplied) return null;
  const need = blueprintOf(st).stages[st.stage].materials;
  if (hasAll(s.stock, need)) return null;
  const miss = shortfall(s.stock, need);
  return waitingFor(miss) + (roadWaiting(s, miss) ? ROAD_SUFFIX : '');
}

/** The note on a wait whose materials were delivered but sit at the road (no drive): they are on the way, not missing. */
export const ROAD_SUFFIX = ' (at the road: the family is carrying it in by hand)';
/** Every missing material is already at the road. */
export const roadWaiting = (s: GameState, miss: Partial<Stock>): boolean => { const k = Object.keys(miss) as Array<keyof Stock>; return k.length > 0 && k.every(m => atTheRoad(s, m)); };

/** `blockedReason(s, st) === null` without building the message (the engine asks this every quarter-hour). */
export function canGoOn(s: GameState, st: Structure): boolean {
  if (isFinished(st) || permitHold(s, st) || orderHold(s, st)) return false;
  if (!(st.supplied || hasAll(s.stock, blueprintOf(st).stages[st.stage].materials))) return false;
  return toolHold(s, { kind: 'build', stage: blueprintOf(st).stages[st.stage].id }) === null;   // (a tool it can't do without: sim/tools.ts)
}

/** Why the family can't go on with this structure now: the materials, or a tool it can't do without ("Needs a saw"). Null = it can. */
export function holdReason(s: GameState, st: Structure): string | null {
  const why = blockedReason(s, st);
  if (why || isFinished(st)) return why;
  return toolHold(s, { kind: 'build', stage: blueprintOf(st).stages[st.stage].id });
}

/** Take the current stage's materials from the stockpile if they are there. */
function supply(s: GameState, st: Structure): boolean {
  if (st.supplied) return true;
  const need = blueprintOf(st).stages[st.stage].materials;
  if (!hasAll(s.stock, need)) return false;
  for (const [k, n] of Object.entries(need) as Array<[keyof Stock, number]>) s.stock[k] -= n;
  st.supplied = true;
  return true;
}

/**
 * Add `hours` of work at `rate` (person-hours × rate). Carries over into the
 * next stage while materials allow. Returns the person-hours actually used.
 * `own`: the family's own hands, so its tools speed the work up (or are required) and wear;
 * hired crews, neighbors and the like bring their own.
 */
export function addWork(s: GameState, st: Structure, personHours: number, own = false): number {
  let left = own ? payUpkeep(s, personHours) : personHours;
  const bp = blueprintOf(st);
  while (left > 1e-9 && !isFinished(st)) {
    if (orderHold(s, st) || !supply(s, st)) break;
    const stage = bp.stages[st.stage];
    const need = stage.hours - st.done;
    const task = { kind: 'build', stage: stage.id } as const;
    // spring-thaw mud on a floodplain slows the work (sim/terrainFx.ts)
    const m = (own ? workSpeed(s, task) * handFactor(s, st.kind) : 1) * mudFactor(s, st);
    if (m <= 0) break;   // no tool for it (holdReason says which): the family makes do in a day or two
    const use = Math.min(need / m, left, legacyRoom(s, st, stage.hours) / m);
    st.done += use * m;
    left -= use;
    if (own) wearTools(s, task, use);
    if (st.done >= stage.hours - 1e-9) {
      for (const [k, n] of Object.entries(stage.yields ?? {}) as Array<[keyof Stock, number]>) s.stock[k] += n;
      // a deep well: the driller bills the meters past the usual bore
      if (st.kind === 'well_drilled' && stage.id === 'foundation' && drillExtra(s.site) > 0) {
        s.money -= drillExtra(s.site);
        log(s, `The driller went to ${lengthText(s.site.gwDepth)} for water: $${drillExtra(s.site).toLocaleString('en-US')} more for the extra footage.`);
      }
      st.stage++;
      st.done = 0;
      st.supplied = false;
      // the snow took only the roof (weatherThreats.ts): the rooms came through, so the new roof finishes the home; the later stages' materials that knockBack gave back are taken out of the yard again
      if (stage.id === 'roof' && st.kept && !isFinished(st)) {
        for (let i = st.stage; i < bp.stages.length; i++) for (const [k, n] of Object.entries(bp.stages[i].materials) as Array<[keyof Stock, number]>) s.stock[k] = Math.max(0, s.stock[k] - n);
        st.stage = bp.stages.length;
      }
      delete st.kept;
      if (isFinished(st)) {
        st.finishedAt = s.clock.t; delete st.roofLost; delete st.roofLostAt;
        log(s, `The ${sentenceName(st.kind)} is finished.`);
        if (st.replaces) completeUpgrade(s, st);
        else if (st.lost) chronicleUpkeep(s, `The ${sentenceName(st.kind)} was rebuilt.`);
        delete st.lost;
      } else log(s, `${stage.name}: done. Next: ${bp.stages[st.stage].name.toLowerCase()}.`);
    }
  }
  return personHours - left;
}

/**
 * Knock a finished (or part-built) structure back to `stage`: that stage and
 * the ones after it are worked again, but what the later stages put in (the
 * pump, the doors and windows, the fittings) is salvaged into the stockpile,
 * so the rebuild uses it again instead of needing it bought new. Playtest
 * round 3: a storm took a well's pump-house roof, and the rebuilt well then
 * waited for a new pump nobody could buy after the collapse.
 */
export function knockBack(s: GameState, st: Structure, stage: number, cause = 'damage'): void {
  const wasUp = st.finishedAt != null;
  const stages = blueprintOf(st).stages, from = Math.min(st.stage, stages.length);
  for (let i = stage + 1; i < from; i++) for (const [k, n] of Object.entries(stages[i].materials) as Array<[keyof Stock, number]>) s.stock[k] += n;
  // the current stage's own materials, if they were already taken in
  if (st.stage > stage && st.stage < stages.length && st.supplied) for (const [k, n] of Object.entries(stages[st.stage].materials) as Array<[keyof Stock, number]>) s.stock[k] += n;
  if (stages[stage]?.id === 'roof' && from > stage) { st.roofLost = true; st.roofLostAt = s.clock.t; }
  if (st.finishedAt != null) st.lost = true;   // it stood once: finishing it again is a rebuild (the chronicle)
  st.stage = stage; st.done = 0; st.supplied = false; st.finishedAt = null;
  if (wasUp) reportPowerLoss(s, st, cause);   // a lost power source is never silent (sim/powerLoss.ts)
}

/**
 * A structure burned (a wildfire front, raiders' torch). Most go back to
 * nothing. A well doesn't: the bore and its steel casing (or the stoned shaft)
 * are in the ground and come through, and so does a submersible pump down the
 * hole or a cast-iron hand pump; the pump house, the roof and the pressure tank
 * and controls burn. Round 4: a wildfire burned a drilled well back to stage 0,
 * which meant drilling it again, which nobody can buy after the collapse.
 * A septic system is underground and isn't touched. Returns false if nothing burned.
 */
export function burnStructure(s: GameState, st: Structure): boolean {
  const wasUp = st.finishedAt != null, r = burnInner(s, st);
  if (r && wasUp && !isFinished(st)) reportPowerLoss(s, st, 'fire');
  return r;
}

function burnInner(s: GameState, st: Structure): boolean {
  const stages = blueprintOf(st).stages;
  if (st.kind === 'septic') return false;
  if (st.kind === 'well_drilled' || st.kind === 'well_hand') {
    const keep = stages.findIndex(x => x.id === (st.kind === 'well_drilled' ? 'frame' : 'roof'));
    if (st.stage <= keep) return false;
    const hw = s.stock.hardware;
    knockBack(s, st, keep);
    // the pump comes out of the hole (or off the cast-iron stand) fine; what was in the pump house didn't make it
    // (a hand well keeps its roof stage to redo, and gets the hand pump back from knockBack)
    if (st.kind === 'well_drilled') { s.stock.hardware = hw; s.stock.roofing = Math.max(0, s.stock.roofing - (stages[3]?.materials.roofing ?? 0)); }
    return true;
  }
  // stone, earth and steel walls come through a fire: the roof and everything inside burn, and it has to be re-roofed and refinished
  if (keepsWalls(st.kind)) {
    const roof = stages.findIndex(x => x.id === 'roof');
    // (a legacy work half built: laid stone does not burn, and what burns of a roof going on is that roof, never the years of masonry under it)
    if (isLegacyKind(st.kind) && !isFinished(st) && st.stage <= roof) {
      if (st.stage < roof || st.done <= 0) return false;
      st.done = 0; st.supplied = false; st.roofLost = true; st.roofLostAt = s.clock.t; return true;
    }
    if (roof >= 0 && st.stage > roof) { st.lost = true; st.stage = roof; st.done = 0; st.supplied = false; st.finishedAt = null; st.roofLost = true; st.roofLostAt = s.clock.t; return true; }
  }
  if (st.finishedAt != null) st.lost = true;
  st.stage = 0; st.done = 0; st.supplied = false; st.finishedAt = null;
  return true;
}

/** 0–1 overall progress by person-hours. */
export function progress(st: Structure): number {
  const bp = blueprintOf(st);
  const total = bp.stages.reduce((a, x) => a + x.hours, 0);
  let done = 0;
  for (let i = 0; i < Math.min(st.stage, bp.stages.length); i++) done += bp.stages[i].hours;
  if (!isFinished(st)) done += st.done;
  return done / total;
}
