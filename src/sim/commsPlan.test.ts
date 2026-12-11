import { describe, expect, it } from 'vitest';
import { newGame, SAVE_VERSION, type GameState } from './state';
import { CLASSIC } from './site';
import { variedFamily } from './family';
import { step, SUBSTEP } from './engine';
import { resolve } from './encounters';
import { migrate } from './save/migrations';
import {
  agreePlan, awayRoster, COMMS, commsDay, commsWorry, defaultPlan, farOk, methodStatus, moveSlot, planOf, radioReach, reach, reunion, setContact, setFar, setNear, wouldDo,
} from './commsPlan';
import { fleetOf } from './vehicles';

const game = (seed = 4, difficulty: 'standard' | 'cozy' | 'hardcore' = 'standard'): GameState =>
  newGame(seed, 105, 2027, { site: CLASSIC, lifestyle: 'weekend', dayJobs: true, family: variedFamily(seed, 0).people, mode: 'scenario', kind: 'grid_down', peace: 'short', difficulty });
const at = (s: GameState, d: number, h: number): GameState => {
  const g = structuredClone(s);
  g.clock.t = d + (h - 6) / 24; g.clock.ticks = Math.round(g.clock.t / (0.25 / 24));
  return step(g, SUBSTEP);
};
/** The hit lands on a Tuesday midnight: the family is in town. */
function hitInTown(g0: GameState, plan: 'none' | 'agreed' | ((g: GameState) => void) = 'none'): GameState {
  let g = g0;
  const d = g.disaster, tue = Math.ceil(d.hitAt / 7) * 7 + 1 - 0.3;
  d.hitAt = tue; d.warnAt = tue - 5;
  g = at(g, Math.floor(tue) - 2, 12);
  if (plan === 'agreed') agreePlan(g); else if (typeof plan === 'function') plan(g);
  return step(g, tue - g.clock.t + 0.1);
}

describe('methods', () => {
  it('phone needs the phone track and some power', () => {
    const g = game();
    expect(methodStatus(g, 'phone', 25).ok).toBe(true);
    g.disaster.tracks.phone = 0.4;
    expect(methodStatus(g, 'phone', 25).ok).toBe(false);
    g.commsPlan = defaultPlan(g);   // the out-of-area contact lets calls through on a jammed line
    expect(methodStatus(g, 'phone', 25).ok).toBe(true);
    g.disaster.tracks.phone = 0.2;
    expect(methodStatus(g, 'phone', 25).ok).toBe(false);
    g.disaster.tracks.phone = 1; g.disaster.tracks.grid = 0.1; g.utilities.grid = false; g.utilities.lit = [];
    expect(methodStatus(g, 'phone', 25).why).toMatch(/charged/);
  });
  it('radio is range-limited: handhelds five miles, a mast ten, a ham rig forty', () => {
    const g = game();
    g.stock.radios = 0;
    expect(methodStatus(g, 'radio', 2).ok).toBe(false);
    g.stock.radios = 2;
    expect(radioReach(g)).toBe(COMMS.HANDHELD_MILES);
    expect(methodStatus(g, 'radio', 4).ok).toBe(true);
    expect(methodStatus(g, 'radio', 25).why).toMatch(/out of range/);
    g.stock.radio_mast = 1;
    expect(radioReach(g)).toBe(COMMS.HANDHELD_MILES + COMMS.MAST_MILES);
    g.stock.ham_rig = 1; g.utilities.lit = ['x']; g.people[0].skills.radio = 3;
    expect(radioReach(g)).toBe(COMMS.HAM_MILES);
    expect(methodStatus(g, 'radio', 25).ok).toBe(true);
  });
  it('a note needs a rally point; a runner too far on foot is refused', () => {
    const g = game();
    expect(methodStatus(g, 'note', 25).ok).toBe(false);
    g.commsPlan = defaultPlan(g);
    expect(methodStatus(g, 'note', 25).ok).toBe(true);
    for (const v of fleetOf(g)) v.fuel = 0;
    expect(methodStatus(g, 'runner', 200).ok).toBe(false);
    expect(methodStatus(g, 'runner', 6).ok).toBe(true);
  });
});

describe('the plan', () => {
  it('agrees once, with defaults that fit the game, and edits keep each way once', () => {
    const g = game();
    expect(planOf(g)).toBeUndefined();
    expect(setNear(g, 'house')).toMatch(/agree/);
    expect(agreePlan(g)).toBeNull();
    expect(agreePlan(g)).toMatch(/already/);
    const p = g.commsPlan!;
    expect(p.order).toEqual(['phone', 'radio', 'note', 'runner']);
    expect(p.far).toBe('town_house');
    moveSlot(g, 1, -1);
    expect(p.order).toEqual(['radio', 'phone', 'note', 'runner']);
    expect(new Set(p.order).size).toBe(4);
    moveSlot(g, 0, -1);   // off the top: nothing
    expect(p.order[0]).toBe('radio');
    expect(setFar(g, 'cache')).toMatch(/not available/);
    g.stock.bugout_cache = 1;
    expect(farOk(g, 'cache')).toBe(true);
    expect(setFar(g, 'cache')).toBeNull();
    expect(setContact(g, false)).toBeNull();
    expect(p.contact).toBe(false);
  });
  it('Cozy and Hardcore never read the plan', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = game(4, d);
      expect(agreePlan(g)).toMatch(/difficulty/);
      expect(reunion(g, 25)).toMatchObject({ gather: 0, roadMult: 1, word: true });
      expect(commsWorry(g, g.people[0].id)).toBe(0);
    }
  });
});

