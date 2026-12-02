import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { BLUEPRINTS } from './blueprints';
import type { Person } from './family';
import { bedrooms } from './housing';
import { assignRooms, bedroomCount, contactFactor, crowdingFx, roomLines, roomName, setRoom, Q, type Sleeper } from './quarters';

let n = 0;
const person = (age: number, o: Partial<Person> = {}): Person => ({ id: `r${++n}`, first: `R${n}`, last: 'Rowe', age, kid: age < 18, body: 'f', skills: { builder: 0, gardener: 0, medic: 0, mechanic: 0, cook: 0, hunter: 0 } as unknown as Person['skills'], ...o } as unknown as Person);
const finish = (s: GameState, kind: string) => {
  const st = { id: `t${s.nextId++}`, kind, x: 0, z: 0, rot: 0, stage: BLUEPRINTS[kind].stages.length, done: 0, supplied: true, finishedAt: 0 };
  s.structures.push(st as GameState['structures'][number]);
  return st;
};
const sleepers = (ps: Person[], where = 'h'): Sleeper[] => ps.map(person => ({ person, where }));

describe('bedrooms', () => {
  it('a house has a couple of beds to a room, the first the main bedroom', () => {
    expect(bedroomCount(1)).toBe(1); expect(bedroomCount(4)).toBe(2); expect(bedroomCount(10)).toBe(5);
    expect(roomName(0)).toBe('Main bedroom'); expect(roomName(2)).toBe('Bedroom 3');
  });
  it('a couple and their child take one room; another household gets its own while one is empty', () => {
    const a = person(35), b = person(34, { partner: a.id }), k = person(5, { kid: true, parents: [a.id, b.id] });
    a.partner = b.id;
    const lodger = person(40, { origin: { kind: 'stranger', since: 1 } });
    const plan = assignRooms(sleepers([a, b, k, lodger]), new Map([['h', 4]]));
    expect(new Set([a, b, k].map(p => plan.of.get(p.id)!.room)).size).toBe(1);
    expect(plan.of.get(lodger.id)!.room).not.toBe(plan.of.get(a.id)!.room);
  });
  it('two households squeezed into one room cost the room-sharing morale, not the milder house-sharing one', () => {
    const a = person(35), other = person(40, { origin: { kind: 'stranger', since: 1 } });
    const apart = crowdingFx([{ id: a.id, where: 'h', kind: 'bed', room: 0 }, { id: other.id, where: 'h', kind: 'bed', room: 1 }], [a, other], new Map([['h', 4]]));
    expect(apart.get(a.id)!.morale).toBe(Q.shareRoof);
    const together = crowdingFx([{ id: a.id, where: 'h', kind: 'bed', room: 0 }, { id: other.id, where: 'h', kind: 'bed', room: 0 }], [a, other], new Map([['h', 4]]));
    expect(together.get(a.id)!.morale).toBe(Q.shareRoom);
  });
  it('the player override is kept, and ignored when it points at a room the house does not have', () => {
    const a = person(35), b = person(40, { origin: { kind: 'stranger', since: 1 } });
    const chosen = { [b.id]: { where: 'h', room: 1 } };
    expect(assignRooms(sleepers([a, b]), new Map([['h', 4]]), chosen).of.get(b.id)!.room).toBe(1);
    expect(assignRooms(sleepers([a, b]), new Map([['h', 4]]), { [b.id]: { where: 'h', room: 7 } }).of.get(b.id)!.room).toBeLessThan(2);
    expect(assignRooms(sleepers([a, b]), new Map([['h', 4]]), { [b.id]: { where: 'elsewhere', room: 1 } }).of.get(b.id)!.where).toBe('h');
  });
  it('the sick get a spare room, so the illness reaches the others less', () => {
    const a = person(35), b = person(34, { partner: undefined }), k = person(9, { kid: true, parents: [a.id] });
    const plan = assignRooms([{ person: a, where: 'h' }, { person: k, where: 'h', sick: true }, { person: b, where: 'h' }], new Map([['h', 6]]));
    const sickRoom = plan.of.get(k.id)!.room;
    expect(plan.byHome.get('h')![sickRoom]).toHaveLength(1);
    expect(contactFactor({ id: 'x', where: 'h', kind: 'bed', room: sickRoom }, { id: 'y', where: 'h', kind: 'bed', room: (sickRoom + 1) % 3 })).toBe(1);
    expect(contactFactor({ id: 'x', where: 'h', kind: 'bed', room: 1 }, { id: 'y', where: 'h', kind: 'bed', room: 1 })).toBe(Q.contactSharedRoom);
  });
  it('is deterministic and puts everybody in a real room', () => {
    const ps = [30, 31, 8, 3, 70, 22].map(a => person(a));
    const one = assignRooms(sleepers(ps), new Map([['h', 6]])), two = assignRooms(sleepers(ps), new Map([['h', 6]])), cnt = bedroomCount(6);
    expect([...one.of]).toEqual([...two.of]);
    for (const p of ps) expect(one.of.get(p.id)!.room).toBeLessThan(cnt);
  });
  it('shows in the housing plan of a real game and a chosen room sticks', () => {
    const s = newGame(5, 200); s.stock.sleeping_bag = 30;
    const home = finish(s, 'log_house');
    const rp = bedrooms(s);
    expect(rp.byHome.get(home.id)?.length).toBe(bedroomCount(6));
    expect(roomLines(rp, home.id).length).toBeGreaterThan(0);
    const who = s.people[0];
    setRoom(s, who.id, home.id, 2);
    expect(bedrooms(s).of.get(who.id)!.room).toBe(2);
    setRoom(s, who.id, home.id, null);
    expect(s.quarters!.rooms![who.id]).toBeUndefined();
  });
});
