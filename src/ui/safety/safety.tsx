/**
 * The safety net: a top-level error boundary with a recover screen (export the game, reload), a notice
 * when WebGL is missing or lost, and a banner when the autosave cannot be written. Plain inline styles
 * so it still draws when the rest of the UI is what broke.
 */
import { Component, useEffect, useState, type ReactNode } from 'react';
import { exportCurrentGame, exportStoredGame } from './safetyUtil';
import { onSaveFailed, onSaved } from '../../sim/save/saveSystem';
import { recentErrors } from './globalErrors';

const wrap: React.CSSProperties = { position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(14,14,16,0.96)', color: '#eee', font: '15px/1.5 system-ui, sans-serif' };
const card: React.CSSProperties = { maxWidth: 520, padding: '28px 32px', background: '#1d1d21', border: '1px solid #3a3a42', borderRadius: 10 };
const btn: React.CSSProperties = { fontFamily: 'inherit', fontSize: 'inherit', padding: '8px 16px', borderRadius: 6, border: '1px solid #6b6b78', background: '#2c2c33', color: '#eee', cursor: 'pointer', marginRight: 10 };
const primary: React.CSSProperties = { ...btn, background: '#e8d48a', color: '#1a1a1a', borderColor: '#e8d48a', fontWeight: 600 };

function Recover({ title, body, error, stored, children }: { title: string; body: string; error?: string; /** Export the saved autosave, not the live game (the live one may be a fresh default). */ stored?: boolean; children?: ReactNode }) {
  const [exp, setExp] = useState<boolean | null>(null);
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="cb-rec-t" style={wrap}>
      <div style={card}>
        <h1 id="cb-rec-t" style={{ margin: '0 0 8px', fontSize: 22 }}>{title}</h1>
        <p style={{ margin: '0 0 16px', color: '#cfcfd6' }}>{body}</p>
        <div>
          <button autoFocus style={primary} onClick={() => location.reload()}>Reload the game</button>
          <button style={btn} onClick={() => { if (stored) void exportStoredGame().then(setExp); else setExp(exportCurrentGame()); }}>Export my game</button>
          {children}
        </div>
        {exp === true && <p style={{ margin: '12px 0 0', color: '#9fd49f' }}>Saved a copy to your downloads.</p>}
        {exp === false && <p style={{ margin: '12px 0 0', color: '#e8a0a0' }}>{stored ? 'No saved game was found in this browser yet.' : 'Could not export the game this way. Reloading keeps your last autosave.'}</p>}
        {error && <details style={{ marginTop: 14, color: '#a8a8b2', fontSize: 13 }}><summary>Details</summary><pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{error}</pre></details>}
      </div>
    </div>
  );
}

/** Dev only (`?qa=crash`): throws on render so the recover screen can be framed. Never in a production build. */
function QaBoom(): ReactNode { throw new Error('QA: a test crash to show the recover screen'); }

interface BState { error: Error | null }
export class ErrorBoundary extends Component<{ children: ReactNode }, BState> {
  state: BState = { error: null };
  static getDerivedStateFromError(error: Error): BState { return { error }; }
  componentDidCatch(error: Error, info: { componentStack?: string | null }) { console.error('[cb] render error:', error, info.componentStack); }
  render() {
    if (!this.state.error) return <>{this.props.children}{import.meta.env.DEV && /[?&]qa=crash\b/.test(location.search) && <QaBoom />}</>;
    const last = recentErrors().slice(-3).map(e => e.message).join('\n');
    return (
      <Recover title="Something went wrong" body="The game hit an unexpected error. Your last autosave is safe. You can reload to pick up where it left off, or export the game as a file first."
        error={[this.state.error.message, last].filter(Boolean).join('\n')}>
        <button style={btn} onClick={() => this.setState({ error: null })}>Try to continue</button>
      </Recover>
    );
  }
}

/** Shown instead of the world when the browser has no WebGL. */
export function NoWebGL() {
  return <Recover title="This game needs WebGL" body="Your browser could not start 3D graphics. Turn on hardware acceleration in the browser settings, update your graphics driver or try a current Chrome, Edge, Firefox or Safari. Your saved game is untouched." stored />;
}

/** The graphics context was lost (a driver reset or too many busy tabs): say so, offer a reload. */
export function ContextLost({ onWait }: { onWait?: () => void } = {}) {
  useEffect(() => {
    if (!onWait) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onWait(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onWait]);
  return <Recover title="The graphics were interrupted" body="The browser took the 3D graphics away (a driver reset or too many busy tabs). It may come back by itself; if the view stays blank, reload. Your game is saved.">
    {onWait && <button style={btn} onClick={onWait}>Wait a bit (Esc)</button>}
  </Recover>;
}

/** A thin bar when autosave cannot write: storage full, blocked or missing. Clears at the next good save. */
export function SaveFailBanner() {
  const [why, setWhy] = useState<string | null>(null);
  useEffect(() => {
    const a = onSaveFailed((_s, r) => setWhy(r));
    const b = onSaved(() => setWhy(null));
    return () => { a(); b(); };
  }, []);
  if (!why) return null;
  const text = why === 'full' ? 'Your browser has no room left to save.' : why === 'blocked' ? 'Your browser is blocking saves (a private window?).' : 'The autosave could not be written.';
  // a pill under the top bar (never over its clock and speed buttons), nudged right so it clears the left-hand card
  return (
    <div role="alert" style={{ position: 'fixed', top: 64, left: 'calc(50% + 40px)', transform: 'translateX(-50%)', zIndex: 900, maxWidth: 'calc(100vw - 400px)', whiteSpace: 'nowrap', boxSizing: 'border-box', padding: '6px 8px 6px 16px', borderRadius: 8, background: '#7a2e2e', color: '#fff', font: '14px system-ui, sans-serif', display: 'flex', alignItems: 'center', gap: 10, boxShadow: '0 4px 16px rgba(0,0,0,0.4)' }}>
      <span>{text} Export a copy so nothing is lost.</span>
      <button style={{ ...btn, padding: '3px 12px', marginRight: 0, whiteSpace: 'nowrap' }} onClick={() => exportCurrentGame()}>Export my game</button>
    </div>
  );
}
