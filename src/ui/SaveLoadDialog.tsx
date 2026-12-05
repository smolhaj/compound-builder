import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { useSaveDialog } from '../store/saveDialogStore';
import { exportVault } from '../sim/save/photoVault';
import { exportJson } from '../sim/save/migrations';
import { readSaveFile, saveFileName } from '../sim/save/saveFile';
import { AUTOSAVE, loadSave } from '../sim/save/saveSystem';
import { deleteSlot, listSlots, loadSlot, peekAutosave, rawSlot, renameSlot, saveSlot } from '../sim/save/slotStore';
import { MAX_SLOT_NAME, defaultSlotName, metaLine, savedAtText, type SlotId, type SlotMeta, type SlotRow } from '../sim/save/slots';
import type { GameState } from '../sim/state';
import { swapInGame } from './saveSlotActions';
import { DIM, LINE, TONE, btn } from './hud/style';

type Pending =
  | { kind: 'save'; id: SlotId; name: string; overwrite: boolean }
  | { kind: 'delete'; id: SlotId; name: string }
  | { kind: 'load'; id: SlotId | 'autosave'; name: string }
  | { kind: 'file'; state: GameState; pics: Record<string, string>; warn: string | null; family: string };

const slotNo = (id: string) => id.slice(5);
function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * The Save / Load window: the autosave and five named slots, each with Load, Save or Overwrite (after a confirm), Rename, Delete (after a
 * confirm) and Export, plus Import from a file. Opened from the menu in game, and from the title screen and the game-over card (where it
 * only loads). Esc is layered: a rename, then a confirm, then the window; one press closes one thing.
 */
