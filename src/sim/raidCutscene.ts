/**
 * Staging a raid as a cutscene: decide first, then watch. Pure.
 *
 *  stageRaid   the player picked a stance on the gate card; resolve it on a copy
 *              (the same `resolve` as ever), lay the siege out in scenes with the
 *              battle each one plays, and hold the result back. The visible game
 *              is untouched, and its clock stands still, until the cutscene commits.
 *  commitRaid  the cutscene is over (watched or skipped): put the staged result on
 *              the clock, advanced by exactly the siege's length, ONCE.
 *  raidReport  what the aftermath card says: who was hurt, killed or taken, what
 *              was lost, how many raiders are left on the drive.
 */
import { parkBehind } from './roadSide';
import { raidBreakdown, raidHeadline, type RaidBreakdown } from './raidBreakdown';
import { hasFence, withKnownWalls } from './perimeter';
import { landSeen } from './captionLand';
import type { Battle, RaidFacts } from './battleTypes';
import type { RaidOrder } from './raidOrders';
import type { ScoutPlan } from './scoutPlans';
import { resolve, type Outcome, type Stance } from './encounters';
import { newDamage } from './raidDamage';
import { decorateDefenders } from './defenderMoments';
import { lockFacts, planLockdown } from './lockdown';
import { ASSAULT_EXTRA, houseAssaultWanted, houseEntered } from './houseAssault';
import { enteredText } from './raidFacts';
import { houseSeen, trueToHouse } from './houseSeen';
import { raidClass, withPace } from './raidLength';
import { decorateRaiders } from './raiderKinds';
import { LineDirector, voiceCutscene, rotateRaidMemory } from './raidDialogue';
import { dramatize, type DramaInfo } from './raidDrama';
import { endPoses } from './raidEnding';
import { dragTheWounded } from './fightPoses';
import { carryOffMercy } from './dragOff';
import { isHome } from './blueprints';
import { isFinished } from './construction';
import { breakInScene, commitDays, finishPlan, gateScene, planSiege, probeBattle, siegeStrain, type Scene, type SiegePlan } from './siege';
import { step } from './engine';
import { hourOf, type GameState } from './state';
import { pluralize } from './words';
import { domesOf } from './dome/standing';
import { domeBeats } from './dome/domeBeats';
import { addScars } from './dome/scars';

export interface StagedRaid {
  /** The game with the stance resolved but the clock still at the arrival. */
  staged: GameState;
  plan: SiegePlan;
  /** One battle per scene, in order. */
  battles: Battle[];
  /** Rounds spent in each scene's cosmetic fight (the assault's are in its battle). */
  spent: Array<Record<string, number>>;
  outcome: Outcome;
  /** The stance that was played (a failed parley or a failed hide turns into a fight). */
  played: Stance;
  report: RaidReport;
  /** The death and the wake staged in the final scene (sim/raidDrama.ts), or null. */
  drama: DramaInfo | null;
  /** Game time (days) of the arrival. */
  t0: number;
}

export interface RaidReport {
  title: string;
  text: string;
  tone: Outcome['tone'];
  killed: string[];
  wounded: string[];
  taken: string[];
  /** Stock lost, [what, how many]. */
  lost: Array<[string, number]>;
  /** Raiders left on the drive after a fight the family won. */
  raidersWounded: number;
  raidersDead: number;
  /** The explicit data of the fight (sim/battleTypes.ts `RaidFacts`): how the wall fell, the stage reached, fates, loot, fires, hostages, the leader. Absent when there was no fight or on a report from before save v87. */
  facts?: RaidFacts;
  /** The line was broken and the crew got into the house (sim/houseAssault.ts `houseEntered`). */
  entered?: boolean;
  /** Why it went the way it did: what stopped the crew and what failed (sim/raidBreakdown.ts). Absent when there was no fight. */
  breakdown?: RaidBreakdown;
  /** Raiders who gave up and are held at the gate (sim/surrender.ts). Absent in a report from before save v86. */
  raidersSurrendered?: number;
  /** Family members the crew disarmed and held at gunpoint when it broke the line, then left standing in the yard (sim/breachFates.ts). */
  held?: string[];
  /** What the raid broke and left broken until it is mended (sim/raidDamage.ts): a gap in the fence, the gate, windows, a burned wreck. */
  damage: string[];
  /** Rounds fired by the family in the fight and the scenes before it. */
  rounds: number;
  /** The rest of the outcome card's lines (ammunition, mines, recovered explosives, ...). */
  lines: string[];
  /** Whether the card is followed by the aftermath choices (wounded or dead raiders on the drive). */
  aftermath: boolean;
}

