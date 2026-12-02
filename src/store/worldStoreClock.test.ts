import { describe, expect, it } from 'vitest';
import { useWorldStore } from './worldStore';

describe('worldStore.syncClock', () => {
  it('does not notify subscribers when the clock has not moved (a paused game must not re-render the HUD every frame)', () => {
    const st = useWorldStore.getState();
    st.syncClock(9, 120, 120.4);
    let n = 0;
    const off = useWorldStore.subscribe(() => { n++; });
    for (let i = 0; i < 30; i++) useWorldStore.getState().syncClock(9, 120, 120.4);
    expect(n).toBe(0);
    useWorldStore.getState().syncClock(9.1, 120, 120.404);
    expect(n).toBe(1);
    off();
  });
});
