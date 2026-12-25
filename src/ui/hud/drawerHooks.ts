/**
 * Layout A drawer plumbing (docs/UX_AUDIT.md 11.2): the frame style of the visible drawer, window size, the hotkeys, and the
 * bottom offset hints use to clear the action bar.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { useWorldStore } from '../../store/worldStore';
import { useGameStore } from '../../store/gameStore';
import { useDrawerStore } from '../../store/drawerStore';
import { useFeelStore } from '../../store/feelStore';
import { feltCardPending } from '../../sim/felt/state';
import { ESC_WINDOW_SELECTOR, escTop, rememberEscTop, type EscSnapshot } from './escStack';
import { cardDock, drawerBox, drawerForCode, barBottom, hintBottom } from './drawerRegistry';
import { T, tv } from './tokens';

/** The frame of the visible drawer (the host panel that shows it); `visible` false keeps the panel out of the layout. */
export function drawerFrame(vw: number, vh: number, scale: number, tickerOn: boolean, visible: boolean): CSSProperties {
  const b = drawerBox(vw, vh, scale, barBottom(tickerOn));
  return {
    position: 'fixed', top: b.top, right: b.right, width: b.width, // (a toast stack that would sit over the drawer on a phone sets --cb-toast-h, and the drawer ends above it)
    maxHeight: `calc(${b.height}px - var(--cb-toast-h, 0px) / ${scale || 1})`, boxSizing: 'border-box', zIndex: 4,
    transform: `scale(${scale})`, transformOrigin: 'top right', display: visible ? 'flex' : 'none', flexDirection: 'column', minHeight: 0,
    background: tv.color('panel'), border: `1px solid ${T.color.line}`, borderRadius: tv.radius('panel'), boxShadow: tv.shadow(2),
    color: tv.color('text'), fontFamily: tv.font('family'), fontSize: tv.font('sm'), padding: `${T.space[2]}px ${T.space[3]}px`,
  };
}

const typing = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

/** A decision card, the recap or a day card is up: a modal that wants the whole screen (the Walk, Fly and Tour cameras step back for it). */
export function blockingUp(): boolean {
  const g = useGameStore.getState();
  return feltCardPending(g.game) || !!(g.game.gate.pending || g.game.gate.card || g.game.gate.aftermath) || g.dayCard !== null || useFeelStore.getState().recap !== null;
}

/** What is up right now, as the Esc stack reads it (ui/hud/escStack.ts). */
export function escSnapshot(): EscSnapshot {
  const g = useGameStore.getState(), w = useWorldStore.getState(), ds = useDrawerStore.getState();
  const blocking = blockingUp();
  const welcome = g.welcome && !blocking && !g.setupOpen;
  return {
    tool: !!g.tool || g.planOpen,
    overlay: blocking || welcome,
    window: w.boardOpen || g.shopOpen || g.setupOpen || g.scheduleOpen || !!document.querySelector(ESC_WINDOW_SELECTOR),
    camera: w.cameraMode !== 'diorama',
    view: w.viewOpen,
    drawer: ds.open !== null,
  };
}

/**
 * Hotkeys while layout A is on: a panel letter toggles that drawer (B P F S T L D O Y N G; N the Compound board, G its Log page), M the Shop & money,
 * Space pauses and plays, Tab brings the last drawer back, Esc closes the top layer of the Esc stack (one press, one thing). Letters only work in the
 * Diorama camera and not while a tool is armed or a window is up (the Walk / Fly camera uses WASD; placing uses R and S).
 */
