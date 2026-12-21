import { create } from 'zustand';
import type { Approach, Question } from '../sim/interrogation';

/** A questioning the player just held at the Hud (sim/interrogation.ts has already decided the answer); the world stages it as a 3D scene (game/battle/QuestionCam.ts). */
export interface QuestionRequest {
  id: string; name: string; question: Question; approach: Approach;
  result: { ok: boolean; lines: readonly string[] };
  /** The seed the Hud's own transcript used, so the scene speaks the same words. */
  seed: number;
}
interface QuestionStore {
  pending: QuestionRequest | null;
  stage: (r: QuestionRequest) => void;
  take: () => QuestionRequest | null;
}
export const useQuestionStore = create<QuestionStore>((set, get) => ({
  pending: null,
  stage: r => set({ pending: r }),
  take: () => { const p = get().pending; if (p) set({ pending: null }); return p; },
}));
