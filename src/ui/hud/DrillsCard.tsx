/**
 * Practice runs and "owned, nobody trained" (sim/drills.ts; docs/drills/practice_runs.md). A folded group in the Projects tab:
 * five optional drills, each one button; the result and the gaps still open show under it. Standard difficulty only.
 */
import { useGameStore } from '../../store/gameStore';
import { DRILLS, DRILL_IDS, drillsOn, drillProblem, openFindings, runDrill, untrainedGoods, confidenceMorale } from '../../sim/drills';
import { dayIndex } from '../../sim/state';
import { Clamp, Group, Hint, Note } from './common';
import { DIM, TONE, btn } from './style';

export function DrillsCard() {
  const g = useGameStore(), game = g.game;
  if (!drillsOn(game)) return null;
  const un = untrainedGoods(game);
  const open = DRILL_IDS.reduce((a, id) => a + openFindings(game, id).length, 0);
  const steady = Math.round(confidenceMorale(game) * 10) / 10;
  const extra = [un.length ? `${un.length} untrained` : '', open ? `${open} open` : ''].filter(Boolean).join(' · ') || 'optional';
  return <Group id="drills" title="Practice runs" extra={extra} defaultOpen={false}>
    <div data-testid="drills-card">
      <Hint more="A drill costs the adults at home an hour or two, no money. It shows where the plan has holes: a missing good, nobody who can use it, a dead battery, a blocked road. Fix a gap and it drops off the list. A clean run steadies the household for a few weeks, then it fades; run another when you like. Nothing is required.">Try the plan before the day it is needed.</Hint>
      {un.length > 0 && <div data-testid="untrained-goods" style={{ margin: '4px 0' }}>
        {un.map(u => <Clamp key={u.id} lines={2} text={`${u.line} ${u.fix}`}><span style={{ color: TONE.warn }}>{u.line}</span> <span>Fix: {u.fix}.</span></Clamp>)}
      </div>}
      {DRILL_IDS.map(id => {
        const d = DRILLS[id], why = drillProblem(game, id), last = game.dryRuns?.last[id], fs = openFindings(game, id);
        const ago = last ? dayIndex(game.clock.t) - last.day : null;
        return <div key={id} style={{ padding: '4px 0', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <b>{d.name}</b>
            <button style={{ ...btn(!why), ...(why ? { opacity: 0.5, cursor: 'default' } : {}) }} disabled={!!why} title={why ?? `${d.blurb} Takes about ${d.hours} ${d.hours === 1 ? 'hour' : 'hours'} of each adult at home.`} onClick={() => g.daily(x => { runDrill(x, id); return null; })}>Run it</button>
          </div>
          <Clamp text={d.blurb}>{d.blurb}</Clamp>
          {last && <div style={{ color: DIM, fontSize: 12 }}>{ago === 0 ? 'Run today' : `Run ${ago} ${ago === 1 ? 'day' : 'days'} ago`}: {last.found.length === 0 ? 'no gaps' : fs.length === 0 ? 'every gap fixed' : `${fs.length} still open`}</div>}
          {fs.map(f => <Clamp key={f.id} lines={2} text={`${f.text} ${f.fix}`}><span style={{ color: TONE.warn }}>{f.text}</span> <span>{f.fix}</span></Clamp>)}
        </div>;
      })}
      {steady > 0 && <Note>Steady from practice: +{steady} morale, fading.</Note>}
    </div>
  </Group>;
}
