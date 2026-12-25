/**
 * What the family has learned about who to believe (docs/depth/security.md). A scout who settles a rumor tallies it against where it was heard;
 * the record is the lesson. Derived readouts are pure. The tally is the only state (`RadioState.ledger`).
 */
import type { GameState } from './state';
import { fromSource, SOURCE, type Heard, type RadioSet, type RadioState } from './radio';

export const SOURCE_NAME: Record<RadioSet, string> = { ham: 'The ham nets', shortwave: 'Shortwave and the broadcast loop', none: 'Word over the fence' };
export type Trust = 'untested' | 'reliable' | 'mixed' | 'unreliable';

/** Which source a heard line came from, by the phrase it began with. */
export function sourceOf(text: string): RadioSet | null {
  for (const k of ['ham', 'shortwave', 'none'] as RadioSet[]) if (SOURCE[k].some(p => fromSource(text, p))) return k;
  return null;
}

/** A scout settled a rumor: tally it. */
export function recordCheck(st: RadioState, h: Heard, ok: boolean): void {
  const k = sourceOf(h.text);
  if (!k) return;
  const e = ((st.ledger ??= {})[k] ??= { ok: 0, bad: 0 });
  if (ok) e.ok++; else e.bad++;
}

export function trust(e: { ok: number; bad: number } | undefined): Trust {
  const n = (e?.ok ?? 0) + (e?.bad ?? 0);
  if (!e || n < 3) return 'untested';
  const r = e.ok / n;
  return r >= 0.75 ? 'reliable' : r >= 0.4 ? 'mixed' : 'unreliable';
}

export interface Journal {
  open: number; confirmed: number; debunked: number;
  sources: Array<{ id: RadioSet; name: string; ok: number; bad: number; trust: Trust }>;
}
export function journal(s: GameState): Journal {
  const heard = s.radio?.heard ?? [];
  const sources = (['ham', 'shortwave', 'none'] as RadioSet[]).map(id => {
    const e = s.radio?.ledger?.[id];
    return { id, name: SOURCE_NAME[id], ok: e?.ok ?? 0, bad: e?.bad ?? 0, trust: trust(e) };
  }).filter(x => x.ok + x.bad > 0);
  return {
    open: heard.filter(h => h.status === 'open' || h.status === 'unclear').length,
    confirmed: heard.filter(h => h.status === 'confirmed').length,
    debunked: heard.filter(h => h.status === 'false').length,
    sources,
  };
}
