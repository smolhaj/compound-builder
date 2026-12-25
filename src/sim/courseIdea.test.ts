import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { courseIdea, coursesOf } from './courses';

describe('regress160: one certificate in the house is enough', () => {
  it('the first-aid course is not offered to everyone in turn as "nobody here is trained"', () => {
    const g = newGame(5); for (const p of g.people) p.skills.medic = 0;
    const first = courseIdea(g)!; expect(first.course).toBe('firstaid');
    (coursesOf(g).certs ??= []).push({ pid: first.pid, course: 'firstaid', at: 0, mode: 'online' });
    expect(courseIdea(g)?.course).not.toBe('firstaid');
    g.personState.find(p => p.id === first.pid)!.needs.died = 1;   // and with that person gone, it is asked for again
    expect(courseIdea(g)?.course).toBe('firstaid');
  });
});
