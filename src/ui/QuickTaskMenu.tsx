/**
 * The quick task menu: one person, one list of tasks, two clicks (open, pick). Each line says what the task needs and what it would
 * take them off; the last choice and the three most used come first (ui/quickTask.ts). It is the "pinned task" of the roster
 * (sim/daily.ts setFocus), so the planner puts them on it first and the roster keeps working around them.
 * Used in the Family row (in the flow, so it never covers a drawer) and over a person clicked in the world.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { useQuickTaskStore } from '../store/quickTaskStore';
import { DUTY, setFocus } from '../sim/daily';
import { pinnedDuty } from '../sim/temperament';
import { DIM, LINE, TONE } from './hud/style';
import { quickOptions } from './quickTask';

/** The list itself. `onClose` runs on Esc and after a pick; focus lands on the first line so the keyboard works at once. */
export function QuickTaskList({ pid, onClose, compact = false, maxH }: { pid: string; onClose: () => void; compact?: boolean; maxH?: number }) {
  const game = useGameStore(s => s.game), g = useGameStore();
  const prefs = useQuickTaskStore(s => s.prefs), note = useQuickTaskStore(s => s.note);
  const opts = useMemo(() => quickOptions(game, pid, prefs), [game, pid, prefs]);
  const ref = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const SHOWN = 6;
  const shown = all ? opts : opts.slice(0, SHOWN);
  const p = game.people.find(x => x.id === pid);
  const pinned = pinnedDuty(game, pid);
  useEffect(() => { ref.current?.querySelector<HTMLButtonElement>('button[role="menuitem"]')?.focus(); }, [pid]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  if (!p) return null;
  const items = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]') ?? [])];
  const onKey = (e: React.KeyboardEvent) => {
    const list = items(), at = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); list[(at + 1) % list.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); list[(at - 1 + list.length) % list.length]?.focus(); }
    else if (/^[1-9]$/.test(e.key)) { const b = list[Number(e.key) - 1]; if (b) { e.preventDefault(); b.click(); } }
  };
  const pick = (duty: keyof typeof DUTY) => {
    const why = g.daily(d => setFocus(d, pid, duty));
    if (why) { setMsg(why); return; }
    note(pid, duty);
    onClose();
  };
  return <div ref={ref} role="menu" aria-label={`Give ${p.first} a task`} data-testid="quick-task-menu" data-pid={pid} onKeyDown={onKey}
    style={{ background: 'rgba(20,22,18,0.97)', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 8, padding: 6, fontSize: 12, width: compact ? 300 : undefined, maxHeight: compact ? maxH : undefined, overflowY: compact ? 'auto' : undefined, boxSizing: 'border-box', boxShadow: '0 4px 16px rgba(0,0,0,0.5)' }}>
    <div style={{ color: DIM, padding: '0 2px 3px' }}>Give {p.first} a task <span style={{ opacity: 0.8 }}>(1-9 or arrows, Enter, Esc closes)</span></div>
    {opts.length === 0 && <div style={{ color: DIM }}>{p.first} cannot take a task now.</div>}
    {shown.map((o, i) => <button key={o.duty} type="button" role="menuitem" data-duty={o.duty} data-tag={o.tag ?? ''} onClick={() => pick(o.duty)} title={o.hint}
      style={{ all: 'unset', boxSizing: 'border-box', display: 'block', width: '100%', cursor: 'pointer', padding: '3px 5px', borderRadius: 5, borderTop: i && o.tag !== shown[i - 1].tag && (o.tag === null || shown[i - 1].tag === 'top') ? `1px solid ${LINE}` : undefined, background: o.current ? 'rgba(216,201,160,0.16)' : undefined, opacity: o.work ? 1 : 0.72 }}
      onFocus={e => { e.currentTarget.style.outline = '2px solid #d8c9a0'; }} onBlur={e => { e.currentTarget.style.outline = 'none'; }}>
      <span style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
        <span style={{ color: DIM, width: 10 }}>{i < 9 ? i + 1 : ''}</span>
        <span style={{ width: 8, height: 8, borderRadius: 4, background: DUTY[o.duty].color, flex: 'none', alignSelf: 'center' }} />
        <b style={{ fontWeight: 600 }}>{o.name}</b>
        {o.tag === 'last' && <span style={{ color: TONE.good }}>last choice</span>}
        {o.tag === 'top' && <span style={{ color: DIM }}>most used</span>}
        {o.current && <span style={{ color: '#d8c9a0', marginLeft: 'auto' }}>now</span>}
      </span>
      <span style={{ display: 'block', color: DIM, paddingLeft: 30 }}>
        {o.needs}{o.skill ? ` · ${o.skill}` : ''}{o.others > 0 ? ` · ${o.others} other${o.others === 1 ? '' : 's'} on it` : ''}
      </span>
      {o.takesOff && <span style={{ display: 'block', color: TONE.warn, paddingLeft: 30 }}>Instead of: {o.takesOff}</span>}
    </button>)}
    {opts.length > SHOWN && <button type="button" data-testid="quick-task-more" onClick={() => setAll(!all)} style={{ all: 'unset', cursor: 'pointer', display: 'block', padding: '3px 5px', color: '#d8c9a0', textDecoration: 'underline' }}
      onFocus={e => { e.currentTarget.style.outline = '2px solid #d8c9a0'; }} onBlur={e => { e.currentTarget.style.outline = 'none'; }}>{all ? 'Fewer tasks' : `More tasks (${opts.length - SHOWN})`}</button>}
    {pinned && <button type="button" role="menuitem" data-duty="none" onClick={() => { g.daily(d => setFocus(d, pid, null)); onClose(); }} style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%', boxSizing: 'border-box', padding: '4px 5px', borderTop: `1px solid ${LINE}`, color: DIM }}
      onFocus={e => { e.currentTarget.style.outline = '2px solid #d8c9a0'; }} onBlur={e => { e.currentTarget.style.outline = 'none'; }}>Back to the planner (unpin)</button>}
    {msg && <div style={{ color: TONE.warn, padding: '2px 5px' }}>{msg}</div>}
  </div>;
}

