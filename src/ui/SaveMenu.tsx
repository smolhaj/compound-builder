import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { exportVault, importVault } from '../sim/save/photoVault';
import { exportJson } from '../sim/save/migrations';
import { readSaveFile, saveFileName } from '../sim/save/saveFile';
import { saveGame, AUTOSAVE } from '../sim/save/saveSystem';
import { savedAgo } from '../sim/save/saveCadence';
import { saveNow, useSaveStatus } from '../store/saveStatus';
import type { GameState } from '../sim/state';
import { useSaveDialog } from '../store/saveDialogStore';
import { DIM, LINE, TONE, btn, panel } from './hud/style';

/** Top-bar "Save" button: a small menu with Export save / Import save (a one-line message on a bad file, a confirm before replacing). */
export function SaveMenu({ align = 'left', inline = false, onSlots }: { align?: 'left' | 'right'; inline?: boolean; /** Called when the Save / Load window is opened (the host menu puts itself away). */ onSlots?: () => void } = {}) {
  const [open, setOpen] = useState(false);
  const savedAt = useSaveStatus(s => s.savedAt);
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (!open && !inline) return; const t = window.setInterval(() => setNow(Date.now()), 15000); return () => window.clearInterval(t); }, [open, inline, savedAt]);
  const doSave = async () => { setSaving(true); await saveNow(); setSaving(false); setNow(Date.now()); };
  const [warn, setWarn] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<GameState | null>(null);
  const pics = useRef<Record<string, string>>({});
  const file = useRef<HTMLInputElement>(null);
  const close = () => { setOpen(false); setMsg(null); setWarn(null); setIncoming(null); };
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });   // (Esc puts the menu away; the Esc stack counts it as a window)

  const doExport = () => {
    const game = useGameStore.getState().game;
    const url = URL.createObjectURL(new Blob([exportJson(game, exportVault((game.photos ?? []).map(p => p.id)))], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = saveFileName(game); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    close();
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const r = readSaveFile(await f.text(), f.size);
    if (r.ok) { setMsg(null); setWarn(r.warnings[0] ?? null); pics.current = r.photoData; setIncoming(r.state); } else { setIncoming(null); setMsg(r.message); }
  };
  const replace = async () => {
    if (!incoming) return;
    await importVault(pics.current);
    const st = useGameStore.getState();
    st.load(incoming);
    st.openSetup(false);
    void saveGame(AUTOSAVE, incoming);
    close();
  };

  const body = <>
    {incoming ? <>
      <span>Replace this game with the {incoming.lineage.family} save?</span>
      {warn && <span style={{ color: TONE.warn, fontSize: 12 }}>{warn}</span>}
      <span style={{ display: 'flex', gap: 6 }}><button style={btn(true)} onClick={replace}>Replace</button><button style={btn()} onClick={close}>Cancel</button></span>
    </> : <>
      <button style={btn(true)} data-testid="save-now" disabled={saving} onClick={() => void doSave()}>{saving ? 'Saving...' : 'Save now'}</button>
      <span data-testid="saved-ago" role="status" style={{ color: DIM, fontSize: 12 }}>{savedAgo(savedAt, now)}. The game also saves about every minute while it runs.</span>
      <button style={btn()} data-testid="save-slots-open" title="Five named save slots: save, load, rename, delete" onClick={() => { close(); onSlots?.(); useSaveDialog.getState().show('game'); }}>Save / Load slots...</button>
      <span style={{ display: 'flex', gap: 6 }}>
        <button style={{ ...btn(), flex: 1 }} title="Download a save file" onClick={doExport}>Export</button>
        <button style={{ ...btn(), flex: 1 }} title="Load a save file (.json)" onClick={() => file.current?.click()}>Import</button>
      </span>
      {msg && <span style={{ color: TONE.bad, fontSize: 12 }}>{msg}</span>}
    </>}
    <input ref={file} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
  </>;
  /** In a menu: the controls sit in the flow (no second popover to collide with the rows around it). */
  if (inline) return <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{body}</div>;
  return (
    <span style={{ position: 'relative' }}>
      <button style={btn(open)} title="Save now, export or import a save file" onClick={() => open ? close() : setOpen(true)}>Save</button>
      {open && <div data-testid="save-menu-panel" style={{ ...panel, position: 'absolute', top: 'calc(100% + 8px)', [align]: 0, width: 220, display: 'flex', flexDirection: 'column', gap: 6, whiteSpace: 'normal', background: '#141612', border: `1px solid ${LINE}`, zIndex: 5 }}>{body}</div>}
    </span>
  );
}
