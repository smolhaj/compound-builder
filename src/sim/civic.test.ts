import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { BLUEPRINTS } from './blueprints';
import { catalogEntries, cardState, adviceCtx } from './buildCatalog';
import { medicalBay } from './richSinks';
import { careFor } from './medical';
import { callVote, ruleMorale, rulesOf, voteProblem, VOTE_GAP_DAYS } from './rules';
import { dayIndex } from './state';
import { HALL, hasClinicBuilding, hasMeetingHall } from './civic';
import { KIT } from '../game/buildkit/kit';

const finish = (s: GameState, kind: string, done = true) => {
  const st = { id: `t${s.nextId++}`, kind, x: 0, z: 0, rot: 0, stage: done ? BLUEPRINTS[kind].stages.length : 1, done: 0, supplied: true, finishedAt: done ? 0 : null };
  s.structures.push(st as GameState['structures'][number]);
  return st;
};

describe('meeting hall and clinic are in the kit and the catalog', () => {
  it('both are real kit pieces with a plan, a blurb and a catalog card', () => {
    const s = newGame(5, 200);
    for (const k of ['meeting_hall', 'clinic']) {
      expect(KIT[k]?.blurb.length).toBeGreaterThan(40);
      expect(BLUEPRINTS[k].stages.length).toBeGreaterThan(3);
      const e = catalogEntries().find(x => x.key === k);
      expect(e).toBeTruthy();
      expect(cardState(s, e!, adviceCtx(s)).price).toBeGreaterThan(0);
    }
  });
});

/** A hamlet: the founding family plus `n` more grown kin (enough to vote). */
function hamlet(n = 14): GameState {
  const s = newGame(7, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: 'standard' });
  const base = s.people.find(p => !p.kid)!, bps = s.personState[s.people.indexOf(base)];
  for (let k = 0; k < n; k++) { const p = structuredClone(base); p.id = `x${k}`; p.first = `Pat${k}`; p.kin = true; p.origin = undefined; s.people.push(p); s.personState.push({ ...structuredClone(bps), id: p.id } as never); }
  return s;
}

describe('meeting hall: votes and morale', () => {
  it('is read off finished halls only', () => {
    const s = hamlet();
    finish(s, 'meeting_hall', false); expect(hasMeetingHall(s)).toBe(false);
    finish(s, 'meeting_hall'); expect(hasMeetingHall(s)).toBe(true);
  });
  it('a hall shortens the wait between votes', () => {
    const s = hamlet(); const day = dayIndex(s.clock.t);
    rulesOf(s).lastVote = day - 25;
    expect(HALL.VOTE_GAP).toBeLessThan(VOTE_GAP_DAYS);
    expect(voteProblem(s, 'rations', 'shared')).toMatch(/voted .* days ago/);
    finish(s, 'meeting_hall');
    expect(voteProblem(s, 'rations', 'shared')).toBeNull();
    expect(callVote(s, 'rations', 'shared')).not.toBeNull();
  });
  it('the overruled side is less sore and the winners gladder; a hall adds a little morale for everyone', () => {
    const s = hamlet(); const id = s.people[0].id, day = dayIndex(s.clock.t);
    const R = rulesOf(s);
    R.mood = { until: day + 10, glad: [], sore: [id] };
    const soreBefore = ruleMorale(s, id);
    R.mood = { until: day + 10, glad: [id], sore: [] };
    const gladBefore = ruleMorale(s, id);
    finish(s, 'meeting_hall');
    R.mood = { until: day + 10, glad: [], sore: [id] };
    expect(ruleMorale(s, id)).toBeCloseTo(soreBefore + (HALL.SORE + 2) + HALL.MORALE);
    R.mood = { until: day + 10, glad: [id], sore: [] };
    expect(ruleMorale(s, id)).toBeCloseTo(gladBefore + (HALL.GLAD - 1.5) + HALL.MORALE);
  });
  it('is monotone: a hall never makes anyone worse off', () => {
    expect(HALL.SORE).toBeGreaterThan(-2); expect(HALL.GLAD).toBeGreaterThan(1.5); expect(HALL.MORALE).toBeGreaterThanOrEqual(0); expect(HALL.VOTE_GAP).toBeLessThan(VOTE_GAP_DAYS);
  });
});

describe('clinic: a medical bay for the place', () => {
  it('a finished clinic is a medical bay; an unfinished one is not', () => {
    const s = newGame(5, 200);
    expect(medicalBay(s)).toBe(false);
    finish(s, 'clinic', false); expect(medicalBay(s)).toBe(false); expect(hasClinicBuilding(s)).toBe(false);
    finish(s, 'clinic');
    expect(hasClinicBuilding(s)).toBe(true); expect(medicalBay(s)).toBe(true);
    expect(careFor(s, s.people[0].id).bay).toBe(true);
  });
});