const STOCK_LOSSES = ['fresh', 'frozen', 'canned', 'staples', 'fuel', 'meds', 'ifak'] as const;
/** What a loss reads as after its count ("3 first aid kits", "1 can of fuel"): [one, many]. */
const LOSS_WORDS: Record<(typeof STOCK_LOSSES)[number], readonly [string, string]> = {
  fresh: ['basket of fresh food', 'baskets of fresh food'], frozen: ['bag of frozen food', 'bags of frozen food'],
  canned: ['case of canned food', 'cases of canned food'], staples: ['bag of bulk staples', 'bags of bulk staples'],
  fuel: ['can of fuel', 'cans of fuel'], meds: ['medical kit', 'medical kits'], ifak: ['first aid kit', 'first aid kits'],
};

/** Scenes already settled when the stance changes mid-siege (the ones played, and any cosmetic ones still to come). */
interface Keep { prev: StagedRaid; played: number }

/** Resolve the player's stance on a copy and lay out the cutscene. */
export function stageRaid(game0: GameState, stance: Stance, keep?: Keep, orders?: readonly RaidOrder[], scoutPlan?: ScoutPlan): StagedRaid {
  const e = game0.gate.pending;
  if (!e) throw new Error('no one at the gate');
  // odd wall data (an unknown kind, a run with no gates) reads as the weakest known kind for the whole staging, the lock facts and defender looks included
  const game = withKnownWalls(game0);
  const g = structuredClone(game);
  const t0 = g.clock.t, hour = hourOf(t0);
  g.gate.battle = undefined;
  if (orders?.length) g.gate.orders = orders.map(o => ({ ...o }));   // (the family's orders for the fight; `resolve` reads them and clears them, so they are never saved)
  if (scoutPlan && g.gate.pending) g.gate.pending.scoutPlan = scoutPlan;   // (read and cleared by `resolve`: never saved)
  const outcome = resolve(g, stance);
  delete g.gate.orders;
  if (g.gate.pending) delete g.gate.pending.scoutPlan;
  const battle = (g.gate.battle as Battle | undefined) ?? null;
  const seed = game.seed * 131 + e.day * 7 + 1;
  rotateRaidMemory(seed);   // (this raid's words count against the next raid's)
  const played: Stance = battle ? 'defend' : stance;
  const fresh = planSiege({ kind: e.kind, size: e.size, temper: e.temper ?? 'desperate', hour, seed, fought: !!battle, fightSeconds: battle?.duration ?? null, armed: e.armed, fenced: hasFence(game) });
  // the white flag was answered and the answer led to a fight (a bluff that failed, a shot envoy that did not scatter the crew): the exchange at the gate is the first
  // scene, then the assault. (Before this the fight alone was staged, and the man under the flag, the bluff and the shot were never shown.)
  if (!keep && stance.startsWith('flag_') && battle) {
    const pre: Scene = { index: 0, kind: 'gate', label: 'At the gate', gap: 0, lead: 0, fight: 48, tail: 6, ...(fresh.style ? { style: fresh.style } : {}) };
    fresh.scenes = [pre, ...fresh.scenes.map((sc, i) => ({ ...sc, index: i + 1, gap: i === 0 ? 20 : sc.gap }))];
  }
  if (!keep && stance.startsWith('flag_') && fresh.scenes[0]?.kind === 'gate') fresh.scenes[0].envoy = true;   // (captions and shots about the man at the gate)
  const finalScene = fresh.scenes[fresh.scenes.length - 1];
  // a fight that ends with the line broken gets the invasion's last act (the crew in the house, sim/houseAssault.ts): the scene runs ASSAULT_EXTRA seconds longer,
  // cinematic only (the sim's result, wounds and deaths are what they were)
  const finished = g.structures.filter(isFinished), homeAt = finished.find(st => isHome(st.kind)) ?? finished[0] ?? { x: 0, z: 0 };
  // did the sim's crew get into the house? The picture and the words both follow this one answer (sim/houseAssault.ts `houseEntered`)
  const entered = !!battle && houseEntered(battle, homeAt, new Set(game.people.filter(p => p.kid).map(p => p.id)));
  if (entered) finalScene.fight += ASSAULT_EXTRA;
  else if (battle && houseAssaultWanted(battle)) finalScene.tail += ASSAULT_EXTRA;   // (they came to the door and it held: the same minutes on the clock, in the quiet after)
  const deco = (b: Battle, sc: Scene): Battle => {
    const style = sc.style ?? fresh.style;
    if (e.kind === 'break_in') return b;
    const d = style ? decorateRaiders(b, style, sc.tactic ?? 'rushing', b.night, seed + sc.index * 53, style === 'opportunists' || style === 'crowd' ? parkBehind(game, b.units.filter(u => u.side === 'raider' && !u.machine)) : null) : b;
    return decorateDefenders(d, game, played, seed + sc.index, sc.index);
  };
  const finalBattle = (): Battle => {
    if (battle) return deco(battle, finalScene);
    if (e.kind === 'break_in') return breakInScene(game, e, stance, outcome.tone, seed);
    return deco(gateScene(game, e, stance, outcome.tone, seed, outcome.bunker), finalScene);
  };
  let scenes: Scene[], battles: Battle[], spent: Array<Record<string, number>>;
  let voiceFrom = 0;
  if (keep) {
    // a fight still to come leaves the cosmetic scenes in place; anything else ends the siege after the scenes played
    const n = keep.prev.plan.scenes.length, upto = battle ? n - 1 : keep.played;
    voiceFrom = upto;
    scenes = [...keep.prev.plan.scenes.slice(0, upto), { ...finalScene, gap: keep.prev.plan.scenes[battle ? n - 1 : keep.played].gap }];
    battles = [...keep.prev.battles.slice(0, upto), finalBattle()];
    spent = [...keep.prev.spent.slice(0, upto), {}];
  } else {
    scenes = fresh.scenes; battles = []; spent = [];
    for (const sc of scenes) {
      if (sc.index === scenes.length - 1) { battles.push(finalBattle()); spent.push({}); continue; }
      // the man shot under his white flag is the opening of the siege: a murder on the drive, then the crew's answer (the scenes after it)
      if (sc.index === 0 && stance.startsWith('flag_')) { battles.push(gateScene(game, e, stance, stance === 'flag_shoot' ? 'bad' : outcome.tone, seed)); spent.push({}); continue; }
      const p = probeBattle(game, sc.kind, e.size, seed + sc.index * 977, e.id);
      battles.push(deco(p, sc)); spent.push(p.spent);
    }
  }
  // the words: one pass over the whole cutscene, so no line is said twice and a retreat is never called on the way in (sim/raidDialogue.ts)
  let drama: DramaInfo | null = null;
  const rooms = houseSeen(game);
  if (e.kind !== 'break_in') {
    const dir = new LineDirector(seed); dir.house = rooms;
    battles = voiceCutscene(battles, { dir, seed, temper: e.temper ?? 'desperate', scenes, from: voiceFrom });
    // a dome over the home: the crew's time at the shell is staged (probes, frustration, the family watching; sim/dome/domeBeats.ts), and the marks stay on the shell
    if (battle) {
      const f0 = g.structures.filter(isFinished), h0 = f0.find(st => isHome(st.kind)) ?? f0[0] ?? { x: 0, z: 0 };
      const dome = domesOf(g).find(dm => Math.hypot(h0.x - dm.x, h0.z - dm.z) < dm.r);
      if (dome) {
        const li = battles.length - 1;
        battles[li] = domeBeats(battles[li], { dome, seed, temper: e.temper ?? 'desperate', dir, skirtCrew: e.kind === 'tunnelers' });
        addScars(g, dome, battles[li]);
      }
    }
    // the death and the quiet after it (presentation only)
    const fin = g.structures.filter(isFinished), home = fin.find(st => isHome(st.kind)) ?? fin[0] ?? { x: 0, z: 0 };
    // how the last fight ends on screen agrees with the sim's result: the crew beaten (down or hands up, never a standing cluster) or the family held (sim/raidEnding.ts)
    const last = battles.length - 1, temper = e.temper ?? 'desperate';
    // (a fight at a dome nothing can breach is shown as raiders turned back outside and a household watching: no wounded to drag, no one down or giving up, no death scene)
    const sealed = !!battles[last].sealed;
    if (sealed) g.gate.aftermath = null;   // (nobody lies hurt on the drive, none is held at the gate: the crew is frustrated and unhurt)
    if (!sealed) battles = battles.map((b, i) => (i === last ? dragTheWounded(b, { x: home.x, z: home.z }) : b));
    const ep = sealed ? { battle: battles[last], ending: null, wake: 0 } as ReturnType<typeof endPoses> : endPoses({ battle: battles[last], temper, style: scenes[last].style, dir, seed, house: { x: home.x, z: home.z } });
    battles = battles.map((b, i) => (i === last ? ep.battle : b));
    const crewWon = ep.ending === 'breached' || ep.ending === 'overrun';
    const d = sealed ? { battles, info: null } as ReturnType<typeof dramatize> : dramatize({ before: game, after: g, battles, house: { x: home.x, z: home.z }, raidersWounded: g.gate.aftermath?.wounded ?? 0, temper, style: fresh.style ?? undefined, dir, seed, skipWake: crewWon });
    battles = d.battles; drama = d.info;
    // a defender the game spared (the drag to cover, the small-family cap, Cozy) falls and is carried off, alive, not buried (sim/dragOff.ts)
    if (!sealed) {
      const nameOf = (id: string) => { const pid = battles.flatMap(x => x.units).find(u => u.id === id)?.personId; return game.people.find(p => p.id === pid)?.first; };
      battles = battles.map(b => carryOffMercy(b, { x: home.x, z: home.z }, { nameOf, say: (by, name) => dir.pick('defender', 'heroic_drag', { speaker: by, vars: { n: name } }) }));
    }
    if (battle) battles = battles.map((b, i) => (i === last ? { ...b, inHouse: entered } : b));
    scenes = scenes.map((sc, i) => (i === last && ep.ending ? { ...sc, ending: ep.ending, ...(crewWon ? { entered } : {}), ...(ep.wake > 0 ? { wake: ep.wake } : {}) } : sc));
    if (drama) scenes = scenes.map((sc, i) => (i === drama!.scene ? { ...sc, wake: drama!.wake } : sc));
  }
  // (what was written into a scene and not picked from the pools: the sim's own calls, a break-in's words. The bunker under the house has stairs of its own)
  if (!outcome.bunker) battles = battles.map(b => (b.events.some(ev => ev.kind === 'say' && trueToHouse(ev.text, rooms) !== ev.text) ? { ...b, events: b.events.map(ev => (ev.kind === 'say' ? { ...ev, text: trueToHouse(ev.text, rooms) } : ev)) } : b));
  const broke = !!battle && battle.events.some(ev => ev.kind === 'breach') && battle.events.some(ev => ev.kind === 'end' && (ev.result === 'breached' || ev.result === 'overrun'));
  // lock it down (sim/lockdown.ts): was the gate open when the crew came, and the beat that shuts it at the end of the first scene's lead-in (presentation only)
  if (scenes[0] && scenes[0].lock === undefined && battles[0]) {
    const fight = e.kind !== 'break_in' && !stance.startsWith('flag_');
    const crew = battles[0].units.filter(u => u.side === 'home' && u.personId && !u.machine && !u.bystander && !u.civilian).map(u => ({ id: u.id, name: game.people.find(p => p.id === u.personId)?.first ?? 'Someone' }));
    scenes = scenes.map((sc, i) => (i === 0 ? { ...sc, lock: planLockdown(lockFacts(game, { hour, seed, fight }), crew) } : sc));
  }
  scenes = withPace(scenes, raidClass({ scenes: scenes.length, crew: e.size, broke }));
  const plan = { ...finishPlan(e.kind, hour, scenes, fresh.style), ...(fresh.fenced === false ? { fenced: false } : {}), house: rooms, land: { ...landSeen(game), truck: battles.some(b => !!b.vehicle || b.events.some(ev => ev.kind === 'ram')) } };
  // the scenes before the assault are cosmetic fights that cost rounds, never blood
  let rounds = 0;
  for (const sp of spent) for (const [cal, n] of Object.entries(sp)) {
    const k = cal as keyof typeof g.armory.ammo;
    const have = g.armory.ammo[k] ?? 0, take = Math.min(have, n);
    if (take > 0) { g.armory.ammo[k] = have - take; rounds += take; }
  }
  if (rounds > 0) outcome.lines.push(`${rounds} more rounds went out in the earlier scenes.`);
  // a night under siege: lost sleep and morale for everyone still on the place
  const strain = siegeStrain(plan);
  let strained = false;
  for (const ps of g.personState) if (ps.needs.died == null && !ps.needs.taken) {
    ps.needs.morale = Math.max(0, ps.needs.morale - strain.morale);
    ps.needs.tired = (ps.needs.tired ?? 0) + strain.sleep;
    strained = true;
  }
  if (strained && (plan.scenes.length > 1 || strain.morale >= 3)) outcome.lines.push(plan.scenes.length > 1 ? `Nobody slept: about ${pluralize(strain.sleep, 'hour')} owed, and the family is shaken (morale -${strain.morale}).` : `Nobody will sleep after that (morale -${strain.morale}).`);
  g.gate.card = outcome;
  return { staged: g, plan, battles, spent, outcome, played, report: raidReport(game, g, outcome, rounds, entered), drama, t0 };
}

