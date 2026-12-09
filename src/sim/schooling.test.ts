import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { CLASSIC } from './site';
import { freshNeeds } from './needs';
import type { Person } from './family';
import { learningOf, levelOf, practice, progressOf, selfTaught, skillsDay, teach } from './skills';
import { GRADE_HOURS, apprenticesOf, endApprenticeship, expectedGrade, gradeOf, isJourneyman, learningRows, lessonQuality, schoolDay, schoolHours, takeApprentice, tradeHours, tradeProblem, tradesDay, yearsBehind } from './schooling';
import { migrate } from './save/migrations';
import { SAVE_VERSION } from './state';

const game = (): GameState => { const g = newGame(3, 105, 2027, { site: CLASSIC }); g.disaster.tracks.law = 1; return g; };
const add = (g: GameState, p: Partial<Person> & { id: string }): Person => {
  const q: Person = { ...structuredClone(g.people[0]), first: p.id, kid: false, age: 35, job: undefined, ...p, skills: { ...structuredClone(g.people[0].skills), ...(p.skills ?? {}) } };
  delete q.partner; delete q.parents; delete q.conditions;
  g.people.push(q); g.personState.push({ id: q.id, task: 'idle', target: null, needs: freshNeeds(), fatigue: 0 });
  return q;
};
const quiet = (g: GameState) => { for (const p of g.people) p.skills.teacher = 0; };

describe('schooling', () => {
  it('a child with no record is on pace; lessons add hours and the grade rises', () => {
    const g = game(); quiet(g);
    const k = add(g, { id: 'kid', kid: true, age: 9 });
    expect(gradeOf(g, k)).toBe(expectedGrade(k));
    expect(yearsBehind(g, k)).toBe(0);
    const before = schoolHours(g, k);
    schoolDay(g, 3);
    expect(schoolHours(g, k)).toBeGreaterThan(before);
  });
  it('a poor teacher counts less, a schoolroom and a good teacher more', () => {
    const g = game(); quiet(g);
    const poor = lessonQuality(g);
    g.people[0].skills.teacher = 5;
    expect(lessonQuality(g)).toBeGreaterThan(1);
    expect(lessonQuality(g)).toBeGreaterThan(poor);
    expect(poor).toBeLessThan(1);
  });
  it('a child who missed years is behind and catches up faster', () => {
    const g = game(); g.people[0].skills.teacher = 3;
    const k = add(g, { id: 'late', kid: true, age: 12 });
    learningOf(g).school = { late: 2 * GRADE_HOURS };
    expect(yearsBehind(g, k)).toBe(5);
    schoolDay(g, 3);
    const gain = schoolHours(g, k) - 2 * GRADE_HOURS;
    const on = add(g, { id: 'pace', kid: true, age: 12 });
    learningOf(g).school!.pace = 7 * GRADE_HOURS;
    schoolDay(g, 3);
    expect(gain).toBeGreaterThan(schoolHours(g, on) - 7 * GRADE_HOURS);
  });
  it('Cozy and Hardcore keep no school record', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = game(); g.disaster.difficulty = d; add(g, { id: 'kid', kid: true, age: 9 });
      schoolDay(g, 3);
      expect(learningOf(g).school).toBeUndefined();
    }
  });
  it('a schooled adult learns a little faster than one with little schooling', () => {
    const g = game();
    const a = add(g, { id: 'a', age: 30, skills: { gardener: 0 } as Person['skills'] });
    const b = add(g, { id: 'b', age: 30, skills: { gardener: 0 } as Person['skills'] });
    learningOf(g).school = { b: 1 * GRADE_HOURS };
    practice(g, a.id, 'gardener', 50); practice(g, b.id, 'gardener', 50);
    expect(progressOf(g, a.id, 'gardener')).toBeGreaterThan(progressOf(g, b.id, 'gardener'));
  });
});

describe('self-taught ceiling (Standard)', () => {
  it('past level 5 with nobody better, no book and no course learning slows; a better hand or a book lifts it', () => {
    const g = game(); g.stock.manuals = 0;
    for (const p of g.people) p.skills.mechanic = 0;
    const m = add(g, { id: 'm', skills: { mechanic: 6 } as Person['skills'] });
    expect(selfTaught(g, m, 'mechanic')).toBe(true);
    g.stock.manuals = 1; expect(selfTaught(g, m, 'mechanic')).toBe(false);
    g.stock.manuals = 0;
    add(g, { id: 'better', skills: { mechanic: 8 } as Person['skills'] });
    expect(selfTaught(g, m, 'mechanic')).toBe(false);
  });
  it('Cozy never applies it', () => {
    const g = game(); g.disaster.difficulty = 'cozy'; g.stock.manuals = 0;
    for (const p of g.people) p.skills.mechanic = 0;
    expect(selfTaught(g, add(g, { id: 'm', skills: { mechanic: 6 } as Person['skills'] }), 'mechanic')).toBe(false);
  });
});

