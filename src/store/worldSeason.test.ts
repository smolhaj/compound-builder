import { describe, expect, it } from 'vitest';
import { useWorldStore } from './worldStore';

describe('setSeasonMode', () => {
  it('keeps a real season and turns an unknown name into auto instead of poisoning the season state', () => {
    const s = useWorldStore.getState();
    s.setSeasonMode('winter');
    expect(useWorldStore.getState().seasonMode).toBe('winter');
    s.setSeasonMode('autumn' as never);
    expect(useWorldStore.getState().seasonMode).toBe('auto');
  });
});
