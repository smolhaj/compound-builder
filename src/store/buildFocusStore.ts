/** UI only: a request to open the Build drawer on one catalog category (the Get-operational marks in the What-to-do card ask for it). */
import { create } from 'zustand';
import type { CatId } from '../sim/buildCatalog';

interface BuildFocus { cat: CatId | null; seq: number; ask: (c: CatId) => void; clear: () => void }
export const useBuildFocus = create<BuildFocus>((set, get) => ({ cat: null, seq: 0, ask: c => set({ cat: c, seq: get().seq + 1 }), clear: () => set({ cat: null }) }));