describe('apprenticeships', () => {
  const setup = () => {
    const g = game(); g.people.forEach(p => { p.skills.builder = 0; });
    const master = add(g, { id: 'master', age: 55, skills: { builder: 6 } as Person['skills'] });
    const pupil = add(g, { id: 'pupil', age: 16, kid: true, skills: { builder: 1 } as Person['skills'] });
    return { g, master, pupil };
  };
  it('needs a master two levels ahead and a pupil of the right age; one master takes two', () => {
    const { g, master, pupil } = setup();
    expect(tradeProblem(g, pupil.id, master.id, 'builder')).toBeNull();
    expect(tradeProblem(g, master.id, pupil.id, 'builder')).toMatch(/only level|outside|two levels/);
    const small = add(g, { id: 'small', age: 8, kid: true });
    expect(tradeProblem(g, small.id, master.id, 'builder')).toMatch(/ages/);
    expect(takeApprentice(g, pupil.id, master.id, 'builder')).toBeNull();
    expect(takeApprentice(g, pupil.id, master.id, 'builder')).toMatch(/already/);
    const ap2 = add(g, { id: 'ap2', age: 20 }), ap3 = add(g, { id: 'ap3', age: 21 });
    expect(takeApprentice(g, ap2.id, master.id, 'builder')).toBeNull();
    expect(takeApprentice(g, ap3.id, master.id, 'builder')).toMatch(/two apprentices/);
    expect(apprenticesOf(g, master.id)).toHaveLength(2);
  });
  it('mentoring at the trade rate beats the ordinary rate', () => {
    const { g, master, pupil } = setup();
    const other = add(g, { id: 'o', age: 16, kid: true, skills: { builder: 1 } as Person['skills'] });
    teach(g, master.id, pupil.id, 'builder', 20, 1.15);
    teach(g, master.id, other.id, 'builder', 20, 1);
    expect(progressOf(g, pupil.id, 'builder') + levelOf(g, pupil.id, 'builder')).toBeGreaterThan(progressOf(g, other.id, 'builder') + levelOf(g, other.id, 'builder'));
  });
  it('600 hours and level 4 make a journeyman, whose skill does not rust below 4', () => {
    const { g, master, pupil } = setup();
    takeApprentice(g, pupil.id, master.id, 'builder');
    pupil.skills.builder = 4;
    tradeHours(g, pupil.id, 599);
    expect(isJourneyman(g, pupil.id, 'builder')).toBe(false);
    tradeHours(g, pupil.id, 2);
    expect(isJourneyman(g, pupil.id, 'builder')).toBe(true);
    pupil.skills.builder = 7; learningOf(g).peak[pupil.id] = { builder: 7 };
    learningOf(g).used[pupil.id] = { builder: -5000 };
    for (let i = 0; i < 2000; i++) { g.clock.t += 1440; skillsDay(g); }
    expect(pupil.skills.builder).toBeGreaterThanOrEqual(5);
  });
  it('ends when the master is gone', () => {
    const { g, master, pupil } = setup();
    takeApprentice(g, pupil.id, master.id, 'builder');
    g.personState.find(x => x.id === master.id)!.needs.died = 1;
    expect(tradesDay(g).join()).toMatch(/no master/);
    expect(learningOf(g).trades).toHaveLength(0);
    endApprenticeship(g, pupil.id);
  });
  it('the readout lists what was practiced lately with hours to the next level', () => {
    const { g, pupil } = setup();
    practice(g, pupil.id, 'builder', 10);
    const rows = learningRows(g, pupil);
    expect(rows[0].skill).toBe('builder');
    expect(rows[0].hoursToNext).toBeGreaterThan(0);
  });
});

describe('gating and arrivals', () => {
  it('Cozy and Hardcore cannot take an apprentice and get no trade boost', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = game(); g.disaster.difficulty = d; g.people.forEach(p => { p.skills.builder = 0; });
      const m = add(g, { id: 'master', age: 55, skills: { builder: 6 } as Person['skills'] });
      const pu = add(g, { id: 'pupil', age: 16, kid: true });
      expect(takeApprentice(g, pu.id, m.id, 'builder')).toMatch(/not part of this difficulty/);
      expect(learningOf(g).trades ?? []).toHaveLength(0);
    }
  });
  it('a child who arrives after the first school day gets a record guessed from who they are', () => {
    const g = game(); g.people[0].skills.teacher = 3;
    schoolDay(g, 3);                                  // seeds the family
    const o = add(g, { id: 'orph', age: 13, kid: true }); delete o.parents; o.parents = [];
    schoolDay(g, 3);
    expect(learningOf(g).school!.orph).toBeGreaterThan(0);
    expect(yearsBehind(g, o)).toBeLessThanOrEqual(3);
  });
  it('the self-taught check is cached per day, not a scan per call', () => {
    const g = game(); g.stock.manuals = 0;
    const m = add(g, { id: 'm', skills: { mechanic: 6 } as Person['skills'] });
    const t0 = performance.now();
    for (let i = 0; i < 20000; i++) selfTaught(g, m, 'mechanic');
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('save', () => {
  it('an old save migrates to the current version', () => {
    const g = game();
    const m = migrate({ ...JSON.parse(JSON.stringify(g)), version: SAVE_VERSION - 1 }) as { version: number };
    expect(m.version).toBe(SAVE_VERSION);
  });
});
