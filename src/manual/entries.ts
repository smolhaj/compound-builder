/**
 * The Field Guide's index (pure). An *entry* is one `###` block of the manual (generated blocks included), so a system's text
 * is found the moment it is in the manual: nothing to register. An entry can carry three optional hints, written as HTML comments
 * anywhere inside it (they are dropped when the guide draws the text):
 *
 *   <!-- need: my water is bad | the water tastes off -->     what a player in trouble might say; the "Find by need" page lists them
 *   <!-- see: staff-hiding/Hired guards | Skills -->           related entries (a "See also" line)
 *   <!-- when: utilities/water | building:clinic -->           when the "In the game now" strip offers it: a drawer, a drawer/page,
 *                                                                or a selected building (its build-kit id)
 *
 * An entry is named `section-id/Heading`; a bare heading works when only one entry has it. Hints for entries written elsewhere
 * (the older ones) are in `guideMap.ts`. `guideProblems` is what the tests use to catch a hint that points nowhere.
 */
import type { ManualSection } from './types';
import { SEEDS, type Seed } from './guideMap';

export interface Entry {
  id: string;
  section: string;
  sectionTitle: string;
  title: string;
  md: string;
  need: string[];
  see: string[];
  when: string[];
  /** First cells of the tables inside (a building's name, a good, a skill): used to match a selected building. */
  terms: string[];
}
export interface GuideIndex { entries: Entry[]; byId: Map<string, Entry>; resolve: (ref: string) => Entry | null; problems: string[] }

const HINT = /<!--\s*(need|see|when):\s*([\s\S]*?)\s*-->/g;
const list = (s: string): string[] => s.split('|').map(x => x.trim()).filter(Boolean);
const firstCells = (md: string): string[] => md.split('\n').filter(l => l.trim().startsWith('|')).map(l => l.trim().replace(/^\|/, '').split('|')[0].trim()).filter(c => c && c !== '---' && !/^-+$/.test(c));

export function splitEntries(sections: readonly ManualSection[]): Entry[] {
  const out: Entry[] = [];
  for (const s of sections) {
    let title = s.title, buf: string[] = [], intro = true;
    const seen = new Map<string, number>();
    const flush = () => {
      const md = buf.join('\n');
      if (intro && !md.trim()) { buf = []; return; }
      const n = (seen.get(title) ?? 0) + 1; seen.set(title, n);
      const e: Entry = { id: `${s.id}/${n > 1 ? `${title} #${n}` : title}`, section: s.id, sectionTitle: s.title, title, md, need: [], see: [], when: [], terms: firstCells(md) };
      for (const m of md.matchAll(HINT)) e[m[1] as 'need' | 'see' | 'when'].push(...list(m[2]));
      out.push(e); buf = [];
    };
    for (const l of s.md.split('\n')) {
      if (l.startsWith('### ')) { flush(); title = l.slice(4).trim(); intro = false; } else buf.push(l);
    }
    flush();
  }
  return out;
}

export function buildGuideIndex(sections: readonly ManualSection[], seeds: readonly Seed[] = SEEDS): GuideIndex {
  const entries = splitEntries(sections);
  const byId = new Map(entries.map(e => [e.id, e]));
  const problems: string[] = [];
  const resolve = (ref: string): Entry | null => {
    const r = ref.trim();
    if (byId.has(r)) return byId.get(r)!;
    const hits = entries.filter(e => e.title === r);
    return hits.length === 1 ? hits[0] : null;
  };
  for (const sd of seeds) {
    const e = resolve(sd.ref);
    if (!e) { problems.push(`guideMap: "${sd.ref}" is not an entry (or its heading is not unique: write section/Heading)`); continue; }
    e.need.push(...(sd.need ?? [])); e.see.push(...(sd.see ?? [])); e.when.push(...(sd.when ?? []));
  }
  for (const e of entries) {
    for (const r of e.see) { const t = resolve(r); if (!t) problems.push(`${e.id}: see "${r}" is not an entry`); else if (t === e) problems.push(`${e.id}: sees itself`); }
    if (e.need.some(n => n.trim().length < 6)) problems.push(`${e.id}: a need phrase is too short to be useful`);
  }
  return { entries, byId, resolve, problems };
}

const STOP = new Set(['my', 'is', 'are', 'the', 'a', 'an', 'we', 'i', 'our', 'has', 'have', 'how', 'do', 'to', 'of', 'in', 'on', 'it', 'and', 'what', 'who', 'can', 'on', 'for', 'with', 'there', 'someone', 'somebody', 'me', 'be', 'am', 'was', 'this']);
const stem = (w: string): string => w.replace(/(ing|ed|es|s)$/, '').replace(/(.)\1$/, '$1');
const words = (s: string): string[] => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w)).map(stem).filter(w => w.length > 1);

export interface NeedHit { entry: Entry; phrase: string; score: number }
/** Entries whose "need" phrases match a plain sentence ("someone has a fever"), best first, one hit per entry. */
export function findNeeds(ix: GuideIndex, q: string, limit = 6): NeedHit[] {
  const qw = words(q);
  if (!qw.length) return [];
  const out: NeedHit[] = [];
  for (const e of ix.entries) {
    let best: NeedHit | null = null;
    for (const phrase of e.need) {
      const pw = new Set(words(phrase));
      const got = qw.filter(w => pw.has(w) || [...pw].some(p => p.length > 3 && w.length > 3 && (p.startsWith(w) || w.startsWith(p)))).length;
      if (!got) continue;
      const score = got / qw.length + got / Math.max(pw.size, 1) * 0.25;
      if (got === qw.length || got >= 2 || qw.length === 1) if (!best || score > best.score) best = { entry: e, phrase, score };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

export interface GuideContext { drawer?: string | null; page?: string | null; /** The build-kit id of the building the player has selected. */ building?: string | null; /** The building's display name (to find it in the build-kit table). */ buildingName?: string | null }
/** Entries worth offering for what the player is looking at: the ones that say so (`when`), then the building's own table row. */
export function contextEntries(ix: GuideIndex, c: GuideContext, limit = 4): Entry[] {
  const keys: string[] = [];
  if (c.building) keys.push(`building:${c.building}`);
  if (c.drawer && c.page) keys.push(`${c.drawer}/${c.page}`);
  if (c.drawer) keys.push(c.drawer);
  const out: Entry[] = [];
  for (const k of keys) for (const e of ix.entries) if (e.when.includes(k) && !out.includes(e)) out.push(e);
  if (c.buildingName) {
    const n = c.buildingName.toLowerCase();
    for (const e of ix.entries) if (e.section === 'build' && e.terms.some(t => t.toLowerCase() === n) && !out.includes(e)) out.push(e);
  }
  return out.slice(0, limit);
}
