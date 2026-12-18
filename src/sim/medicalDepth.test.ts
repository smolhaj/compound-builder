import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { CLASSIC } from './site';
import { freshNeeds } from './needs';
import type { Person } from './family';
import { casesOf, courses, medicalDay, medicalOf, medReport, setPolicy } from './medical';
import { MD, careCapacity, resistFactor, addResist, fadeResist, giveFirstAidKit } from './medicalDepth';
import { migrate } from './save/migrations';
import { SAVE_VERSION } from './state';

const game = (seed = 3, diff: 'cozy' | 'standard' | 'hardcore' = 'standard'): GameState => {
  const g = newGame(seed, 105, 2027, { site: CLASSIC, difficulty: diff });
  g.disaster.tracks.law = 0; g.disaster.tracks.medical = 0; g.disaster.tracks.stores = 0; g.disaster.tracks.banks = 0;
  g.stock.meds = 0; g.stock.antibiotics = 0; g.stock.hygiene = 5;
  for (const ps of g.personState) ps.needs.rescued = 0;
  return g;
};
const addPerson = (g: GameState, id: string, medic = 0): Person => {
  const q: Person = { ...structuredClone(g.people[0]), id, first: id, kid: false, age: 35, skills: { ...structuredClone(g.people[0].skills), medic } };
  delete q.partner; delete q.parents; delete q.conditions; delete q.job;
  g.people.push(q); g.personState.push({ id, task: 'idle', target: null, needs: freshNeeds(), fatigue: 0 });
  return q;
};
const noMedics = (g: GameState) => { for (const p of g.people) p.skills.medic = 0; };
const days = (g: GameState, n: number) => { const out: string[] = []; for (let i = 0; i < n; i++) { g.clock.t += 1; out.push(...medicalDay(g)); } return out; };

describe('first-aid kit', () => {
  it('a small Standard household starts with a wound kit and one course; Cozy, Hardcore and big households do not', () => {
    const std = newGame(5, 105, 2027, { difficulty: 'standard' });
    if (std.people.length <= MD.KIT_HOUSEHOLD) { expect(std.stock.meds).toBeGreaterThanOrEqual(MD.KIT_MEDS); expect(std.stock.antibiotics).toBeGreaterThanOrEqual(1); expect(courses(std)).toBeGreaterThanOrEqual(2); }
    for (const d of ['cozy', 'hardcore'] as const) { const g = newGame(5, 105, 2027, { difficulty: d }); expect(g.stock.meds).toBe(0); expect(g.stock.antibiotics ?? 0).toBe(0); }
    const big = game(); for (let i = 0; i < 5; i++) addPerson(big, 'x' + i);
    expect(giveFirstAidKit(big)).toBe(false);
  });
  it('gives the kit once, with the right amounts', () => {
    const g = game(); g.people.length = 2; g.personState.length = 2;
    expect(giveFirstAidKit(g)).toBe(true);
    expect(g.stock.meds).toBe(MD.KIT_MEDS); expect(g.stock.antibiotics).toBe(1);
  });
});

describe('wound signs', () => {
  it('a wound goes red before it turns septic, and a dressing in time turns it back', () => {
    let reds = 0, caught = 0, septicNoDress = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = game(seed); noMedics(g); g.stock.meds = 3;
      g.personState[0].needs.hurt.push({ what: 'gash', sev: 30, trauma: true });
      const log = days(g, 6);
      if (log.some(l => l.includes('first sign of infection'))) { reds++; if (log.some(l => l.includes('caught in time'))) caught++; }
      expect(log.some(l => l.includes('has gone bad') && !log.some(m => m.includes('first sign')))).toBe(false);
      const h = game(seed); noMedics(h); h.stock.meds = 0; h.disaster.tracks.stores = 0; h.stock.hygiene = 0;
      h.personState[0].needs.hurt.push({ what: 'gash', sev: 30, trauma: true });
      days(h, 8);
      if (casesOf(h, h.people[0].id).some(c => c.med!.kind === 'infection')) septicNoDress++;
    }
    expect(reds).toBeGreaterThan(0);
    expect(caught).toBeGreaterThan(0);
    expect(septicNoDress).toBeGreaterThan(reds - 1 > 0 ? 3 : 0);
  });
  it('shows a red wound on the card as a need, naming dressings', () => {
    const g = game(); noMedics(g); g.stock.meds = 0; g.stock.hygiene = 0; g.people[0].skills.medic = 0;
    g.personState[0].needs.hurt.push({ what: 'gash', sev: 30, trauma: true, med: { kind: 'wound', day: dayIndex(g.clock.t), care: 'x', warn: dayIndex(g.clock.t) } });
    expect(medReport(g).needs.join(' ')).toMatch(/red and warm/);
  });
  it('Cozy and Hardcore never show the sign', () => {
    for (const d of ['cozy', 'hardcore'] as const) for (let seed = 1; seed <= 20; seed++) {
      const g = game(seed, d); noMedics(g);
      g.personState[0].needs.hurt.push({ what: 'gash', sev: 30, trauma: true });
      expect(days(g, 8).some(l => l.includes('first sign of infection'))).toBe(false);
    }
  });
});

