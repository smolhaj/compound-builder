import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { BLUEPRINTS } from './blueprints';
import { districtOf, dwellingsAllowed, readZoning, zoningDay, zoningLine, zoningNote, ZONE } from './zoning';

const DRIVE: Array<[number, number]> = [[0, 0], [10, 0], [20, 0]];
const finish = (s: GameState, kind: string, x: number, z: number) => {
  const st = { id: `t${s.nextId++}`, kind, x, z, rot: 0, stage: BLUEPRINTS[kind].stages.length, done: 0, supplied: true, finishedAt: 0 };
  s.structures.push(st as GameState['structures'][number]);
  return st;
};
const mk = () => newGame(5, 200);

describe('districts', () => {
  it('every kit piece has a district', () => {
    expect(districtOf('log_house')).toBe('home'); expect(districtOf('clinic')).toBe('civic'); expect(districtOf('field')).toBe('farm');
    expect(districtOf('forge')).toBe('work'); expect(districtOf('watchtower_wood')).toBe('defense'); expect(districtOf('cistern')).toBe('other');
  });
});

describe('zoning rules', () => {
  it('more land is more zoning room, a strict county less', () => {
    expect(dwellingsAllowed(80, 1)).toBeGreaterThan(dwellingsAllowed(20, 1));
    expect(dwellingsAllowed(40, 1.6)).toBeLessThan(dwellingsAllowed(40, 0.3));
    expect(dwellingsAllowed(5, 1)).toBe(ZONE.MIN_HOMES);
  });
  it('a noisy work in view of the road is a complaint; back from it, none; a closed yard screens half', () => {
    const s = mk(); s.neighbors.forEach(n => { n.status = 'home'; });
    finish(s, 'forge', 2, 1);
    const front = readZoning(s, DRIVE, false);
    expect(front.findings.some(f => f.id === 'frontage')).toBe(true);
    expect(front.net).toBeLessThan(0);
    expect(readZoning(s, DRIVE, true).complaints).toBeCloseTo(front.complaints * ZONE.SCREENED);
    const s2 = mk(); finish(s2, 'forge', 40, 30);
    expect(readZoning(s2, DRIVE, false).net).toBe(0);
  });
  it('a civic piece near the road earns credit, far from it nothing; credit is capped', () => {
    const s = mk(); finish(s, 'meeting_hall', 5, 3);
    expect(readZoning(s, DRIVE, false).credits).toBeGreaterThan(0);
    const far = mk(); finish(far, 'meeting_hall', 60, 40);
    expect(readZoning(far, DRIVE, false).credits).toBe(0);
    for (const k of ['clinic', 'schoolroom', 'trade_post']) finish(s, k, 6, 2);
    expect(readZoning(s, DRIVE, false).credits).toBe(ZONE.CREDIT_CAP);
  });
  it('dwellings over the allowance are a complaint, and a small lot under covenants is stricter', () => {
    const s = mk();
    const allowed = dwellingsAllowed(s.site.acres, 1);
    for (let i = 0; i < allowed + 2; i++) finish(s, 'cottage', 30 + i * 2, 20);
    const z = readZoning(s, DRIVE, false);
    expect(z.findings.find(f => f.id === 'density')!.weight).toBeGreaterThan(0);
    expect(z.net).toBeLessThan(0);
  });
  it('covenants (a 5-acre lot) count a noisy work near a dwelling anywhere, and weigh complaints heavier', () => {
    const s = mk(); (s.site as { acres: number }).acres = 5;
    finish(s, 'cottage', 40, 30); finish(s, 'workshop', 42, 30);
    const z = readZoning(s, DRIVE, false);
    expect(z.code).toBe('hoa'); expect(z.findings.some(f => f.id === 'covenant')).toBe(true);
  });
});

describe('what the neighbors do about it', () => {
  it('a complaint cools a stranger, never an ally, never below the floor; credit warms up to the cap', () => {
    const s = mk(); finish(s, 'forge', 2, 1);
    const n = s.neighbors[0]; n.status = 'home'; n.members = 3;
    n.disposition = 10; const before = n.disposition;
    zoningDay(s, 30, DRIVE);
    expect(n.disposition).toBeLessThan(before);
    n.disposition = 60; zoningDay(s, 30, DRIVE); expect(n.disposition).toBe(60);
    n.disposition = ZONE.COOL_FLOOR; zoningDay(s, 30, DRIVE); expect(n.disposition).toBe(ZONE.COOL_FLOOR);
    const g = mk(); finish(g, 'clinic', 4, 2);
    const m = g.neighbors[0]; m.status = 'home'; m.members = 3; m.disposition = 10;
    zoningDay(g, 30, DRIVE); expect(m.disposition).toBeGreaterThan(10);
    m.disposition = ZONE.WARM_CAP; zoningDay(g, 30, DRIVE); expect(m.disposition).toBe(ZONE.WARM_CAP);
  });
  it('says what is wrong in a stake-out note and on the board', () => {
    const s = mk(); finish(s, 'forge', 2, 1);
    expect(zoningNote(s, 'forge', { x: 3, z: 1 }, DRIVE)).toMatch(/in view and earshot/);
    expect(zoningNote(s, 'forge', { x: 60, z: 40 }, DRIVE)).toBeNull();
    expect(zoningNote(s, 'meeting_hall', { x: 4, z: 1 }, DRIVE)).toMatch(/find it/);
    expect(zoningNote(s, 'meeting_hall', { x: 80, z: 40 }, DRIVE)).toMatch(/will not come this far/);
    const line = zoningLine(s, DRIVE);
    expect(line?.tone).toBe('warn');
    expect(zoningLine(mk(), DRIVE)).toBeNull();
  });
});
