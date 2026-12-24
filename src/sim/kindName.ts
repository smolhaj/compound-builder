/**
 * What the player calls a building in a sentence: its shelf name with the first letter lowered. A kind id ("well_drilled") is never a word:
 * every player-facing line names a piece through this (or `KIT[kind].name`), never `kind.replace(/_/g, ' ')`. Falls back to the spaced id for a kind with no shelf entry.
 */
import { KIT } from '../game/buildkit/kit';

/** A function declaration on purpose: it is hoisted, so `const label = sentenceName` in a module on the kit import cycle does not hit a TDZ error. */
export function sentenceName(kind: string): string { const n = KIT[kind]?.name ?? kind.replace(/_/g, ' '); return n.charAt(0).toLowerCase() + n.slice(1); }