export function SaveLoadDialog() {
  const open = useSaveDialog(s => s.open), from = useSaveDialog(s => s.from), hide = useSaveDialog(s => s.hide);
  const [rows, setRows] = useState<SlotRow[] | null>(null);
  const [auto, setAuto] = useState<{ meta: SlotMeta; recovered: boolean } | null>(null);
  const [msg, setMsg] = useState<{ text: string; tone: 'good' | 'warn' | 'bad' } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [renaming, setRenaming] = useState<{ id: SlotId; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const canSave = from === 'game';

  const refresh = useCallback(async () => { setRows(await listSlots()); setAuto(await peekAutosave()); }, []);
  useEffect(() => { if (open) { setMsg(null); setPending(null); setRenaming(null); void refresh(); } }, [open, refresh]);

  // Esc: a rename first, then a confirm, then the window itself
  const layers = useRef({ renaming: false, pending: false });
  layers.current = { renaming: !!renaming, pending: !!pending };
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (layers.current.renaming) setRenaming(null); else if (layers.current.pending) setPending(null); else hide();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, hide]);

  if (!open) return null;
  const here = useGameStore.getState().game;
  const over = !!here.ending && !here.ending.continued;
  const rowOf = (id: SlotId) => rows?.find(r => r.id === id);

  const finishLoad = (state: GameState, savedAt: number | null, pics?: Record<string, string>) => async () => { await swapInGame(state, pics, savedAt); hide(); };

  /** Read and check first; the running game is only replaced by a game that passed. */
  const doLoad = async (id: SlotId | 'autosave', confirmed: boolean) => {
    setBusy(true); setMsg(null);
    try {
      if (id === 'autosave') {
        const got = await loadSave(AUTOSAVE);
        if (!got) { setMsg({ text: 'There is no readable autosave.', tone: 'bad' }); return; }
        if (!confirmed && from === 'game') { setPending({ kind: 'load', id, name: 'the autosave' }); return; }
        await finishLoad(got.state, got.savedAt)();
        return;
      }
      const r = await loadSlot(id);
      if (!r.ok) { setMsg({ text: r.message, tone: 'bad' }); await refresh(); return; }
      if (!confirmed && from === 'game') { const m = rowOf(id); setPending({ kind: 'load', id, name: m?.kind === 'ok' ? m.meta.name : `slot ${slotNo(id)}` }); return; }
      const m0 = rowOf(id); await finishLoad(r.state, m0?.kind === 'ok' ? m0.meta.savedAt : null)();
    } finally { setBusy(false); }
  };

  const doSave = async (p: Extract<Pending, { kind: 'save' }>) => {
    setBusy(true);
    const r = await saveSlot(p.id, useGameStore.getState().game, p.name);
    setBusy(false); setPending(null);
    setMsg(r.ok ? { text: `Saved to slot ${slotNo(p.id)}.`, tone: 'good' } : { text: r.message, tone: 'bad' });
    await refresh();
  };
  const doDelete = async (p: Extract<Pending, { kind: 'delete' }>) => {
    setPending(null);
    setMsg((await deleteSlot(p.id)) ? { text: `Slot ${slotNo(p.id)} is empty.`, tone: 'good' } : { text: 'The slot could not be deleted.', tone: 'bad' });
    await refresh();
  };
  const doRename = async () => {
    if (!renaming) return;
    const r = await renameSlot(renaming.id, renaming.text);
    setRenaming(null);
    setMsg(r.ok ? null : { text: r.message, tone: 'bad' });
    await refresh();
  };
  const doExport = async (id: SlotId, corrupt: boolean) => {
    if (corrupt) { const raw = await rawSlot(id); if (raw) download(JSON.stringify(raw), `compound-builder-slot-${slotNo(id)}-damaged.json`); else setMsg({ text: 'There is nothing in that slot to export.', tone: 'bad' }); return; }
    const r = await loadSlot(id);
    if (!r.ok) { setMsg({ text: r.message, tone: 'bad' }); await refresh(); return; }
    download(exportJson(r.state, exportVault((r.state.photos ?? []).map(p => p.id))), saveFileName(r.state));
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const r = readSaveFile(await f.text(), f.size);
    if (!r.ok) { setMsg({ text: r.message, tone: 'bad' }); return; }
    setMsg(null);
    if (from === 'game') setPending({ kind: 'file', state: r.state, pics: r.photoData, warn: r.warnings[0] ?? null, family: r.state.lineage.family });
    else { setBusy(true); await swapInGame(r.state, r.photoData); setBusy(false); hide(); }
  };

  const confirm = pending && (
    <div data-testid="slots-confirm" role="alertdialog" aria-label="Please confirm" style={{ border: `1px solid ${TONE.warn}`, borderRadius: 8, padding: '10px 12px', margin: '8px 0', display: 'flex', flexDirection: 'column', gap: 8, background: 'rgba(240,192,112,0.08)' }}>
      {pending.kind === 'save' && <>
        <span>{pending.overwrite ? <>Overwrite slot {slotNo(pending.id)} with your game as it is now? What is in the slot is replaced.</> : <>Save your game to slot {slotNo(pending.id)}.</>}</span>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>Name <input data-testid="slots-name" autoFocus value={pending.name} maxLength={MAX_SLOT_NAME} onChange={e => setPending({ ...pending, name: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') void doSave(pending); }} style={{ flex: 1, padding: '3px 6px' }} /></label>
        <span style={{ display: 'flex', gap: 6 }}><button style={btn(true)} data-testid="slots-confirm-yes" disabled={busy} onClick={() => void doSave(pending)}>{pending.overwrite ? 'Overwrite' : 'Save'}</button><button style={btn()} onClick={() => setPending(null)}>Cancel</button></span>
      </>}
      {pending.kind === 'delete' && <>
        <span>Delete "{pending.name}" from slot {slotNo(pending.id)}? This cannot be undone.</span>
        <span style={{ display: 'flex', gap: 6 }}><button style={{ ...btn(true), background: TONE.bad }} data-testid="slots-confirm-yes" onClick={() => void doDelete(pending)}>Delete</button><button style={btn()} autoFocus onClick={() => setPending(null)}>Cancel</button></span>
      </>}
      {pending.kind === 'load' && <>
        <span>Load {pending.name}? The game you are in now is put away: it stays as your autosave's backup copy, but anything since your last save is gone.</span>
        <span style={{ display: 'flex', gap: 6 }}><button style={btn(true)} data-testid="slots-confirm-yes" disabled={busy} onClick={() => void doLoad(pending.id, true)}>Load</button><button style={btn()} onClick={() => setPending(null)}>Cancel</button></span>
      </>}
      {pending.kind === 'file' && <>
        <span>Replace this game with the {pending.family} save from the file?</span>
        {pending.warn && <span style={{ color: TONE.warn, fontSize: 12 }}>{pending.warn}</span>}
        <span style={{ display: 'flex', gap: 6 }}><button style={btn(true)} data-testid="slots-confirm-yes" onClick={() => { setBusy(true); void swapInGame(pending.state, pending.pics).then(() => { setBusy(false); hide(); }); }}>Replace</button><button style={btn()} onClick={() => setPending(null)}>Cancel</button></span>
      </>}
    </div>
  );

  const small = { fontSize: 12, opacity: 0.8 } as const;
  const rowBox = { border: `1px solid ${LINE}`, borderRadius: 8, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6, background: 'rgba(255,255,255,0.03)' } as const;
  const actions = { display: 'flex', flexWrap: 'wrap', gap: 6 } as const;

  const slotRow = (id: SlotId) => {
    const r = rowOf(id);
    const n = slotNo(id);
    return <div key={id} data-testid={`slot-row-${n}`} style={rowBox}>
      {!r && <span style={{ color: DIM }}>Slot {n}: reading...</span>}
      {r?.kind === 'empty' && <>
        <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><b>Slot {n}</b><span style={{ color: DIM, flex: 1 }}>Empty</span>{canSave && !over && <button style={btn(true)} data-testid={`slot-save-${n}`} onClick={() => setPending({ kind: 'save', id, name: defaultSlotName(here), overwrite: false })}>Save here</button>}</span>
      </>}
      {r?.kind === 'ok' && <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
            <b>Slot {n}</b>
            {renaming?.id === id
              ? <input data-testid={`slot-name-${n}`} autoFocus value={renaming.text} maxLength={MAX_SLOT_NAME} onChange={e => setRenaming({ id, text: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') void doRename(); }} style={{ flex: 1, padding: '2px 6px', minWidth: 0 }} />
              : <span data-testid={`slot-title-${n}`} style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.meta.name}</span>}
          </span>
          <span style={small}>{r.meta.date}. {metaLine(r.meta)}</span>
          <span style={{ ...small, color: DIM }}>{savedAtText(r.meta.savedAt)}</span>
        </span>
        <span style={{ ...actions, flex: 'none', width: 290, justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
          <button style={btn(true)} data-testid={`slot-load-${n}`} disabled={busy} onClick={() => void doLoad(id, false)}>Load</button>
          {canSave && !over && <button style={btn()} data-testid={`slot-overwrite-${n}`} onClick={() => setPending({ kind: 'save', id, name: r.meta.name, overwrite: true })}>Overwrite</button>}
          <button style={btn()} data-testid={`slot-rename-${n}`} onMouseDown={e => e.preventDefault()} onClick={() => renaming?.id === id ? void doRename() : setRenaming({ id, text: r.meta.name })}>{renaming?.id === id ? 'Save name' : 'Rename'}</button>
          <button style={btn()} data-testid={`slot-export-${n}`} onClick={() => void doExport(id, false)}>Export</button>
          <button style={btn()} data-testid={`slot-delete-${n}`} onClick={() => setPending({ kind: 'delete', id, name: r.meta.name })}>Delete</button>
        </span>
      </div>}
      {r?.kind === 'corrupt' && <>
        <span style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}><b>Slot {n}</b><span style={{ color: TONE.bad }}>Damaged</span></span>
        <span style={small}>{r.reason} It is kept as it is, so you can still export it. The other slots are fine.</span>
        <span style={actions}>
          <button style={btn()} data-testid={`slot-export-${n}`} onClick={() => void doExport(id, true)}>Export damaged copy</button>
          <button style={btn()} data-testid={`slot-delete-${n}`} onClick={() => setPending({ kind: 'delete', id, name: 'the damaged slot' })}>Delete</button>
          {canSave && !over && <button style={btn()} data-testid={`slot-save-${n}`} onClick={() => setPending({ kind: 'save', id, name: defaultSlotName(here), overwrite: true })}>Save over it</button>}
        </span>
      </>}
    </div>;
  };

  const title = from === 'game' ? 'Save / Load' : 'Load a game';
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(8,10,7,0.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onMouseDown={e => { if (e.target === e.currentTarget) hide(); }}>
      <div data-testid="save-slots-dialog" role="dialog" aria-modal="true" aria-label={title} style={{ width: 640, maxWidth: '100%', maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', background: '#141612', border: `1px solid ${LINE}`, borderRadius: 10, padding: '14px 16px', color: '#eee', fontSize: 13, display: 'flex', flexDirection: 'column', gap: 8, boxShadow: '0 12px 40px rgba(0,0,0,0.6)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 18, fontFamily: 'Georgia, serif', color: '#d8c9a0', flex: 1 }}>{title}</span>
          <button style={btn()} data-testid="slots-import" title="Open a save file you exported earlier (.json)" onClick={() => file.current?.click()}>Import from file</button>
          <button style={btn()} data-testid="slots-close" onClick={hide} aria-label="Close">Close</button>
        </div>
        <span style={{ ...small, color: DIM }}>{canSave ? (over ? 'This run has ended, so only loading is offered.' : 'Five named slots, kept in this browser beside the autosave. The game also saves itself about every minute.') : 'Pick a save to load. Slots are kept in this browser; Import reads a file you exported.'}</span>
        {msg && <div role="status" data-testid="slots-msg" style={{ color: TONE[msg.tone], fontSize: 12.5 }}>{msg.text}</div>}
        {confirm}
        <div data-testid="slot-row-auto" style={rowBox}>
          <span style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}><b>Autosave</b>{!auto && <span style={{ color: DIM }}>{rows ? 'None yet' : 'reading...'}</span>}</span>
          {auto && <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={small}>{auto.meta.date}. {metaLine(auto.meta)}</span>
              <span style={{ ...small, color: DIM }}>{auto.meta.savedAt ? savedAtText(auto.meta.savedAt) : ''}{auto.recovered ? ' (the backup copy: the newest one could not be read)' : ''}</span>
            </span>
            <button style={btn(true)} data-testid="slot-load-auto" disabled={busy} onClick={() => void doLoad('autosave', false)}>Load</button>
          </div>}
        </div>
        {(['slot.1', 'slot.2', 'slot.3', 'slot.4', 'slot.5'] as SlotId[]).map(slotRow)}
        <input ref={file} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
    </div>
  );
}
