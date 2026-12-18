/**
 * What the Field Guide knows about where the player just was (UI only, never saved): the last drawer and sub-page that was open
 * before the guide, and the building selected. The guide's "In the game now" strip reads it; the small Guide link in a drawer's
 * page row sets it and opens the guide (`openGuide`). `target` is an entry the guide should scroll to.
 */
import { create } from 'zustand';
import { useDrawerStore } from './drawerStore';
import { useGameStore } from './gameStore';
import type { GuideContext } from '../manual/entries';

interface GuideState { ctx: GuideContext; target: string | null; /** The Supplies panel was opened this session (the opening's second step; the card is hidden while a panel is up, so it cannot watch for this itself). */ openedSupplies: boolean; /** Opening steps the player chose to skip (0 to 2). */ skipped: number; skip: () => void; setCtx: (c: GuideContext) => void; setTarget: (t: string | null) => void }
export const useGuideStore = create<GuideState>(set => ({ ctx: {}, target: null, openedSupplies: false, skipped: 0, skip: () => set(g => ({ skipped: Math.min(2, g.skipped + 1) })), setCtx: ctx => set({ ctx }), setTarget: target => set({ target }) }));

/** The context the game is showing right now (a drawer other than the guide, its page, the selected building). */
export function currentContext(): GuideContext {
  const d = useDrawerStore.getState(), g = useGameStore.getState();
  const drawer = d.open && d.open !== 'guide' ? d.open : null;
  const st = g.selected ? g.game.structures.find(s => s.id === g.selected) : null;
  return { drawer, page: drawer ? d.pages[drawer] ?? null : null, building: st?.kind ?? null };
}

/** Remember the context while a non-guide drawer is open or a building is selected, so it is still known when the guide opens over it. */
let wired = false;
export function wireGuideContext(): void {
  if (wired) return;
  wired = true;
  useDrawerStore.subscribe(d => { if (d.open === 'supplies' && !useGuideStore.getState().openedSupplies) useGuideStore.setState({ openedSupplies: true }); });
  // a new game or a loaded one starts the opening afresh
  const worldKey = (g: { seed: number; lineage: { family: string }; site: { id: string } }) => `${g.seed}:${g.site.id}:${g.lineage.family}`;
  useGameStore.subscribe(s => worldKey(s.game), () => useGuideStore.setState({ openedSupplies: false, skipped: 0 }));
  const sync = () => { const c = currentContext(); if (c.drawer || c.building) useGuideStore.getState().setCtx(c); };
  useDrawerStore.subscribe(sync);
  useGameStore.subscribe(s => s.selected, sync);
}

/** Open the guide for what is on screen (optionally at an entry). */
export function openGuide(target: string | null = null): void {
  const c = currentContext();
  if (c.drawer || c.building) useGuideStore.getState().setCtx(c);
  useGuideStore.getState().setTarget(target);
  useDrawerStore.getState().show('guide');
}