export function useDrawerKeys(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const busy = () => { const g = useGameStore.getState(); return !!g.tool || g.shopOpen || g.setupOpen; };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const w = useWorldStore.getState(), ds = useDrawerStore.getState();
      if (e.code === 'Escape') {
        const top = escTop(escSnapshot());
        rememberEscTop(e, top);
        if (top === 'drawer') { ds.close(); (document.activeElement as HTMLElement | null)?.blur?.(); }   // (and drop the focus ring left on the bar button that opened it)
        else if (top === 'view') w.setViewOpen(false);
        else if (top === 'overlay' && useGameStore.getState().welcome) useGameStore.getState().setWelcome(false);
        else if (top === 'overlay' && ds.open && useGameStore.getState().game.gate.pending) ds.close();   // (a decision at the gate never closes on Esc: the drawer docked beside it does, or the key would do nothing)
        return;   // every other layer closes itself, and nothing underneath it closes on this press
      }
      if (!e.repeat && e.code === 'F1' && !busy() && !blockingUp()) { e.preventDefault(); ds.toggle('guide'); return; }   // F1 opens the Field Guide
      if (!e.repeat && e.code === 'Slash' && e.shiftKey && !blockingUp()) { e.preventDefault(); ds.setKeys(!ds.keys); return; }   // ? is the key cheat sheet (the help key a stranger tries first; it links to the Field Guide)
      if (e.repeat || e.shiftKey || w.cameraMode !== 'diorama' || busy()) return;
      if (e.code === 'Tab') {
        const t = e.target as HTMLElement | null;
        if (t && t !== document.body && t.tagName !== 'CANVAS') return;   // Tab keeps moving focus anywhere else
        e.preventDefault(); ds.reopen(); return;
      }
      if (e.code === 'Space') {   // pause and play (not while a button has focus: Space presses it; not while a decision card is up)
        const t = e.target as HTMLElement | null;
        if ((t && t !== document.body && t.tagName !== 'CANVAS') || blockingUp()) return;
        const gs = useGameStore.getState();
        e.preventDefault(); gs.setSpeed(gs.game.clock.speed > 0 ? 0 : 1); return;
      }
      if (/^Digit[1-4]$/.test(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) {   // 1 to 4 set the clock to 1x to 4x (the speed bar's own buttons)
        const t = e.target as HTMLElement | null;
        if ((t && t !== document.body && t.tagName !== 'CANVAS') || blockingUp()) return;
        e.preventDefault(); useGameStore.getState().setSpeed(Number(e.code.slice(5)) as 1 | 2 | 3 | 4); return;
      }
      if (e.code === 'KeyM') {   // the Shop lives in the action bar, not in a drawer
        if (escTop(escSnapshot()) === 'overlay') return;
        e.preventDefault();
        useGameStore.getState().openShop(!useGameStore.getState().shopOpen);
        return;
      }
      const id = drawerForCode(e.code);
      if (id) { if (id === 'board' && escTop(escSnapshot()) === 'overlay') return; e.preventDefault(); ds.toggle(id); }
    };
    window.addEventListener('keydown', onKey, true);   // capture: read the state before Esc closes anything else
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);
}

/** Window size, kept current. */
export function useWindowSize(): { vw: number; vh: number } {
  const read = () => ({ vw: typeof window === 'undefined' ? 1512 : window.innerWidth, vh: typeof window === 'undefined' ? 860 : window.innerHeight });
  const [s, setS] = useState(read);
  useEffect(() => { const f = () => setS(o => { const n = read(); return n.vw === o.vw && n.vh === o.vh ? o : n; }); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  return s;
}

/**
 * Bottom offset (screen px) for a hint or card that sits at the bottom of the screen: its Classic value, or, in layout A, high
 * enough to clear the action bar (and the news ticker when it is up). Classic is untouched.
 */
export function useHintBottom(classic: number): number {
  const layout = useWorldStore(w => w.layout), scale = useWorldStore(w => w.uiScale);
  // (layout A has no bottom strip: breaking news is a banner under the top bar)
  return layout === 'a' ? Math.max(classic, hintBottom(scale, false)) : classic;
}

/** Style that docks a centered decision card beside the open drawer instead of over it (nothing when no drawer is open). */
export function useCardDock(): CSSProperties {
  const open = useDrawerStore(s => s.open !== null), scale = useWorldStore(w => w.uiScale), { vw } = useWindowSize();
  const d = cardDock(vw, scale, open);
  return d ? { left: d.left, maxWidth: d.maxWidth } : {};
}
