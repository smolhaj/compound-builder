/**
 * Trade and production (Outside tab, Neighbors page): what each chain is doing and waiting on, what the family could sell
 * and buy, and the standing orders with named households. Grouped and folded; shown once the family has anything to make.
 */
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useGameStore } from '../store/gameStore';
import { Group } from './hud/common';
import { addRoute, APPETITE, buy, buyOffer, buyProblem, cancelRoute, chainLines, chainsOf, chainsRelevant, EVERY_CHOICES, GOOD_NAME, holding, MAX_ROUTES, payShare, quote, reliability, routeProblem, run, surplusLines, type Sellable } from '../sim/tradeChains';

const DIM = 'rgba(238,238,238,0.72)', LINE = 'rgba(255,255,255,0.14)';
const h3: CSSProperties = { margin: '0 0 4px', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, opacity: 0.65, fontWeight: 600 };
const btn: CSSProperties = { padding: '4px 9px', borderRadius: 6, border: 0, cursor: 'pointer', background: '#3a3d34', color: '#eee', fontSize: 12.5 };
const Note = ({ children }: { children: ReactNode }) => <div style={{ fontSize: 12, lineHeight: 1.35, margin: '3px 0', color: DIM }}>{children}</div>;
const Row = ({ label, value, title }: { label: ReactNode; value: ReactNode; title?: string }) => (
  <div title={title} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '2px 0' }}>
    <span style={{ color: DIM }}>{label}</span><span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{value}</span>
  </div>);
const cap = (x: string) => x[0].toUpperCase() + x.slice(1);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
const label = (x: Sellable, q: number) => (q === 1 ? GOOD_NAME[x].one : GOOD_NAME[x].many);

export function TradeSection() {
  const g = useGameStore();
  const game = g.game;
  const [nid, setNid] = useState('');
  const [good, setGood] = useState<Sellable>('bread');
  const [qty, setQty] = useState(2);
  const [every, setEvery] = useState(7);
  if (!chainsRelevant(game)) return null;
  const c = chainsOf(game), lines = chainLines(game), sur = surplusLines(game);
  const homes = game.neighbors.filter(n => n.status === 'home' && n.members > 0);
  const pick = homes.find(n => n.id === nid) ?? homes[0];
  const goods = pick ? APPETITE[pick.kind] : [];
  const gd = pick && !goods.includes(good) ? goods[0] : good;
  const ready = lines.reduce((a, l) => a + l.steps.filter(x => !x.waiting).length, 0);
  return <div style={{ marginBottom: 10 }}>
    <div style={h3}>Trade and production</div>
    <Group id="chains" title="Production" extra={`${ready} ready`}>
      {lines.map(l => <div key={l.chain.id} style={{ marginBottom: 6 }} title={l.chain.blurb}>
        <Row label={l.chain.name} value={l.holds} />
        {l.steps.map(st => <div key={st.recipe.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', padding: '1px 0' }}>
          <span style={{ fontSize: 12, color: DIM, minWidth: 0 }} title={`${st.recipe.in} gives ${st.recipe.out}`}>{st.recipe.name}{st.made ? ` (${st.made})` : ''}{st.waiting ? ` · ${st.waiting}` : ''}</span>
          <button style={{ ...btn, opacity: st.waiting ? 0.4 : 1 }} disabled={!!st.waiting} title={st.waiting ?? `${st.recipe.in} gives ${st.recipe.out}; ${st.recipe.hours} hours`} onClick={() => { const w = g.money(d => run(d, st.recipe.id)); if (w) alert(w); }}>Do it</button>
        </div>)}
      </div>)}
    </Group>
    <Group id="chains-sell" title="Sell and buy" extra={sur.length ? `${sur.length} to sell` : 'nothing to sell'} defaultOpen={false}>
      <Note>A household pays 85% to 95% of the quote (more as it likes you) and sells to you at 105% to 115%. Hover a price for what moves it.</Note>
      {sur.map(x => <Row key={x.good} label={`${x.qty} ${label(x.good, x.qty)}`} value={`${money(x.quote.value)} each`} title={x.quote.why ?? 'No season or shortage moving it.'} />)}
      {!sur.length && <Note>Nothing the neighbors would buy yet. Mill, bake, saw or weave something.</Note>}
      {homes.map(n => { const o = buyOffer(game, n), p = buyProblem(game, n.id); return o && <div key={n.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: DIM }}>{cap(n.name)} has {o.qty} {o.good} for {money(o.cost)}</span>
        <button style={{ ...btn, opacity: p ? 0.4 : 1 }} title={p ?? "Buy this week's spare good for cash."} onClick={() => { const w = g.money(d => buy(d, n.id)); if (w) alert(w); }}>Buy</button>
      </div>; })}
    </Group>
    <Group id="chains-routes" title="Standing orders" extra={`${c.routes.length} of ${MAX_ROUTES}`} defaultOpen={false}>
      {c.routes.map(r => { const n = game.neighbors.find(x => x.id === r.nid); return <div key={r.id} style={{ padding: '2px 0', borderBottom: `1px solid ${LINE}` }}>
        <Row label={`${n ? cap(n.name) : '?'}: ${r.qty} ${label(r.good, r.qty)}`} value={`every ${r.every} d · ${r.runs} done`} />
        <Note>{r.last}{n ? ` They show up about ${pct(reliability(game, n))} of days.` : ''} <button style={btn} onClick={() => g.money(d => { cancelRoute(d, r.id); return null; })}>Cancel</button></Note>
      </div>; })}
      {pick && c.routes.length < MAX_ROUTES && <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
        <select value={pick.id} onChange={e => setNid(e.target.value)} style={{ fontSize: 12 }}>{homes.map(n => <option key={n.id} value={n.id}>{cap(n.name)}</option>)}</select>
        <select value={gd} onChange={e => setGood(e.target.value as Sellable)} style={{ fontSize: 12 }}>{goods.map(x => <option key={x} value={x}>{GOOD_NAME[x].unit}</option>)}</select>
        <input type="number" min={1} value={qty} onChange={e => setQty(Math.max(1, Math.floor(+e.target.value || 1)))} style={{ width: 48, fontSize: 12 }} />
        <select value={every} onChange={e => setEvery(+e.target.value)} style={{ fontSize: 12 }}>{EVERY_CHOICES.map(d => <option key={d} value={d}>every {d} d</option>)}</select>
        <button style={{ ...btn, opacity: routeProblem(game, pick.id, gd, qty, every) ? 0.4 : 1 }} title={routeProblem(game, pick.id, gd, qty, every) ?? `They pay about ${money(quote(game, gd).value * payShare(pick))} each; you hold ${Math.floor(holding(game, gd))}.`} onClick={() => { const w = g.money(d => addRoute(d, pick.id, gd, qty, every)); if (w) alert(w); }}>Add order</button>
      </div>}
    </Group>
  </div>;
}
