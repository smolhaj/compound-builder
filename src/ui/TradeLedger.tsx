/**
 * Trade ledger card (Outside, Neighbors; docs/depth/trade.md): how the neighbors see the family, what events are moving prices,
 * the rumors going round and how far each source can be trusted, and who can be hired. Standard difficulty only.
 */
import { useMemo, useState, type CSSProperties } from 'react';
import { useGameStore } from '../store/gameStore';
import { Group, Hint } from './hud/common';
import { cardOf, depthOn, hire, standingOf } from '../sim/tradeDepth';
import { dayIndex } from '../sim/state';

const DIM = 'rgba(238,238,238,0.72)';
const btn: CSSProperties = { padding: '4px 9px', borderRadius: 6, border: 0, cursor: 'pointer', background: '#3a3d34', color: '#eee', fontSize: 12.5 };
const row: CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', padding: '2px 0', fontSize: 12 };
const sub: CSSProperties = { margin: '6px 0 2px', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, opacity: 0.65, fontWeight: 600 };

/** The card's body: mounted (and so computed) only while the group is open, and cached for the game day. */
function LedgerBody() {
  const g = useGameStore();
  const [msg, setMsg] = useState<string | null>(null);
  const [bump, setBump] = useState(0);
  const day = dayIndex(g.game.clock.t);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- recomputed once a game day or after a hire, not on every tick
  const c = useMemo(() => cardOf(g.game), [day, bump, g.game.neighbors.length]);
  if (!c) return null;
  return <>
    <Hint more="Standing is the mean goodwill of the households at home, plus favors owed to you less what you owe, less a penalty for each household with a grudge. At Known (30) or better you can hire a household's trade, and rumors get a little truer.">How the neighbors see you decides whom you can hire.</Hint>
    <div style={sub}>Prices moving</div>
    {!c.moving.length && <div style={{ ...row, color: DIM }}>Nothing out of the ordinary.</div>}
    {c.moving.map((m, i) => <div key={i} style={row} title={m.why}>
      <span style={{ color: DIM }}>{m.good}</span><span>{m.coming ? 'coming' : `+${m.pct}%`} · {m.days} days · {m.why}</span>
    </div>)}
    <div style={sub}>Word going around</div>
    {!c.rumors.length && <div style={{ ...row, color: DIM }}>No word yet. Rumors start a few days after a raid, a storm or an outbreak.</div>}
    {c.rumors.map((r, i) => <div key={i} style={row}>
      <span style={{ color: DIM }}>{r.source}: {r.text}</span><span>{r.state === 'right' ? 'proved right' : r.state === 'wrong' ? 'proved wrong' : 'not yet known'}</span>
    </div>)}
    <div style={sub}>Neighbors</div>
    {c.households.map(h => <div key={h.nid} style={{ padding: '2px 0' }}>
      <div style={row}><span>{h.who} <span style={{ color: DIM }}>({h.role})</span></span><span style={{ color: DIM }}>{h.record ? `rumors ${h.record}` : 'no rumors checked'}</span></div>
      {h.can.map(x => <div key={x.id} style={row}>
        <span style={{ color: DIM }}>{x.label}</span>
        <button style={{ ...btn, opacity: x.why ? 0.4 : 1 }} title={x.why ?? 'Hire them.'} onClick={() => { const w = g.money(d => { const r = hire(d, h.nid, x.id); return r.includes(' Paid ') ? null : r; }); setMsg(w ?? 'Done: see the log.'); setBump(b => b + 1); }}>Hire</button>
      </div>)}
    </div>)}
    {msg && <div role="status" style={{ ...row, color: DIM }}>{msg}</div>}
    {(c.tally.lessons > 0 || c.tally.mends > 0) && <Hint more="A source's record is how many of its rumors proved right. A rumor is checked a week or two after it is told. Believe the ones with a good record.">{c.tally.lessons} lessons and {c.tally.mends} mendings so far.</Hint>}
  </>;
}

export function TradeLedger() {
  const game = useGameStore(s => s.game);
  if (!depthOn(game) || !game.neighbors.some(n => n.status === 'home' && n.members > 0)) return null;
  const st = standingOf(game), hot = (game.tradeDepth?.shocks ?? []).filter(x => x.from <= game.clock.t && x.until > game.clock.t).length;
  return <Group id="trade-ledger" title="Trade ledger" extra={`${st.tier}, ${st.score}${hot ? ` · ${hot} prices up` : ''}`} defaultOpen={false}><LedgerBody /></Group>;
}
