/** Shared HUD pieces: panel styling, sections, rows, notes, tabs, folding groups and build items. */
import { useState, type ReactNode } from 'react';
import { DIM, FS, LINE, TONE, btn, h3, miniBtn, type Tone } from './style';
import { useFlash } from '../feel/flash';



export function Section({ title, children, flashKey }: { title: string; children: ReactNode; flashKey?: string }) {
  const flash = useFlash(flashKey);
  return <div data-flash={flash} style={{ marginBottom: 10 }}><div style={h3}>{title}</div>{children}</div>;
}


/** A label on the left, its value on the right. */
export function Row({ label, value, tone, title }: { label: ReactNode; value: ReactNode; tone?: Tone; title?: string }) {
  return <div title={title} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '2px 0' }}>
    <span style={{ color: DIM }}>{label}</span>
    <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: tone ? TONE[tone] : undefined }}>{value}</span>
  </div>;
}

/** A note line (a warning or a hint), colored by tone. */
/** Plain notes read at 0.86 (a step over the DIM labels): they carry advice the player needs, not captions. */
const NOTE_INK = 'rgba(238,238,238,0.86)';
export function Note({ tone, children }: { tone?: Tone; children: ReactNode }) {
  return <div style={{ fontSize: 12, lineHeight: 1.35, margin: '3px 0', color: tone ? TONE[tone] : NOTE_INK }}>{children}</div>;
}

/** Tabs across the top of a panel (one row: the labels shrink to fit); a dot marks a tab that wants attention, a blue dot one that has just appeared, and a tab the player just touched glows briefly. */
export function Tabs<T extends string>({ tabs, value, set }: { tabs: Array<[T, string, Tone?, boolean?]>; value: T; set: (t: T) => void }) {
  return <div style={{ display: 'flex', gap: 0, borderBottom: `1px solid ${LINE}`, margin: '-2px -4px 8px' }}>
    {tabs.map(([id, label, alert, fresh]) => <TabButton key={id} id={id} label={label} alert={alert} fresh={fresh} on={value === id} set={() => set(id)} />)}
  </div>;
}

function TabButton({ id, label, alert, fresh, on, set }: { id: string; label: string; alert?: Tone; fresh?: boolean; on: boolean; set: () => void }) {
  const flash = useFlash(`tab:${id}`);
  return <button onClick={set} data-flash={flash} data-tab={id} style={{ flex: '1 1 auto', padding: '5px 3px', border: 0, borderBottom: `2px solid ${on ? '#d8c9a0' : 'transparent'}`, background: 'transparent', color: on ? '#fff' : DIM, cursor: 'pointer', fontSize: 12, fontWeight: on ? 600 : 400, whiteSpace: 'nowrap' }}>
    {label}{alert && <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: 3, background: TONE[alert], marginLeft: 3, verticalAlign: 'middle' }} />}
    {fresh && <span data-testid={`new-${id}`} title="New: this just became useful" aria-label="new" style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 4, background: '#6fb7ff', marginLeft: 3, verticalAlign: 'middle', boxShadow: '0 0 0 2px rgba(111,183,255,0.3)' }} />}
  </button>;
}

/** A group of build items that folds away (remembered per browser). */
export function Group({ id, title, extra, extraWhenOpen = true, defaultOpen = true, children }: { id: string; title: string; extra?: string; /** False: the summary shows only while the group is folded (an open group already shows what the summary says). */ extraWhenOpen?: boolean; /** Advanced groups start folded. */ defaultOpen?: boolean; children: ReactNode }) {
  const key = `cb.fold.${id}`;
  const [open, setOpen] = useState(() => { try { const v = localStorage.getItem(key); return v === null ? defaultOpen : v !== '0'; } catch { return defaultOpen; } });
  const toggle = () => { setOpen(!open); try { localStorage.setItem(key, open ? '0' : '1'); } catch { /* storage blocked */ } };
  return <div style={{ marginBottom: 4 }}>
    <button onClick={toggle} style={{ ...h3, display: 'flex', width: '100%', justifyContent: 'space-between', background: 'transparent', border: 0, color: '#eee', cursor: 'pointer', padding: '5px 2px', margin: 0 }}>
      <span style={{ flex: 'none' }}>{open ? '▾' : '▸'} {title}</span>{extra && (extraWhenOpen || !open) && <span title={extra} style={{ textTransform: 'none', letterSpacing: 0, fontSize: FS.fine, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginLeft: 8 }}>{extra}</span>}
    </button>
    {open && <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{children}</div>}
  </div>;
}

