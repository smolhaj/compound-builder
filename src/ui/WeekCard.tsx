/** "This week": the weekly ask with its options and the chore deadlines (sim/weekAsk.ts). Shown at the top of the Farm Season page. */
import type { GameState } from '../sim/state';
import { useGameStore } from '../store/gameStore';
import { log } from '../sim/economy';
import { answerAsk, answerProblem, choreRows, doChore, weeklyOf } from '../sim/weekAsk';
import { Note, Row, Section } from './hud/common';
import { btn, DIM, TONE } from './hud/style';

export function WeekCard({ game }: { game: GameState }) {
  const g = useGameStore();
  const ask = game.weekly?.ask ?? null, chores = choreRows(game).filter(c => !c.missed);
  if (!ask && chores.length === 0) return null;
  const answer = (id: string) => g.money(d => { const why = answerProblem(d, id); if (why) return why; const line = answerAsk(d, id); if (line) log(d, line); return null; });
  return <Section title="This week">
    {ask && <div data-testid="week-ask">
      <div style={{ fontWeight: 600 }}>{ask.title}</div>
      <div style={{ fontSize: 11.5, color: DIM, margin: '2px 0 4px' }}>{ask.text}</div>
      {ask.options.map(o => {
        const why = answerProblem(game, o.id);
        return <button key={o.id} style={{ ...btn(), display: 'block', width: '100%', textAlign: 'left', marginBottom: 3, opacity: why ? 0.5 : 1 }} disabled={!!why} title={why ?? o.detail} onClick={() => answer(o.id)}>
          <b>{o.label}</b><span style={{ color: DIM, fontSize: 11 }}> {o.detail}</span>
        </button>;
      })}
      <div style={{ fontSize: 10.5, color: DIM }}>Left alone, the week passes and nothing changes.</div>
    </div>}
    {chores.map(c => <div key={c.id} style={{ marginTop: 5 }}>
      <Row label={c.name} value={<span style={{ color: c.met ? TONE.good : c.daysLeft <= 7 ? TONE.bad : c.daysLeft <= 21 ? TONE.warn : undefined }}>{c.met ? 'ready' : c.daysLeft < 0 ? 'due' : `${c.daysLeft} d left`}</span>} />
      <div style={{ fontSize: 11, color: DIM }}>{c.job}</div>
      {!c.met && c.doUsd > 0 && <button style={{ ...btn(), marginTop: 2 }} disabled={!c.canDo} onClick={() => g.money(d => doChore(d, c.id))}>Get it done (${c.doUsd})</button>}
    </div>)}
    {weeklyOf(game).owed > 0 && <Note tone="warn">Repairs put off: {weeklyOf(game).owed}. Each one raises the next fix.</Note>}
  </Section>;
}
