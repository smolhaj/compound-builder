import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { govOf, governanceDay } from './governance';
import { stageNow } from './stage';

describe('governance: the restless list below the vote stage', () => {
  it('a person who died or left drops off the restless list even when the place has fallen back below a hamlet', () => {
    const g = newGame(5);
    expect(stageNow(g)).toBe('homestead');
    const G = govOf(g);
    const [a, b] = [g.people[0].id, g.people[1].id];
    G.restless[a] = { since: 0, why: 'it is not working here' };
    G.restless[b] = { since: 0, why: 'it is not working here' };
    G.restless['gone_guard'] = { since: 0, why: 'it is not working here' };
    g.personState[0].needs.died = g.clock.t;
    governanceDay(g);
    expect(Object.keys(G.restless)).toEqual([b]);
  });
});
