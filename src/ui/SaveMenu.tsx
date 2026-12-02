import { useRef, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { exportVault, importVault } from '../sim/save/photoVault';
import { exportJson } from '../sim/save/migrations';
import { readSaveFile, saveFileName } from '../sim/save/saveFile';
import { saveGame, AUTOSAVE } from '../sim/save/saveSystem';
import type { GameState } from '../sim/state';
import { DIM, LINE, TONE, btn, panel } from './hud/style';

/** Top-bar "Save" button: a small menu with Export save / Import save (a one-line message on a bad file, a confirm before replacing). */
export function SaveMenu({ align = 'left' }: { align?: 'left' | 'right' } = {}) {
  const [open, setOpen] = useState(false);
  const [warn, setWarn] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<GameState | null>(null);
  const pics = useRef<Record<string, string>>({});
  const file = useRef<HTMLInputElement>(null);
  const close = () => { setOpen(false); setMsg(null); setWarn(null); setIncoming(null); };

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

  return (
    <span style={{ position: 'relative' }}>
      <button style={btn(open)} title="Export or import a save file" onClick={() => open ? close() : setOpen(true)}>Save</button>
      {open && <div style={{ ...panel, position: 'absolute', top: 'calc(100% + 8px)', [align]: 0, width: 190, display: 'flex', flexDirection: 'column', gap: 6, whiteSpace: 'normal', background: '#141612', border: `1px solid ${LINE}`, zIndex: 5 }}>
        {incoming ? <>
          <span>Replace this game with the {incoming.lineage.family} save?</span>
          {warn && <span style={{ color: TONE.warn, fontSize: 12 }}>{warn}</span>}
          <span style={{ display: 'flex', gap: 6 }}><button style={btn(true)} onClick={replace}>Replace</button><button style={btn()} onClick={close}>Cancel</button></span>
        </> : <>
          <button style={btn()} onClick={doExport}>Export save</button>
          <button style={btn()} onClick={() => file.current?.click()}>Import save</button>
          {msg && <span style={{ color: TONE.bad, fontSize: 12 }}>{msg}</span>}
          {!msg && <span style={{ color: DIM, fontSize: 12 }}>.json file</span>}
        </>}
        <input ref={file} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>}
    </span>
  );
}