describe('finish the course', () => {
  const infected = (g: GameState) => g.personState[0].needs.hurt.push({ what: 'infected cut', sev: 45, trauma: true, med: { kind: 'infection', day: dayIndex(g.clock.t), care: 'x' } });
  it('without a hand who knows, a patient stops early and it can come back; the household builds resistance', () => {
    let early = 0, back = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const g = game(seed); noMedics(g); g.stock.antibiotics = 4; infected(g);
      const log = days(g, 20);
      if (log.some(l => l.includes('stopped the antibiotics early'))) { early++; expect(medicalOf(g).resist).toBeGreaterThanOrEqual(1); }
      if (log.some(l => l.includes('infection is back'))) back++;
    }
    expect(early).toBeGreaterThan(20);
    expect(back).toBeGreaterThan(5);
    expect(back).toBeLessThan(early);
  });
  it('with a medic of Medicine 2 the course is finished and does not come back', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = game(seed); addPerson(g, 'doc', 3); noMedics(g); g.people[g.people.length - 1].skills.medic = 3; g.stock.antibiotics = 4; infected(g);
      const log = days(g, 20);
      expect(log.some(l => l.includes('stopped the antibiotics early'))).toBe(false);
      expect(log.some(l => l.includes('infection is back'))).toBe(false);
      expect(medicalOf(g).resist ?? 0).toBe(0);
      expect(casesOf(g, g.people[0].id).length).toBe(0);
    }
  });
  it('a course spent on a mild case under "everything" builds resistance; the default does not', () => {
    const a = game(4); addPerson(a, 'doc', 4); a.stock.antibiotics = 3; setPolicy(a, 'all'); a.personState[0].needs.hurt.push({ what: 'infected cut', sev: 20, trauma: true, med: { kind: 'infection', day: dayIndex(a.clock.t), care: 'x' } });
    days(a, 3); expect(medicalOf(a).resist).toBeGreaterThanOrEqual(1);
    const b = game(4); addPerson(b, 'doc', 4); b.stock.antibiotics = 3; b.personState[0].needs.hurt.push({ what: 'infected cut', sev: 20, trauma: true, med: { kind: 'infection', day: dayIndex(b.clock.t), care: 'x' } });
    days(b, 3); expect(medicalOf(b).resist ?? 0).toBe(0);
  });
  it('resistance weakens a course to a floor and fades', () => {
    const g = game(); expect(resistFactor(g)).toBe(1);
    addResist(g, 10); expect(resistFactor(g)).toBeCloseTo(1 - MD.RES_STEP);
    for (let i = 0; i < 10; i++) addResist(g, 10); expect(resistFactor(g)).toBe(1 - MD.RES_STEP * 4 < MD.RES_FLOOR ? MD.RES_FLOOR : 1 - MD.RES_STEP * 4);
    fadeResist(g, 10 + MD.RES_DAYS); expect(medicalOf(g).resist).toBe(3);
  });
  it('Cozy and Hardcore keep the old instant cure', () => {
    for (const d of ['cozy', 'hardcore'] as const) { const g = game(2, d); noMedics(g); g.stock.antibiotics = 4; infected(g); expect(days(g, 20).some(l => l.includes('stopped the antibiotics early'))).toBe(false); }
  });
});

