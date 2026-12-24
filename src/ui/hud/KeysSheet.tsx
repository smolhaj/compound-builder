/**
 * The "?" cheat sheet: every panel key and the handful of other keys on one small card, so a player does not have to open the
 * Field Guide to find them. Panel keys come from the drawer registry (a rebound key cannot leave it wrong). UI only.
 */
import { useEffect } from 'react';
import { useDrawerStore } from '../../store/drawerStore';
import { useWorldStore } from '../../store/worldStore';
import { DRAWERS } from './drawerRegistry';
import { T, tv } from './tokens';

/** Keys that are not panels, as short as they can be said (the Field Guide has the full table). */
const SHEET_KEYS: ReadonlyArray<readonly [string, string]> = [
  ['Space', 'Pause or play the clock'],
  ['1 2 3 4', 'Clock speed 1x to 4x'],
  ['M', 'Shop and money'],
  ['Tab', 'Bring back the last panel'],
  ['Esc', 'Close the top thing that is up'],
  ['V', 'Walls, Cutaway, X-ray'],
  ['U', 'Underground view'],
  ['H', 'Hide or show the panels'],
  ['Arrow keys', 'Pan the view'],
  ['R, S', 'While placing: rotate, drop'],
  ['/', 'Search Build; Esc or a click lets go'],
  ['I or F1', 'The Field Guide'],
  ['?', 'This sheet'],
];

export function KeysSheet() {
  const open = useDrawerStore(d => d.keys), set = useDrawerStore(d => d.setKeys), scale = useWorldStore(w => w.uiScale);
  useEffect(() => {
    if (!open) return;
    // (UX 120: in the capture phase and stopping the press, so one Esc closes the sheet and nothing under it: with the Build drawer open its search box
    // took the Esc first (React stops it there) and closed the drawer, leaving the sheet up until a second press)
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); set(false); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [open, set]);
  if (!open) return null;
  const kbd = { fontFamily: T.font.mono, fontSize: tv.font('sm'), border: `1px solid ${T.color.lineStrong}`, borderRadius: 4, padding: '1px 6px', color: tv.color('text'), background: tv.color('control'), whiteSpace: 'nowrap' as const };
  const row = (k: string, t: string) => <div key={k + t} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 0' }}><kbd style={{ ...kbd, minWidth: 18, textAlign: 'center' }}>{k}</kbd><span>{t}</span></div>;
  return (
    <div data-testid="keys-sheet" role="dialog" aria-label="Keyboard shortcuts" style={{ position: 'fixed', left: '50%', top: '50%', transform: `translate(-50%, -50%) scale(${scale})`, zIndex: 7, width: 560, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box',
      background: tv.color('panelSolid'), border: `1px solid ${T.color.lineStrong}`, borderRadius: tv.radius('panel'), boxShadow: tv.shadow(2), padding: 16, color: tv.color('text'), fontFamily: tv.font('family'), fontSize: tv.font('sm') }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
        <span style={{ fontSize: tv.font('title'), fontWeight: T.weight.semi }}>Keys</span>
        <span style={{ marginLeft: 'auto', color: tv.color('dim') }}>Letters work in the Diorama camera, with no tool armed</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 24 }}>
        <div><div style={{ color: tv.color('dim'), fontSize: tv.font('fine'), textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 4 }}>Panels</div>{DRAWERS.filter(d => d.id !== 'guide').map(d => row(d.key, d.title))}</div>
        <div><div style={{ color: tv.color('dim'), fontSize: tv.font('fine'), textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 4 }}>Everything else</div>{SHEET_KEYS.map(([k, t]) => row(k, t))}</div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" onClick={() => { set(false); useDrawerStore.getState().show('guide'); }} style={{ fontFamily: 'inherit', fontSize: tv.font('sm'), cursor: 'pointer', height: T.size.control.md, padding: '0 12px', borderRadius: tv.radius('control'), border: `1px solid ${T.color.lineStrong}`, background: tv.color('control'), color: tv.color('text') }}>Open the Field Guide</button>
        <button type="button" onClick={() => set(false)} style={{ fontFamily: 'inherit', fontSize: tv.font('sm'), cursor: 'pointer', height: T.size.control.md, padding: '0 12px', borderRadius: tv.radius('control'), border: 0, background: tv.color('accent'), color: tv.color('onAccent'), marginLeft: 'auto' }}>Close (Esc)</button>
      </div>
    </div>
  );
}
