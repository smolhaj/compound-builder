/** What is wearing out, the yearly choice, and who carries the place in ten years (sim/aging.ts). Shown in the Board's status page. */
import { useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { agingOn, wearingOut, carryLine, carriers, heirOf, type AgeItem } from '../sim/aging';
import { Group } from './hud/common';
import { DIM, FS, LINE, TONE, btn, miniBtn } from './hud/style';

const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

function Row({ it, act }: { it: AgeItem; act: (id: string, j: 'patch' | 'replace') => void }) {
  const color = it.down ? TONE.bad : it.state === 'tired' ? TONE.warn : DIM;
  return <div style={{ padding: '4px 0', borderBottom: `1px solid ${LINE}` }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
      <b style={{ textTransform: 'capitalize' }}>{it.name}</b>
      <span style={{ color }}>{it.down ? 'failed' : it.state === 'tired' ? `tired, ${it.risk}% fails this year` : `worn, ${Math.max(1, Math.round(it.yearsLeft))} yr left`}</span>
    </div>
    <div style={{ height: 4, background: LINE, borderRadius: 2, margin: '3px 0' }}><div style={{ height: 4, width: `${Math.min(100, Math.round(it.wear * 100))}%`, background: color, borderRadius: 2 }} /></div>
    {!it.down && <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: FS.fine }}>
      <button style={{ ...btn(), ...miniBtn }} onClick={() => act(it.id, 'patch')}>Patch {usd(it.jobs.patch.usd)}</button>
      <button style={{ ...btn(), ...miniBtn }} onClick={() => act(it.id, 'replace')}>Replace {usd(it.jobs.replace.usd)}</button>
      <span style={{ color: DIM }}>or wait{it.deferred ? ` (put off ${it.deferred}x)` : ''}</span>
    </div>}
  </div>;
}

export function AgingPanel() {
  const g = useGameStore(s => s.game);
  const maintain = useGameStore(s => s.maintainItem);
  const [msg, setMsg] = useState('');
  const act = (id: string, j: 'patch' | 'replace') => setMsg(maintain(id, j) ?? '');
  const items = agingOn(g) ? wearingOut(g) : [];
  const heir = heirOf(g), later = carriers(g).filter(c => c.later);
  return <>
    <Group id="board.aging" title="What is wearing out" extra={items.length ? String(items.length) : undefined} defaultOpen={items.length > 0}>
      {items.length === 0 && <div style={{ fontSize: FS.fine, color: DIM }}>Nothing is near the end of its life yet.</div>}
      {items.map(i => <Row key={i.id} it={i} act={act} />)}
      {msg && <div style={{ fontSize: FS.fine, color: TONE.warn }}>{msg}</div>}
    </Group>
    <Group id="board.heirs" title="Who carries this place in 10 years" defaultOpen={false}>
      <div style={{ fontSize: FS.body }}>{carryLine(g)}</div>
      {heir && <div style={{ fontSize: FS.fine, color: DIM, paddingTop: 2 }}>Heir: {heir.first}, {heir.age}. {later.map(c => `${c.label}: ${c.later!.name} ${c.later!.level}`).join('; ')}</div>}
    </Group>
  </>;
}
