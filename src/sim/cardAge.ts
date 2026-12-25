/**
 * Next-step rows that have sat on the What-to-do card for two months make room (playthru 111: the same rows for 16 years beside $200k to $500k).
 * The day a calm row first showed is kept in the existing `stalls` table under `card:<row id>` (no new saved field). An aged row is never dropped:
 * it goes behind the fresh ones, and when every row is old they take turns. Red rows and the bed row never age. Presentation only. Pure.
 */
import type { GameState } from './state';

export const CARD_KEY = 'card:';
/** Days a calm next-step row may lead before a fresh one goes ahead of it; also how long each aged row's turn lasts. */
export const CARD_AGE_DAYS = 60;
/** The card is read for this once in so many days. */
export const CARD_NOTE_EVERY = 5;
/** A row not offered for this many days is forgotten: if it comes back it is new again. */
export const CARD_FORGET_DAYS = 30;

interface Row { id: string; kind: string; tone: string }
const KEEP = new Set(['next:beds', 'next:spend_it']);
export const ages = (r: Row): boolean => r.kind === 'next' && r.tone !== 'bad' && !KEEP.has(r.id);
export const cardAged = (s: GameState, id: string): boolean => { const m = s.stalls?.[CARD_KEY + id]; return !!m && s.clock.t - m.since >= CARD_AGE_DAYS; };

/** Fresh rows in their own order, then the aged ones, whose first moves on by one every CARD_AGE_DAYS. */
export function rotateAged<T extends Row>(s: GameState, rows: readonly T[]): T[] {
  const old = rows.filter(r => ages(r) && cardAged(s, r.id));
  if (!old.length) return [...rows];
  const k = Math.floor(s.clock.t / CARD_AGE_DAYS) % old.length;
  return [...rows.filter(r => !old.includes(r)), ...old.slice(k), ...old.slice(0, k)];
}

/** Every few days (engine): remember when each shown row first showed, forget the ones no longer offered. */
export function noteCard(s: GameState, shown: readonly Row[], offered: readonly string[]): void {
  const table = s.stalls ??= {}, on = new Set(offered), now = s.clock.t;
  for (const id of on) { const m = table[CARD_KEY + id]; if (m) m.seen = now; }
  for (const k of Object.keys(table)) if (k.startsWith(CARD_KEY) && now - (table[k].seen ?? table[k].since) >= CARD_FORGET_DAYS) delete table[k];
  for (const r of shown) if (ages(r)) table[CARD_KEY + r.id] ??= { since: now, seen: now };
}

/**
 * The card on screen reports its own rows (homework 163). The sim's reading knows nothing of the HUD's goal memory, a folded goal list, an open drawer or a folded card, so it aged rows the
 * player was never shown and let one he looked at for years stay fresh. Once a card has reported, this mark is in the save and the sim's own daily reading steps back for good; a game nobody
 * looks at (tests, the soak and balance runs) never has the mark and is read by the sim as before.
 */
export const HUD_MARK = `${CARD_KEY}@hud`;
export const hudReports = (s: GameState): boolean => !!s.stalls?.[HUD_MARK];
/** Is a report due (the first one, or CARD_NOTE_EVERY days since the last)? */
export const reportDue = (s: GameState): boolean => { const m = s.stalls?.[HUD_MARK]; return !m || s.clock.t - (m.seen ?? m.since) >= CARD_NOTE_EVERY; };
/** The HUD's report: the rows really on screen, and every next-step row on offer. */
export function noteShown(s: GameState, onScreen: readonly Row[], offered: readonly string[]): void {
  const was = s.stalls?.[HUD_MARK];
  noteCard(s, onScreen, offered);
  s.stalls![HUD_MARK] = { since: was?.since ?? s.clock.t, seen: s.clock.t };
}
