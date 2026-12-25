/**
 * What the player calls a building in a sentence: its shelf name with the first letter lowered. A kind id ("well_drilled") is never a word:
 * every player-facing line names a piece through this (or `KIT[kind].name`), never `kind.replace(/_/g, ' ')`. Falls back to the spaced id for a kind with no shelf entry.
 */
import { KIT } from '../game/buildkit/kit';

export const sentenceName = (kind: string): string => { const n = KIT[kind]?.name ?? kind.replace(/_/g, ' '); return /^[A-Z]{2}/.test(n) ? n : n.charAt(0).toLowerCase() + n.slice(1); };   // (an acronym keeps its letters: "the RV (Class C)")