describe('triage', () => {
  it('capacity grows with skill and the bay', () => {
    expect(careCapacity(0, false)).toBe(3); expect(careCapacity(4, false)).toBe(5); expect(careCapacity(4, true)).toBe(7); expect(careCapacity(4, true, 1, 9)).toBe(10);
  });
  const wounded = (g: GameState, n: number): string[] => {
    const ids: string[] = [];
    for (let i = 0; i < n; i++) { const q = addPerson(g, 'w' + i); ids.push(q.id); g.personState.find(x => x.id === q.id)!.needs.hurt.push({ what: 'gash', sev: 20 + i * 3, trauma: true }); }
    return ids;
  };
  it('with more wounded than the medic can see, the least hurt wait, and the worst are seen first', () => {
    const g = game(); noMedics(g); g.people.length = 1; g.personState.length = 1; g.people[0].skills.medic = 2; g.stock.meds = 9;
    const ids = wounded(g, 9);
    medicalDay(g);
    const waiting = ids.filter(id => casesOf(g, id).some(h => h.med!.care.startsWith('waiting its turn')));
    expect(waiting.length).toBeGreaterThan(0);
    expect(waiting).not.toContain('w8');
    expect(waiting).toContain('w0');
    expect(medReport(g).waiting).toBeGreaterThanOrEqual(waiting.length);
  });
  it('a second pair of hands (more adults on their feet) lets more be seen', () => {
    const lone = game(); noMedics(lone); lone.people.length = 1; lone.personState.length = 1; lone.people[0].skills.medic = 2; lone.stock.meds = 9; wounded(lone, 7); medicalDay(lone);
    const crew = game(); noMedics(crew); crew.people.length = 1; crew.personState.length = 1; crew.people[0].skills.medic = 2; crew.stock.meds = 9;
    for (let i = 0; i < 3; i++) addPerson(crew, 'h' + i);
    wounded(crew, 7); medicalDay(crew);
    expect(medReport(crew).waiting).toBeLessThan(medReport(lone).waiting);
  });
  it('a course in stock but no hands to give it counts as waiting, and the infection does not creep that day', () => {
    const g = game(); noMedics(g); g.people.length = 1; g.personState.length = 1; g.people[0].skills.medic = 0; g.stock.antibiotics = 9; setPolicy(g, 'all');
    const ids: string[] = [];
    for (let i = 0; i < 9; i++) { const q = addPerson(g, 'i' + i); ids.push(q.id); g.personState.find(x => x.id === q.id)!.needs.hurt.push({ what: 'infected cut', sev: 50 + i, trauma: true, med: { kind: 'infection', day: dayIndex(g.clock.t), care: 'x' } }); }
    medicalDay(g);
    const sevs = ids.map(id => casesOf(g, id)[0]?.sev);
    const waiting = ids.filter(id => casesOf(g, id)[0]?.med!.care.startsWith('waiting its turn'));
    expect(waiting.length).toBeGreaterThan(0);
    expect(medReport(g).waiting).toBe(waiting.length);
    for (const id of waiting) expect(casesOf(g, id)[0].sev).toBe(50 + Number(id.slice(1)));
    expect(sevs.length).toBe(9);
  });
  it('Cozy and Hardcore have no waiting line', () => {
    for (const d of ['cozy', 'hardcore'] as const) { const g = game(3, d); noMedics(g); g.people.length = 1; g.personState.length = 1; g.people[0].skills.medic = 2; g.stock.meds = 9; wounded(g, 9); medicalDay(g); expect(medReport(g).waiting).toBe(0); }
  });
});

describe('the toothache clock', () => {
  it('names the danger on day 3, and a pull with a kit works early', () => {
    let pulled = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const g = game(seed); noMedics(g); g.people[0].skills.medic = 0; addPerson(g, 'doc', 1); g.stock.dental_kit = 1;
      g.personState[0].needs.hurt.push({ what: 'toothache', sev: 25 });
      const log = days(g, 5);
      expect(log.some(l => l.includes('toothache has gone on three days'))).toBe(true);
      if (log.some(l => l.includes('before it could turn'))) pulled++;
    }
    expect(pulled).toBeGreaterThan(8);
  });
  it('without a kit or a skilled hand it just warns', () => {
    const g = game(); noMedics(g); g.personState[0].needs.hurt.push({ what: 'toothache', sev: 25 });
    const log = days(g, 5);
    expect(log.some(l => l.includes('three days'))).toBe(true);
    expect(log.some(l => l.includes('bad tooth'))).toBe(false);
  });
});

describe('saves', () => {
  it('v137 migrates to the current version unchanged', () => {
    const g = game(); const raw = JSON.parse(JSON.stringify(g)); raw.version = 137;
    const m = migrate(raw);
    expect(m.version).toBe(SAVE_VERSION);
  });
});
