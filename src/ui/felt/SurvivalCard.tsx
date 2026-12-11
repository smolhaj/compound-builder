/**
 * The two once-a-year survival cards (sim/survivalCards.ts), in the felt card's frame: the small-family warning with a button to the Defense tab,
 * and the famine-year pantry plan with four levers. Shown through the felt overlay slot; the clock waits while one is up.
 */
import type { CSSProperties } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useDrawerStore } from '../../store/drawerStore';
import { cardKind, closeCard, famineFacts, famineText, smallFamilyCardText, survivalOf } from '../../sim/survivalCards';
import { famineLevers, takeLever } from '../../sim/survivalLevers';
import { ableAdults } from '../../sim/smallFamily';
import { useCardDock } from '../hud/drawerHooks';

const box: CSSProperties = {
  position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 520, maxWidth: 'calc(100vw - 32px)',
  maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', boxSizing: 'border-box', background: 'rgba(24,22,18,0.97)', color: '#eee',
  borderRadius: 12, padding: '16px 18px', zIndex: 12, boxShadow: '0 10px 40px rgba(0,0,0,0.5)', fontSize: 13.5,
};
const row = (on: boolean): CSSProperties => ({ padding: '8px 12px', borderRadius: 7, border: 0, cursor: on ? 'pointer' : 'not-allowed', background: on ? '#3a3d34' : '#2a2b26', color: on ? '#eee' : '#8a8a80', textAlign: 'left', fontSize: 13, display: 'block', width: '100%' });

export function SurvivalCard() {
  const dock = useCardDock();
  const game = useGameStore(s => s.game), money = useGameStore(s => s.money);
  const kind = cardKind(game);
  if (!kind) return null;
  const close = () => money(d => { closeCard(d); return null; });
  if (kind === 'small') {
    const text = smallFamilyCardText(game) ?? `${ableAdults(game)} adults cannot hold a place with no defense.`;
    return (
      <div style={{ ...box, ...dock }} role="dialog" aria-label="A small family" data-testid="survival-card">
        <div style={{ height: 4, background: '#e0a090', borderRadius: 2, marginBottom: 10 }} />
        <div style={{ fontSize: 19, fontWeight: 700, marginBottom: 6 }}>A small family</div>
        <div style={{ marginBottom: 12, opacity: 0.9 }}>{text}</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button style={{ ...row(true), width: 'auto', fontWeight: 600 }} onClick={() => { close(); useDrawerStore.getState().show('defense'); }}>Open Defense</button>
          <button style={{ ...row(true), width: 'auto' }} onClick={close}>Later</button>
        </div>
        <div style={{ fontSize: 12, opacity: 0.55, marginTop: 8 }}>This card comes once a year while the family is small and Defense is low. The clock waits for you.</div>
      </div>
    );
  }
  const f = famineFacts(game), taken = survivalOf(game)?.card?.taken ?? [];
  return (
    <div style={{ ...box, ...dock }} role="dialog" aria-label="A lean year" data-testid="survival-card">
      <div style={{ height: 4, background: '#e8c880', borderRadius: 2, marginBottom: 10 }} />
      <div style={{ fontSize: 19, fontWeight: 700, marginBottom: 6 }}>A lean year</div>
      <div style={{ marginBottom: 10, opacity: 0.9 }}>{f ? famineText(game, f) : 'The harvest looks poor. Pick what you will do now.'}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {famineLevers(game).map(l => (
          <button key={l.id} style={row(!l.why)} disabled={!!l.why} title={l.why ?? undefined} onClick={() => money(d => { const r = takeLever(d, l.id); return 'why' in r ? r.why : null; })}>
            <div style={{ fontWeight: 600 }}>{taken.includes(l.id) ? '✓ ' : ''}{l.label}</div>
            <div style={{ fontSize: 12, opacity: 0.8 }}>{l.hint}</div>
            {l.why && !taken.includes(l.id) && <div style={{ fontSize: 12, marginTop: 3, color: '#e0a090' }}>{l.why}</div>}
          </button>
        ))}
        <button style={{ ...row(true), fontWeight: 600 }} onClick={close}>Done</button>
      </div>
      <div style={{ fontSize: 12, opacity: 0.55, marginTop: 8 }}>The clock waits for you. This card comes once a year; a second comes only if the food is about to run out.</div>
    </div>
  );
}