/**
 * The player changed their stance between scenes `0..played-1` and the next (once): replay the
 * resolution from the untouched game with the new stance, keeping the scenes already shown (and,
 * if the new stance is still a fight, the cosmetic scenes still to come). The clock timeline up
 * to now is identical, so the virtual clock does not jump; only what follows changes.
 */
export function restageRaid(game: GameState, prev: StagedRaid, played: number, stance: Stance, orders?: readonly RaidOrder[], scoutPlan?: ScoutPlan): StagedRaid {
  return stageRaid(game, stance, { prev, played }, orders, scoutPlan);
}

/** Put the staged result on the clock: the siege's length, once. */
export function commitRaid(st: Pick<StagedRaid, 'staged' | 'plan'>): GameState {
  return step(st.staged, commitDays(st.plan));
}

/** "The fence held" names the real outermost layer: "The stone-and-timber wall held" (or "The line held" with no wall). */
export function retitle(title: string, bd: RaidBreakdown | null): string {
  if (!bd || !/^The fence held/.test(title)) return title;
  return title.replace(/^The fence held/, bd.wall ? `The ${bd.wall} held` : 'The line held');
}

/** The breakdown with its family deaths read as the wounds they became (the outcome spared them): same layers, true words. */
function softenBreakdown(bd: RaidBreakdown, killedNow: number, softened: number, wounded: number, linePassed: boolean): RaidBreakdown {
  const lines = bd.lines.flatMap(l => l.layer === 'family' && /in the family (died without stopping a raider|were killed)\.$/.test(l.text)
    ? [{ ...l, text: `${pluralize(softened, 'person', 'people')} in the family went down badly wounded${bd.kills.family > 0 ? '' : ' without stopping a raider'}.` },
      ...(killedNow > 0 ? [{ ...l, text: `${pluralize(killedNow, 'person', 'people')} in the family ${killedNow === 1 ? 'was' : 'were'} killed.` }] : [])] : [l]);   // (some may still have died: they stay in the words)
  const headline = raidHeadline({ result: bd.result, linePassed, wallHeld: !!bd.lines.find(l => l.layer === 'wall' && l.held), familyKilled: killedNow, guardsKilled: bd.guardsKilled, wounded });
  return { ...bd, lines, familyKilled: killedNow, headline: bd.result === 'repelled' || bd.result === 'fled' ? headline : bd.headline };
}