/** The small "Task" button for a Family row and the menu it opens under it. */
export function RowTaskButton({ pid, name }: { pid: string; name: string }) {
  const [open, setOpen] = useState(false);
  const game = useGameStore(s => s.game);
  const pinned = pinnedDuty(game, pid);
  const btnRef = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); btnRef.current?.focus(); };
  return <>
    <button ref={btnRef} type="button" aria-haspopup="menu" aria-expanded={open} data-testid={`task-btn-${pid}`} onClick={() => setOpen(!open)}
      title={`Give ${name} a task: pin them to a job the planner puts them on first`}
      style={{ flex: 'none', cursor: 'pointer', background: open || pinned ? '#d8c9a0' : '#3a3d34', color: open || pinned ? '#1c1d18' : '#eee', border: 0, borderRadius: 5, padding: '1px 6px', fontSize: 12, maxWidth: 74, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
      {pinned ? DUTY[pinned as keyof typeof DUTY].name : 'Task'}
    </button>
    {open && <div style={{ flexBasis: '100%', width: '100%', paddingTop: 3 }}><QuickTaskList pid={pid} onClose={close} /></div>}
  </>;
}

/** Where the world menu goes: beside the click, kept between the two drawers and inside the window (read at render; the menu scrolls inside the space left above the bottom bar). */
function placeWorld(x: number, y: number): { left: number; top: number; maxH: number } {
  const W = 300, H = 420;
  if (typeof document === 'undefined') return { left: x + 14, top: y + 14, maxH: H };
  const lr = document.querySelector('[data-drawer="left"]')?.getBoundingClientRect(), rr = document.querySelector('[data-drawer="right"]')?.getBoundingClientRect();
  const minX = Math.max(8, lr && lr.width > 0 ? lr.right + 8 : 8), maxX = Math.min(window.innerWidth - 8, rr && rr.width > 0 ? rr.left - 8 : window.innerWidth - 8) - W;
  const top = Math.max(52, Math.min(y + 14, window.innerHeight - H - 88));
  return { left: Math.max(minX, Math.min(x + 14, maxX)), top, maxH: Math.max(160, window.innerHeight - top - 88) };
}

/** The menu over a person clicked in the world: kept between the two drawers and inside the window. */
export function WorldQuickTask() {
  const w = useQuickTaskStore(s => s.world), close = useQuickTaskStore(s => s.closeWorld);
  const ref = useRef<HTMLDivElement>(null);
  const pos = w ? placeWorld(w.x, w.y) : null;
  useEffect(() => {
    if (!w) return;
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    // a click on the canvas that picks someone else reopens at once, so close only for a plain click elsewhere
    window.addEventListener('pointerdown', down);
    return () => window.removeEventListener('pointerdown', down);
  }, [w, close]);
  if (!w) return null;
  return <div ref={ref} data-testid="quick-task-world" style={{ position: 'fixed', left: pos?.left, top: pos?.top, zIndex: 40 }}>
    <QuickTaskList pid={w.pid} onClose={close} compact maxH={pos?.maxH} />
  </div>;
}
