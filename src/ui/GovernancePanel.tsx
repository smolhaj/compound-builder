/**
 * Family → How the place is run (sim/rules.ts forms, sim/governance.ts): the standing form of government, the two lines where
 * the table can split (relatives and newcomers, fighters and farmers) with their warning signs, and anyone restless enough to leave.
 */
import { useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { stageNow } from '../sim/settlement';
import { atVoteStage, council, formOf, FORM_IDS, FORMS, formProblem, headOf, headTitle } from '../sim/rules';
import { airProblem, govOf, linesView, talkProblem, WARN_DAYS } from '../sim/governance';
import { traitsFor } from '../sim/temperament';
import { dayIndex } from '../sim/state';
import { Hint, Note, Row, Section } from './hud/common';
import { DIM, TONE } from './hud/style';

const btn = (primary = false) => ({ padding: '2px 7px', borderRadius: 6, border: 0, cursor: 'pointer', background: primary ? '#d8c9a0' : '#3a3d34', color: primary ? '#1c1d18' : '#eee', fontSize: 12 } as const);
const STAGE_WORD = ['calm', 'uneasy', 'split'] as const;

export function GovernancePanel() {
  const g = useGameStore();
  const game = g.game;
  const [said, setSaid] = useState<string | null>(null);
  if (!atVoteStage(stageNow(game))) return null;
  const form = formOf(game), head = headOf(game), lines = linesView(game), G = govOf(game), day = dayIndex(game.clock.t);
  const restless = Object.entries(G.restless).map(([id, r]) => ({ r, p: game.people.find(p => p.id === id)! })).filter(x => x.p);
  return (
    <Section title="How the place is run">
      <div data-testid="governance">
        <Row label="Form" value={FORMS[form].name} title={FORMS[form].blurb} />
        {head && <Row label="Head" value={`${head.first}, the ${headTitle(head)}`} />}
        {form === 'council' && <Row label="Council" value={council(game).map(p => p.first).join(', ')} />}
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', margin: '4px 0' }}>
          {FORM_IDS.filter(f => f !== form).map(f => {
            const why = formProblem(game, f);
            return <button key={f} style={{ ...btn(), opacity: why ? 0.5 : 1 }} disabled={!!why} title={why ?? FORMS[f].blurb} onClick={() => setSaid(g.setGovForm(f))}>{FORMS[f].name}</button>;
          })}
        </div>
        {lines.map(l => (
          <div key={l.id} style={{ margin: '6px 0' }}>
            <Row label={l.name} value={`${STAGE_WORD[l.stage]}, ${l.tension}%`} tone={l.stage === 2 ? 'bad' : l.stage === 1 ? 'warn' : 'good'} title={`${l.aN} ${l.a} and ${l.bN} ${l.b}. The smaller side feels it first.`} />
            <div style={{ height: 4, background: '#2a2c25', borderRadius: 2 }}><div style={{ width: `${l.tension}%`, height: 4, borderRadius: 2, background: l.stage === 2 ? TONE.bad : l.stage === 1 ? TONE.warn : TONE.good }} /></div>
            {l.stage > 0 && <button style={{ ...btn(), marginTop: 3, opacity: airProblem(game, l.id) ? 0.5 : 1 }} disabled={!!airProblem(game, l.id)} title={airProblem(game, l.id) ?? 'Everyone at the table says their piece. It eases the tension and costs nothing.'} onClick={() => setSaid(g.airLine(l.id))}>Hold a meeting</button>}
          </div>
        ))}
        {restless.length > 0 && <div style={{ margin: '6px 0' }}>
          <div style={{ color: TONE.warn, fontSize: 12 }}>Thinking of leaving</div>
          {restless.map(({ p, r }) => (
            <div key={p.id} style={{ fontSize: 12, margin: '2px 0' }}>
              {p.first}: {r.why}{traitsFor(p).length ? ` (${traitsFor(p).map(t => t.name).join(', ')})` : ''}; {Math.max(0, Math.ceil(WARN_DAYS - (day - r.since)))} days before they decide{' '}
              <button style={{ ...btn(), opacity: talkProblem(game, p.id) ? 0.5 : 1 }} disabled={!!talkProblem(game, p.id)} title={talkProblem(game, p.id) ?? 'Sit with them. It eases the pull for ten days and warms a newcomer.'} onClick={() => setSaid(g.talkTo(p.id))}>Talk</button>
            </div>
          ))}
        </div>}
        {said && <Note>{said}</Note>}
        {G.departed.length > 0 && <Hint more={G.departed.slice().reverse().map((d, i) => <div key={i} style={{ color: DIM }}>{d.names.join(', ')}: {d.why}; took {d.took}</div>)}>Last to leave: {G.departed.at(-1)!.names.join(', ')}.</Hint>}
        {!lines.length && !restless.length && <Hint more="The two lines (relatives and newcomers, fighters and farmers) appear once each side has two grown people.">No one is at odds yet.</Hint>}
      </div>
    </Section>
  );
}
