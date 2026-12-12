import { create } from 'zustand';
import type { Battle } from '../sim/battleTypes';

/** A line in the fight: who said it (a unit id) and what. */
export interface BattleLine { who?: string; text: string; /** Playback second it was spoken at: a line older than `LINE_SHOWN_SECONDS` leaves the caption bar. */ t?: number }
/** How long a spoken line stays under the picture (a person talks for a few seconds; the speakers are rarely still in frame after that). */
export const LINE_SHOWN_SECONDS = 6.5;

/** The battle being watched (playback only; the sim builds the Battle). */
interface BattleStore {
  battle: Battle | null;
  /** Playback clock (s), written by the renderer for the overlay. */
  t: number;
  /** Latest 'say' lines (newest last). */
  lines: BattleLine[];
  /** Bumped to ask the renderer to skip to the end. */
  skipReq: number;
  playBattle: (b: Battle) => void;
  endBattle: () => void;
  skip: () => void;
  setProgress: (t: number, lines: BattleLine[]) => void;
}

export const useBattleStore = create<BattleStore>(set => ({
  battle: null, t: 0, lines: [], skipReq: 0,
  playBattle: b => set({ battle: b, t: 0, lines: [] }),
  endBattle: () => set({ battle: null, t: 0, lines: [] }),
  skip: () => set(s => ({ skipReq: s.skipReq + 1 })),
  setProgress: (t, lines) => set({ t, lines }),
}));
