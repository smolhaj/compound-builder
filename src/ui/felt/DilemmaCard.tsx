/**
 * The hard-choice card (sim/dilemmas.ts), in the felt card's frame: a situation and three priced answers. The clock waits while it is up.
 */
import type { CSSProperties } from 'react';
import { useGameStore } from '../../store/gameStore';
import { answerDilemma, dilemmaView } from '../../sim/dilemmas';
import { useCardDock } from '../hud/drawerHooks';

const box: CSSProperties = {
  position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 560, maxWidth: 'calc(100vw - 32px)',
  maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', boxSizing: 'border-box', background: 'rgba(24,22,18,0.97)', color: '#eee',
  borderRadius: 12, padding: '16px 18px', zIndex: 12, boxShadow: '0 10px 40px rgba(0,0,0,0.5)', fontSize: 13.5,
};
const row = (on: boolean): CSSProperties => ({ padding: '8px 12px', borderRadius: 7, border: 0, cursor: on ? 'pointer' : 'not-allowed', background: on ? '#3a3d34' : '#2a2b26', color: on ? '#eee' : '#8a8a80', textAlign: 'left', fontSize: 13, display: 'block', width: '100%' });
const chip: CSSProperties = { display: 'inline-block', padding: '1px 7px', borderRadius: 9, background: '#5a3a30', color: '#f4c8b8', fontSize: 12, marginRight: 5, marginTop: 4 };

export function DilemmaCard() {
  const dock = useCardDock();
  const game = useGameStore(s => s.game), money = useGameStore(s => s.money);
  const v = dilemmaView(game);
  if (!v) return null;
  return (
    <div style={{ ...box, ...dock }} role="dialog" aria-label={v.title} data-testid="dilemma-card">
      <div style={{ height: 4, background: '#b08a8a', borderRadius: 2, marginBottom: 10 }} />
      <div style={{ fontSize: 19, fontWeight: 700, marginBottom: 6 }}>{v.title}</div>
      <div style={{ marginBottom: 10, opacity: 0.92, lineHeight: 1.4 }}>{v.text}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {v.options.map(o => (
          <button key={o.id} style={row(!o.why)} disabled={!!o.why} title={o.why ?? undefined} onClick={() => money(d => answerDilemma(d, o.id))}>
            <div style={{ fontWeight: 600 }}>{o.label}</div>
            <div style={{ fontSize: 12, opacity: 0.8 }}>{o.hint}</div>
            {o.chips.length > 0 && <div>{o.chips.map(c => <span key={c} style={chip}>{c}</span>)}</div>}
            {o.odds && <div style={{ fontSize: 12, marginTop: 3, color: '#cfd8a8' }}>{o.odds}</div>}
            {o.why && <div style={{ fontSize: 12, marginTop: 3, color: '#e0a090' }}>Not possible: {o.why}.</div>}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 12, opacity: 0.55, marginTop: 8 }}>No answer is free. The clock waits for you.</div>
    </div>
  );
}
