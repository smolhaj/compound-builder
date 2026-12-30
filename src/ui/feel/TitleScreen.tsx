/** The title screen: New game, and Continue when there is a save. The world behind it is paused. Skipped for QA starts (`?seed=`). */
import { useGameStore } from '../../store/gameStore';
import { useFeelStore } from '../../store/feelStore';
import { useWorldStore } from '../../store/worldStore';
import { useSaveDialog } from '../../store/saveDialogStore';
import { continueGame } from './continueGame';
import { useEffect } from 'react';
import * as pieces from '../windowPieces';
import { T, tv } from '../hud/tokens';

const gold = '#d8c9a0';
const big = { padding: '12px 34px', borderRadius: tv.radius('panel'), border: `1px solid ${T.color.line}`, fontSize: 17, fontWeight: T.weight.semi, cursor: 'pointer', minWidth: 240, boxShadow: tv.shadow(2), fontFamily: 'inherit' } as const;
/** Primary (gold) and secondary (raised, with a clear edge so it still reads over snow). */
const primary = { background: gold, color: T.color.onAccent, border: `1px solid ${gold}` } as const;
const secondary = { background: 'rgba(30,32,26,0.92)', color: tv.color('text'), border: `1px solid ${T.color.lineStrong}` } as const;

export function TitleScreen() {
  const open = useFeelStore(s => s.title), hasSave = useFeelStore(s => s.hasSave);
  const setTitle = useFeelStore(s => s.setTitle);
  const hidden = useWorldStore(w => w.hudHidden);
  // (a first-time player goes to the new-game screen next: have it in; with a save it waits for the pointer or the focus on its button)
  useEffect(() => { if (open && !hasSave) void pieces.setup.load(); }, [open, hasSave]);
  if (!open || hidden) return null;
  const warmSetup = () => { void pieces.setup.load(); };
  return <div role="dialog" aria-label="Compound Builder" data-testid="title-screen" style={{ position: 'fixed', inset: 0, zIndex: 40, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, background: 'linear-gradient(180deg, rgba(10,12,9,0.78) 0%, rgba(10,12,9,0.45) 45%, rgba(10,12,9,0.82) 100%)', color: '#eee', textAlign: 'center', padding: 20 }}>
    <div style={{ fontSize: 'clamp(38px, 7vw, 68px)', fontFamily: 'Georgia, "Times New Roman", serif', letterSpacing: 2, color: gold, textShadow: '0 2px 4px rgba(0,0,0,0.6), 0 2px 24px rgba(0,0,0,0.8)' }}>Compound Builder</div>
    <div aria-hidden style={{ width: 120, height: 2, borderRadius: 1, background: `linear-gradient(90deg, transparent, ${gold}, transparent)`, opacity: 0.8 }} />
    <div style={{ fontSize: 16, lineHeight: 1.4, color: tv.color('text'), textShadow: '0 1px 8px rgba(0,0,0,0.8)', maxWidth: 480, marginBottom: 14 }}>Build a home, feed your family and get ready for the day everything changes.</div>
    {hasSave && <button autoFocus style={{ ...big, ...primary }} onClick={continueGame}>Continue</button>}
    <button autoFocus={!hasSave} onPointerEnter={warmSetup} onFocus={warmSetup} style={{ ...big, ...(hasSave ? secondary : primary) }} onClick={() => { setTitle(false); useGameStore.getState().openSetup(true, hasSave); }}>New game</button>
    <button data-testid="title-load" onPointerEnter={() => { void pieces.saves.load(); }} style={{ ...big, ...secondary }} onClick={() => useSaveDialog.getState().show('title')}>Load game</button>
    {hasSave && <div style={{ fontSize: 12.5, opacity: 0.8, maxWidth: 380 }}>Continue picks up your last saved game, paused. Starting a new game keeps your old one until you save over it.</div>}
  </div>;
}
