/**
 * The neighbor-sells-up card (sim/neighborSale.ts), in the felt card's frame: one issue, three answers (Buy / Decline / Not yet).
 * The clock waits while it is up; a card nobody answers closes as Not yet.
 */
import type { CSSProperties } from 'react';
import { useGameStore } from '../../store/gameStore';
import { answerSale, offerText, saleProblem, salePrice } from '../../sim/neighborSale';
import { yearlyCostOf } from '../../sim/landDeals';
import { useCardDock } from '../hud/drawerHooks';

const box: CSSProperties = {
  position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 520, maxWidth: 'calc(100vw - 32px)',
  maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', boxSizing: 'border-box', background: 'rgba(24,22,18,0.97)', color: '#eee',
  borderRadius: 12, padding: '16px 18px', zIndex: 12, boxShadow: '0 10px 40px rgba(0,0,0,0.5)', fontSize: 13.5,
};
const row = (on: boolean): CSSProperties => ({ padding: '8px 12px', borderRadius: 7, border: 0, cursor: on ? 'pointer' : 'not-allowed', background: on ? '#3a3d34' : '#2a2b26', color: on ? '#eee' : '#8a8a80', textAlign: 'left', fontSize: 13, display: 'block', width: '100%' });
const chip: CSSProperties = { display: 'inline-block', padding: '1px 7px', borderRadius: 9, background: '#5a3a30', color: '#f4c8b8', fontSize: 12, marginRight: 5, marginTop: 4 };

export function NeighborSaleCard() {
  const dock = useCardDock();
  const game = useGameStore(s => s.game), money = useGameStore(s => s.money);
  const o = game.neighborSale?.card;
  if (!o) return null;
  const n = game.neighbors.find(x => x.id === o.nid), p = game.land.parcels.find(x => x.id === o.parcelId);
  if (!n || !p) return null;
  const why = saleProblem(game, n, p), q = salePrice(game, n, p), yearly = yearlyCostOf(game, p, q.price);
  const answer = (how: 'buy' | 'decline' | 'later') => money(d => answerSale(d, how));
  return (
    <div style={{ ...box, ...dock }} role="dialog" aria-label="A neighbor is selling up" data-testid="neighbor-sale-card">
      <div style={{ height: 4, background: '#b8c890', borderRadius: 2, marginBottom: 10 }} />
      <div style={{ fontSize: 19, fontWeight: 700, marginBottom: 6 }}>A neighbor is selling up</div>
      <div style={{ marginBottom: 10, opacity: 0.9 }}>{offerText(game, o)}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <button style={row(!why)} disabled={!!why} title={why ?? undefined} onClick={() => answer('buy')}>
          <div style={{ fontWeight: 600 }}>Buy the place</div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>Pay now; the county records the deed after the wait. A fair sale warms them to you.</div>
          <div><span style={chip}>${(q.price + q.fee).toLocaleString('en-US')} now</span><span style={chip}>about ${Math.round(yearly.tax + yearly.line).toLocaleString('en-US')} a year in tax and fence</span></div>
          {why && <div style={{ fontSize: 12, marginTop: 3, color: '#e0a090' }}>{why}</div>}
        </button>
        <button style={row(true)} onClick={() => answer('decline')}>
          <div style={{ fontWeight: 600 }}>Decline</div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>They sell elsewhere. They think a little less of you, and will not ask again for a year.</div>
        </button>
        <button style={row(true)} onClick={() => answer('later')}>
          <div style={{ fontWeight: 600 }}>Not yet</div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>No harm done. They may ask again in about six weeks, twice at most.</div>
        </button>
      </div>
      <div style={{ fontSize: 12, opacity: 0.55, marginTop: 8 }}>The clock waits for you.</div>
    </div>
  );
}
