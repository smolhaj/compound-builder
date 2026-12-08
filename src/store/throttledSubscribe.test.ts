import { describe, it, expect } from 'vitest';
import { throttledSubscribe } from './throttledSubscribe';

function rig(live: boolean) {
  let t = 0, src: (() => void) | null = null, timers: Array<{ at: number; f: () => void }> = [];
  const th = throttledSubscribe(n => { src = n; return () => { src = null; }; }, () => live, 100, () => t, (f, d) => { timers.push({ at: t + d, f }); return 1; });
  const advance = (to: number) => { t = to; const due = timers.filter(x => x.at <= t); timers = timers.filter(x => x.at > t); due.forEach(x => x.f()); };
  return { th, change: () => src?.(), advance, setLive: (v: boolean) => { live = v; }, hasSource: () => src !== null };
}

describe('throttledSubscribe', () => {
  it('first change is immediate, a burst collapses to one trailing call', () => {
    const r = rig(true); let n = 0; r.th.subscribe(() => { n++; });
    r.change(); expect(n).toBe(1);
    for (let i = 1; i <= 6; i++) { r.advance(i * 16); r.change(); }
    expect(n).toBe(1);
    r.advance(100); expect(n).toBe(2);
    r.advance(250); r.change(); expect(n).toBe(3);
  });
  it('passes everything through at once when nothing is churning', () => {
    const r = rig(false); let n = 0; r.th.subscribe(() => { n++; });
    r.change(); r.change(); r.change(); expect(n).toBe(3);
  });
  it('releases the source with the last subscriber', () => {
    const r = rig(true); const off = r.th.subscribe(() => {}); expect(r.hasSource()).toBe(true); off(); expect(r.hasSource()).toBe(false);
  });
});
