/**
 * Trade ledger card (Outside, Neighbors; docs/depth/trade.md): how the neighbors see the family, what events are moving prices,
 * the rumors going round and how far each source can be trusted, and who can be hired. Standard difficulty only.
 */
import type { CSSProperties } from 'react';
import { useGameStore } from '../store/gameStore';
import { Group, Hint } from './hud/common';
import { cardOf, hire } from '../sim/tradeDepth';

const DIM = 'rgba(238,238,238,0.72)';
const btn: CSSProperties = { padding: '4px 9px', borderRadius: 6, border: 0, cursor: 'pointer', background: '#3a3d34', color: '#eee', fontSize: 12.5 };
const row: CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', padding: '2px 0', fontSize: 12 };
const sub: CSSProperties = { margin: '6px 0 2px', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, opacity: 0.65, fontWeight: 600 };

export function TradeLedger() {
  const g = useGameStore();
  const c = cardOf(g.game);
  if (!c) return null;
  const hot = c.moving.filter(m => !m.coming).length;
  return <Group id="trade-ledger" title="Trade ledger" extra={`${c.standing.tier}, ${c.standing.score}${hot ? ` · ${hot} prices up` : ''}`} defaultOpen={false}>
    <Hint more="Standing is the mean goodwill of the households at home, plus favors owed to you less what you owe, less a penalty for each household with a grudge. At Known (30) or better you can hire a household's trade, and rumors get a little truer.">How the neighbors see you decides whom you can hire.</Hint>
    <div style={sub}>Prices moving</div>
    {!c.moving.length && <div style={{ ...row, color: DIM }}>Nothing out of the ordinary.</div>}
    {c.moving.map((m, i) => <div key={i} style={row} title={m.why}>
      <span style={{ color: DIM }}>{m.good}</span><span>{m.coming ? 'coming' : `+${m.pct}%`} · {m.days} days · {m.why}</span>
    </div>)}
    <div style={sub}>Word going round</div>
    {!c.rumors.length && <div style={{ ...row, color: DIM }}>No word yet.</div>}
    {c.rumors.map((r, i) => <div key={i} style={row}>
      <span style={{ color: DIM }}>{r.source}: {r.text}</span><span>{r.state === 'right' ? 'proved right' : r.state === 'wrong' ? 'proved wrong' : 'not yet known'}</span>
    </div>)}
    <div style={sub}>Neighbors</div>
    {c.households.map(h => <div key={h.nid} style={{ padding: '2px 0' }}>
      <div style={row}><span>{h.who} <span style={{ color: DIM }}>({h.role})</span></span><span style={{ color: DIM }}>{h.record ? `rumors ${h.record}` : 'no rumors checked'}</span></div>
      {h.can.map(x => <div key={x.id} style={row}>
        <span style={{ color: DIM }}>{x.label}</span>
        <button style={{ ...btn, opacity: x.why ? 0.4 : 1 }} title={x.why ?? 'Hire them.'} onClick={() => { const w = g.money(d => { const r = hire(d, h.nid, x.id); return r.includes(' Paid ') ? null : r; }); if (w) alert(w); }}>Hire</button>
      </div>)}
    </div>)}
    {(c.tally.lessons > 0 || c.tally.mends > 0) && <Hint more="A source's record is how many of its rumors proved right. A rumor is checked about ten days after it is told. Believe the ones with a good record.">{c.tally.lessons} lessons and {c.tally.mends} mendings so far.</Hint>}
  </Group>;
}