describe('reunion', () => {
  it('a plan with a working phone is the fastest; no plan is the slowest', () => {
    const g = game();
    const none = reunion(g, 25);
    expect(none.how).toBe('phone');
    expect(none.gather).toBe(COMMS.UNPLANNED_PHONE);
    g.disaster.tracks.phone = 0;
    const lost = reunion(g, 25);
    expect(lost.how).toBeNull();
    expect(lost.gather).toBe(COMMS.NOTHING);
    expect(lost.roadMult).toBe(COMMS.ROAD_SCATTER);
    agreePlan(g);
    const dark = reunion(g, 25);   // the plan falls through the phone and the radio (out of range) to a note
    expect(dark.how).toBe('note');
    expect(dark.gather).toBeLessThan(lost.gather);
    g.disaster.tracks.phone = 1;
    const best = reunion(g, 25);
    expect(best.how).toBe('phone');
    expect(best.gather).toBe(COMMS.GATHER.phone);
    expect(best.gather).toBeLessThan(none.gather);
    expect(best.word).toBe(true);
    expect(best.roadMult).toBe(COMMS.ROAD_WORD);
  });
  it('a missing far place costs a little; unset and agreed plans are never a hard fail', () => {
    const g = game();
    agreePlan(g); g.commsPlan!.far = 'none';
    expect(reunion(g, 25).gather).toBeCloseTo(COMMS.GATHER.phone + COMMS.NO_RALLY_ADD, 5);
    g.disaster.tracks.phone = 0; g.commsPlan!.order = ['phone', 'radio', 'runner', 'note']; for (const v of fleetOf(g)) v.fuel = 0;
    expect(reunion(g, 25).gather).toBeLessThanOrEqual(COMMS.NOTHING);
  });
  it('the watch makes a note travel faster', () => {
    const g = game();
    agreePlan(g);
    const plain = methodStatus(g, 'note', 25).gather;
    g.security = { watch: { members: ['n1'], since: 0, dues: 0 } } as unknown as GameState['security'];
    expect(methodStatus(g, 'note', 25).gather).toBeLessThan(plain);
  });
});

describe('caught in town', () => {
  it('the card and the road home read the plan', () => {
    const a = hitInTown(game(4), 'none');
    const b = hitInTown(game(4), 'agreed');
    expect(a.weekend!.stranded!.comms).toBeTruthy();
    expect(b.weekend!.stranded!.comms!.gather).toBeLessThan(a.weekend!.stranded!.comms!.gather);
    expect(b.gate.pending?.kind).toBe('stranded');
    expect(b.gate.pending!.dossier.some(l => /agreed|called|raised|note/i.test(l))).toBe(true);
    resolve(a, 'drive_now'); resolve(b, 'drive_now');
    expect(b.weekend!.stranded!.until! - b.clock.t).toBeLessThanOrEqual(a.weekend!.stranded!.until! - a.clock.t);
    expect(a.weekend!.stranded!.phase).toBe('road');
  });
  it('people on the place worry while the family is out of touch', () => {
    const g = hitInTown(game(4), g0 => { g0.disaster.tracks.phone = 0; });
    const st = g.weekend!.stranded!;
    expect(st.comms!.word).toBe(false);
    g.weekend!.travelers = g.weekend!.travelers.slice(1);
    const home = g.people.find(p => !g.weekend!.travelers.includes(p.id))!;
    expect(commsWorry(g, home.id)).toBe(COMMS.WORRY);
    expect(commsWorry(g, g.weekend!.travelers[0])).toBe(0);
    const roster = awayRoster(g);
    expect(roster.some(r => r.standing === 'out of touch')).toBe(true);
  });
  it('the family still gets home with no plan at all', () => {
    let g = hitInTown(game(4), g0 => { g0.disaster.tracks.phone = 0; });
    resolve(g, 'drive_now');
    g = step(g, 20);
    expect(g.weekend!.stranded).toBeNull();
  });
});

describe('calling people in', () => {
  it('a scout out when a crew is due is called in the same day, if a live way reaches', () => {
    const g = game();
    agreePlan(g);
    const p = g.people.find(x => !x.kid && x.age >= 16)!;
    const day = Math.floor(g.clock.t);
    g.radio = { warnedUntil: -1, bonus: 0, truths: 0, rumors: 0, scout: { pid: p.id, rumor: 'r', back: day + 1 } };
    g.disaster.tracks.phone = 0; g.stock.radios = 0;
    expect(commsDay(g, true)).toEqual([]);
    expect(g.radio.scout!.back).toBe(day + 1);
    g.stock.radios = 2;
    expect(commsDay(g, true)[0]).toMatch(/called in on the radio/);
    expect(g.radio.scout!.back).toBe(day);
    expect(wouldDo(g, 3).now).toMatch(/radio|phone/);
  });
});

describe('the save', () => {
  it('v153 loads at the current version with no plan', () => {
    const g = game();
    const old = { ...structuredClone(g), version: 153 } as unknown as Record<string, unknown>;
    delete old.commsPlan;
    const m = migrate(old) as unknown as GameState;
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.commsPlan).toBeUndefined();
    expect(reach(m, 25).how).toBe('phone');
  });
});
