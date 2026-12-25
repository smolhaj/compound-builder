/** One line where a wall has just got its road gate: what a truck does to a gate, and the posts that stop it (sim/gateSecurity.ts `bollardAdvice`). Shown once the wall is laid out, never as a card. */
import { useGameStore } from '../../store/gameStore';
import { bollardAdvice, fitGate } from '../../sim/gateSecurity';
import { DIM, btn, usd } from './style';

export function GateBollards() {
  const game = useGameStore(s => s.game), money = useGameStore(s => s.money), a = bollardAdvice(game);
  if (!a) return null;
  return <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '4px 0', fontSize: 12 }}>
    <span style={{ flex: 1, color: DIM }}>{a.line}</span>
    <button style={{ ...btn(), whiteSpace: 'nowrap', opacity: a.problem ? 0.55 : 1 }} disabled={!!a.problem} title={a.problem ?? 'Bought and set now; also in the Defense tab, The gate and the drive'}
      onClick={() => { const w = money(s => fitGate(s, 'bollards', a.price)); if (w) alert(w); }}>Fit bollards {usd(a.price)}</button>
  </div>;
}
