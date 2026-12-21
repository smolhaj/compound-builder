/**
 * The quick task menu's UI preferences: the last task and the use counts per person (remembered as cb.quicktask; never in a save),
 * and which menu is open from a click on a person in the world (the Family row keeps its own open flag).
 */
import { create } from 'zustand';
import { NO_PREFS, parsePrefs, remember, type Prefs } from '../ui/quickTask';
import type { Duty } from '../sim/daily';

const KEY = 'cb.quicktask';
const load = (): Prefs => { try { return parsePrefs(localStorage.getItem(KEY)); } catch { return NO_PREFS; } };
const save = (p: Prefs) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* no storage */ } };

export interface QuickTaskState {
  prefs: Prefs;
  /** The person whose menu is open over the world, and where the click was (screen pixels). */
  world: { pid: string; x: number; y: number } | null;
  note: (pid: string, duty: Duty) => void;
  openWorld: (pid: string, x: number, y: number) => void;
  closeWorld: () => void;
}

export const useQuickTaskStore = create<QuickTaskState>((set, get) => ({
  prefs: load(),
  world: null,
  note: (pid, duty) => { const prefs = remember(get().prefs, pid, duty); save(prefs); set({ prefs }); },
  openWorld: (pid, x, y) => set({ world: { pid, x, y } }),
  closeWorld: () => set({ world: null }),
}));
