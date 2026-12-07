/**
 * People depth round 2 (sim/peopleDepth.ts): the first-weeks skill-gap card,
 * the family-planning card, the house's one-line mood and a camp's trial read.
 * Read-only apart from the planning switch.
 */
import { useGameStore } from '../store/gameStore';
import { caloriesShort } from '../sim/units';
import { inFirstWeeks, moodLine, planRows, skillGaps, trialRead } from '../sim/peopleDepth';
import type { TrialCamp } from '../sim/trial';
import { Hint, Note, Row } from './hud/common';
import { DIM } from './hud/style';

const btn = (on = false) => ({ padding: '1px 8px', borderRadius: 6, border: 0, cursor: 'pointer', background: on ? '#d8c9a0' : '#3a3d34', color: on ? '#1c1d18' : '#eee', fontSize: 12 } as const);

/** "The house is flat..." under the health and morale bars. */
export function MoodLine() {
  const game = useGameStore(s => s.game);
  const m = moodLine(game);
  if (!m.text) return null;
  return <div data-testid="mood-line" style={{ marginBottom: 4 }}><Note tone={m.tone === 'bad' ? 'bad' : m.tone === 'warn' ? 'warn' : m.tone === 'good' ? 'good' : undefined}>{m.text}</Note></div>;
}

/** What nobody on the place can do well yet (the first weeks, and any time after while a gap is open). */
export function SkillGapCard() {
  const game = useGameStore(s => s.game);
  const gaps = skillGaps(game);
  if (!gaps.length) return null;
  const early = inFirstWeeks(game);
  return <div data-testid="skill-gaps" style={{ marginTop: 4 }}>
    <div style={{ fontSize: 12, color: DIM, marginBottom: 1 }}>{early ? 'First weeks: what nobody here can do well yet' : 'What nobody here can do well yet'}</div>
    {gaps.slice(0, early ? 4 : 2).map(g => <Hint key={g.skill} tone="warn" more={g.fix}>{g.text}</Hint>)}
  </div>;
}

/** Who is single, courting, a couple (and the year's odds) and who is expecting; one switch to hold off. */
export function FamilyPlanCard() {
  const game = useGameStore(s => s.game), g = useGameStore();
  const rows = planRows(game);
  if (!rows.length) return null;
  const wait = game.lineage.planning === 'wait';
  return <div data-testid="family-plan" style={{ marginTop: 6 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 26, fontSize: 12, color: DIM, marginBottom: 1 }}>
      <span>Courtship and children</span>
      <button style={btn(wait)} title="Courtships and new pregnancies are left to the family, never forced. 'Not now' holds both off until you switch it back; it is for hungry or dangerous years." onClick={() => g.daily(d => { d.lineage.planning = wait ? 'open' : 'wait'; return null; })}>{wait ? 'Not now (on)' : 'Leave it to them'}</button>
    </div>
    {rows.slice(0, 6).map(r => <Row key={r.who + r.kind} label={r.who} value={<span style={{ color: r.kind === 'expecting' || r.kind === 'courting' ? '#9cc070' : DIM }}>{r.line}</span>} />)}
  </div>;
}

/** What the camp has shown in the month: hours worked and what they ate. */
export function TrialReadRows({ c }: { c: TrialCamp }) {
  const game = useGameStore(s => s.game);
  const t = trialRead(game, c);
  return <>
    <Row label="Hours per adult" value={t.days > 0 ? `${t.perAdult.toFixed(1)} h a day` : 'just arrived'} title="Hours worked on the family's jobs, per grown person, per day on trial. A fair hand puts in five or six." />
    <Row label="Eaten" value={`${caloriesShort(t.fedKcal)} over ${t.ateDays} full ${t.ateDays === 1 ? 'day' : 'days'}`} title="The camp ration handed out of your stores so far" />
    {t.verdict && <Note>{t.verdict}</Note>}
  </>;
}
