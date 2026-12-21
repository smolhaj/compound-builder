// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';
import { newGame } from '../sim/state';

describe('a staked building is selected without asking for the Projects drawer', () => {
  it('staking marks the selection as a stake; a pick by the player clears the mark (the drawer opens for a pick only)', () => {
    const g = newGame(5); g.structures = [];
    useGameStore.setState({ game: g, tool: null, selected: null, selectedByStake: false });
    useGameStore.getState().plan('chicken_coop', 8, 8, 0);
    const s = useGameStore.getState();
    expect(s.selected).toBeTruthy();
    expect(s.selectedByStake).toBe(true);
    s.select(s.selected);
    expect(useGameStore.getState().selectedByStake).toBe(false);
  });
});
