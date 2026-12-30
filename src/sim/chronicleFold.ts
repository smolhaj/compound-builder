/**
 * Read-time folding of the chronicle (presentation only; the stored log is untouched, so old saves read the same way).
 * Inside one calendar year: an identical line of the same kind shows once with a count ("... (3 times)"), and the
 * mentor lines ("Ada has taken Hazel under their wing, showing them the trade.") merge into one line naming everyone.
 * A single event keeps its exact words; era, milestone and dynasty lines are never folded; first-seen order is kept.
 */
import type { ChronicleEntry } from './lineage';

export interface FoldedEntry extends ChronicleEntry { count: number }

const NEVER_FOLD = new Set<string>(['era', 'milestone', 'retire', 'photo']);
const WING = /^(.+?) has taken (.+?) under their wing, showing them the trade\.$/;

const joinNames = (xs: string[]): string => xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

export function foldChronicle(entries: ChronicleEntry[]): FoldedEntry[] {
  const out: FoldedEntry[] = [];
  const seen = new Map<string, FoldedEntry>();
  const wing = new Map<number, { at: FoldedEntry; guides: string[]; pupils: string[]; n: number }>();
  for (const e of entries) {
    if (NEVER_FOLD.has(e.kind) || e.photo) { out.push({ ...e, count: 1 }); continue; }
    const w = e.kind === 'bond' ? WING.exec(e.text) : null;
    if (w) {
      const g = wing.get(e.year);
      // (a girl who is taught and teaches her sister is a line of her own: "Wren and Dana have taken Nora and Wren" says nothing)
      if (g && (g.pupils.includes(w[1]) || g.guides.includes(w[2]))) { out.push({ ...e, count: 1 }); continue; }
      if (!g) {
        const at: FoldedEntry = { ...e, count: 1 };
        out.push(at);
        wing.set(e.year, { at, guides: [w[1]], pupils: [w[2]], n: 1 });
      } else {
        g.n++;
        if (!g.guides.includes(w[1])) g.guides.push(w[1]);
        if (!g.pupils.includes(w[2])) g.pupils.push(w[2]);
        g.at.text = `${joinNames(g.guides)} ${g.guides.length === 1 ? 'has' : 'have'} taken ${joinNames(g.pupils)} under their wing, showing them the trade.`;
      }
      continue;
    }
    const key = `${e.year}|${e.kind}|${e.text}`;
    const prev = seen.get(key);
    if (prev) { prev.count++; continue; }
    const f: FoldedEntry = { ...e, count: 1 };
    seen.set(key, f); out.push(f);
  }
  return out;
}

/** The line as shown: the text, plus a count when the same thing happened more than once that year. */
export function foldedText(e: FoldedEntry): string {
  return e.count > 1 ? `${e.text} (${e.count} times)` : e.text;
}
