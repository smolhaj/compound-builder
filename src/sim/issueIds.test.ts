import { describe, expect, it } from 'vitest';
import { issueOf, issuesShownBy } from './issueIds';
import { whatToDo } from './whatToDo';
import { newGame } from './state';

describe('one issue, one place', () => {
  it('names a What to do row and a Board line the same', () => {
    expect(issueOf('next:hookups')).toBe('hookups');
    expect(issueOf('hookups')).toBe('hookups');
    expect(issueOf('alarm:dome')).toBe('dome_air');
  });
  it('an open Projects tab owns stuck and unfinished work; the Board owns the vitals too', () => {
    expect(issuesShownBy('projects').has('hookups')).toBe(true);
    expect(issuesShownBy('projects').has('food')).toBe(false);
    expect(issuesShownBy('board', 'status').has('food')).toBe(true);
    expect(issuesShownBy('board', 'feed').size).toBe(0);
    expect(issuesShownBy('family').size).toBe(0);
  });
  it('the card leaves out a hidden issue and keeps the rest', () => {
    const g = newGame(3);
    const all = whatToDo(g);
    const hide = new Set(all.rows.map(r => issueOf(r.id)).slice(0, 1));
    const cut = whatToDo(g, { hide });
    expect(cut.rows.some(r => hide.has(issueOf(r.id)))).toBe(false);
  });
});