/**
 * One thing to build: the name and cost on a line, the time and notes under it.
 * `off` greys it out and says why; `next` marks the sensible next step (gold edge and a note).
 */
export function Item({ name, cost, sub, on, off, next, title, click, flashKey }: { /** Lit briefly after a purchase (store/feelStore.ts). */ flashKey?: string; name: string; cost: string; sub?: string; on: boolean; off?: string | null; next?: string | null; title?: string; click: () => void }) {
  const flash = useFlash(flashKey);
  return <button disabled={!!off} data-flash={flash} title={off ?? title} onClick={click} style={{ textAlign: 'left', padding: '5px 8px', borderRadius: 6, border: next && !on ? '1px solid #d8c9a0' : '1px solid transparent', cursor: off ? 'not-allowed' : 'pointer', background: on ? '#d8c9a0' : next ? 'rgba(216,201,160,0.14)' : 'rgba(255,255,255,0.05)', color: on ? '#1c1d18' : '#eee' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, opacity: off ? 0.4 : 1 }}><span>{name}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{cost}</span></div>
    {off ? <div style={{ fontSize: 12, color: '#e8b070' }}>{off}</div>
      : <>
        {sub && <div style={{ fontSize: 12, opacity: 0.65 }}>{sub}</div>}
        {next && !on && <div style={{ fontSize: 12, color: '#d8c9a0', fontWeight: 600 }}>▸ {next}</div>}
      </>}
  </button>;
}


/** A one-line note with its detail one tap away: the "more" pattern for explanations (the line stays, the paragraph hides). */
export function Hint({ children, more, tone }: { children: ReactNode; more: ReactNode; tone?: Tone }) {
  const [open, setOpen] = useState(false);
  return <div style={{ fontSize: FS.small, lineHeight: 1.35, margin: '3px 0', color: tone ? TONE[tone] : DIM }}>
    <span>{children}</span>{' '}
    <button onClick={() => setOpen(!open)} title={open ? 'Hide the details' : 'Show the details'} style={{ background: 'transparent', border: 0, padding: 0, color: '#d8c9a0', cursor: 'pointer', fontSize: FS.small }}>{open ? 'less' : 'more'}</button>
    {open && <div style={{ marginTop: 2, color: DIM }}>{more}</div>}
  </div>;
}

/** Text held to two lines; the whole text is the tooltip and a click opens it. */
export function Clamp({ children, text, full, lines = 2 }: { children: ReactNode; /** Lines shown before it is cut (tap to read the rest). */ lines?: number; /** The full text, for the tooltip. */ text?: string; /** Never cut it off (a stuck-work card must be read whole). */ full?: boolean }) {
  const [open0, setOpen] = useState(false), open = open0 || !!full;
  return <div title={open ? undefined : text} onClick={() => setOpen(!open0)} style={{ color: DIM, fontSize: FS.small, lineHeight: 1.35, cursor: full ? 'default' : 'pointer', ...(open ? {} : { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>{children}</div>;
}

/** A checklist line: a green tick or an open dot, a short label, one line of status, and one button when something is left to do. */
export function Tick({ done, label, line, act, title }: { done: boolean; label: string; line: string; act?: { label: string; run: () => void; off?: string | null }; title?: string }) {
  return <div title={title} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0' }}>
    <span aria-label={done ? 'done' : 'to do'} style={{ width: 14, textAlign: 'center', color: done ? TONE.good : DIM, fontWeight: 700 }}>{done ? '✓' : '○'}</span>
    <span style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}><b style={{ opacity: done ? 0.7 : 1 }}>{label}</b> <span style={{ color: done ? DIM : '#ddd', fontSize: FS.small }}>{line}</span></span>
    {!done && act && <button style={{ ...btn(true), ...miniBtn, whiteSpace: 'normal', textAlign: 'left', maxWidth: '55%', lineHeight: 1.2 }} disabled={!!act.off} title={act.off ?? act.label} onClick={act.run}>{act.label}</button>}
  </div>;
}