/** What changed for the family and the stores between `before` and `after`, in the card's words. */
export function raidReport(before: GameState, after: GameState, outcome: Outcome, extraRounds = 0, entered = false): RaidReport {
  const killed: string[] = [], wounded: string[] = [], taken: string[] = [];
  after.people.forEach((p, i) => {
    const b = before.personState.find(x => x.id === p.id)?.needs, a = after.personState[i]?.needs;
    if (!b || !a) return;
    if (a.died != null && b.died == null) (a.taken ? taken : killed).push(p.first);
    else if (a.died == null && a.hurt.length > b.hurt.length) wounded.push(p.first);
  });
  const lost: Array<[string, number]> = [];
  for (const k of STOCK_LOSSES) { const d = Math.floor((before.stock[k] ?? 0) - (after.stock[k] ?? 0)); if (d > 0) lost.push([LOSS_WORDS[k][d === 1 ? 0 : 1], d]); }
  const am = after.gate.aftermath;
  const b = after.gate.battle;
  const bd0 = b ? raidBreakdown(after, b, lost) : null;
  // the fight's timeline shows a defender going down; Cozy, a small family's last adult and a mercy turn that death into a wound when the outcome is applied (play 138: "People: 2 killed"
  // and "2 people in the family died" beside "Killed: no one" and "Hurt: Ruth, Hank, Ada"). The words follow what happened to the people.
  const softened = Math.max(0, (b?.raid?.loss.people.killed ?? 0) - killed.length);
  const bd = bd0 && softened > 0 ? softenBreakdown(bd0, killed.length, softened, (b?.raid?.loss.people.wounded ?? 0) + softened, !!b?.raid?.linePassed) : bd0;
  if (bd && bd.result === 'breached' && entered) bd.headline = raidHeadline({ result: 'breached', linePassed: true, wallHeld: false, familyKilled: 0, guardsKilled: 0, wounded: 0, entered });
  const card = b?.raid ? enteredText(outcome.text, b.raid, entered) : outcome.text;
  const said = softened > 0 ? card.replace(/\b\d+ killed\b/, `${killed.length > 0 ? `${killed.length} killed, ` : ''}${softened} badly wounded`) : card;
  const held = (b?.surrendered?.defenders ?? []).map(id => after.people.find(p => p.id === b!.units.find(u => u.id === id)?.personId)?.first).filter((n): n is string => !!n && !killed.includes(n) && !taken.includes(n));
  const rounds = (b ? b.events.filter(e => e.kind === 'shot' && e.from.startsWith('h_')).length : 0) + extraRounds;
  return {
    title: retitle(outcome.title, bd), text: said, tone: outcome.tone, killed, wounded, taken, lost,
    ...(b?.raid ? { facts: b.raid } : {}), ...(entered ? { entered } : {}), ...(bd ? { breakdown: bd } : {}), damage: newDamage(before, after), raidersWounded: am?.wounded ?? 0, raidersDead: am?.dead ?? 0, raidersSurrendered: am?.surrendered ?? 0, held, rounds, lines: outcome.lines, aftermath: !!am,
  };
}
