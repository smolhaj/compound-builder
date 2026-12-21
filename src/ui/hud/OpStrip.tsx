/** The slim Get-operational strip (shelter, water, power, food, defense): five marks, each opens its Build category. It lives in the What-to-do card (UI pass 2). */
import type { CatId } from '../../sim/buildCatalog';
import type { OpItem } from '../../sim/operational';
import { T, tv } from './tokens';

const OP_CAT: Partial<Record<OpItem['id'], CatId>> = { shelter: 'shelter', water: 'water', power: 'power', food: 'food', defense: 'defense' };

/** `later`: a later goal tier (Settle in, Peace-year projects) is the card's list, so this strip is the always-on basics and carries no fraction of its own (two counts on one card read as a bug). */
export function OpStrip({ ops, pick, later = false }: { ops: OpItem[]; pick: (c: CatId) => void; later?: boolean }) {
  const done = ops.filter(o => o.done).length;
  return <div data-testid="build-ops" style={{ display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
    <span title="Get operational: shelter, water, power, food, defense. Click one to see what builds it." style={{ color: tv.color('dim'), fontSize: tv.font('fine'), marginRight: 2 }}>{later ? (done === ops.length ? 'Basics all covered' : 'Basics to keep up') : `Operational ${done}/${ops.length}`}</span>
    {ops.map(o => <button key={o.id} type="button" title={`${o.label}: ${o.line}`} onMouseDown={e => e.preventDefault()} onClick={() => { const c = OP_CAT[o.id]; if (c) pick(c); }}
      style={{ fontFamily: 'inherit', fontWeight: 'inherit', lineHeight: 'inherit', fontSize: tv.font('fine'), padding: '1px 5px', borderRadius: T.radius.chip, cursor: 'pointer', border: `1px solid ${o.done && !o.caveat ? 'transparent' : T.color.line}`, background: o.done && !o.caveat ? 'rgba(168,208,128,0.14)' : 'transparent', color: o.done && o.caveat ? tv.color('warn') : o.done ? tv.color('good') : tv.color('text') }}>
      <span aria-hidden="true">{o.done ? (o.caveat ? T.glyph.warn : '✓') : '○'}</span> {o.label}<span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{o.done ? (o.caveat ? ` made, but ${o.caveat}` : ' done') : ` to do: ${o.line}`}</span>
    </button>)}
  </div>;
}
