/**
 * School and learning (sim/schooling.ts): who is behind at school, who is
 * apprenticed to whom, what each person is learning and how long it takes.
 * Lives under "Who is best at what" in the Family drawer.
 */
import { useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { SKILL_NAME, mentorSkill, PRACTICED } from '../sim/skills';
import { MAX_GRADE, SCHOOL_AGE, expectedGrade, gradeOf, learningRows, lessonQuality, tradeOf, tradeProblem, takeApprentice, endApprenticeship, isJourneyman, TRADE_TUNE, yearsBehind } from '../sim/schooling';
import { isFinished } from '../sim/construction';
import { isStandard } from '../sim/schoolCore';
import { Note, Row } from './hud/common';
import { DIM, TONE } from './hud/style';
import { pluralize } from '../sim/words';

const btn = { padding: '1px 8px', borderRadius: 6, border: 0, cursor: 'pointer', background: '#3a3d34', color: '#eee', fontSize: 12 } as const;
const bar = (v: number, c: string, t: string) => <div title={t} style={{ flex: 1, height: 4, background: '#333', borderRadius: 2 }}><div style={{ width: `${Math.max(0, Math.min(100, v))}%`, height: '100%', background: c, borderRadius: 2 }} /></div>;

export function LearningCard() {
  const game = useGameStore(s => s.game), g = useGameStore();
  const [open, setOpen] = useState(false);
  const here = game.people.filter(p => game.personState.find(x => x.id === p.id)?.needs.died == null && !game.personState.find(x => x.id === p.id)?.needs.left);
  const std = isStandard(game);
  const kids = !std ? [] : here.filter(p => p.kid && p.age >= SCHOOL_AGE && p.age <= 17);
  const q = lessonQuality(game);
  return <div data-testid="learning-card" style={{ marginTop: 5 }}>
    <button style={{ ...btn, background: open ? '#d8c9a0' : btn.background, color: open ? '#1c1d18' : '#eee' }} onClick={() => setOpen(!open)}>{open ? 'Hide school and learning' : 'School and learning'}</button>
    {open && <div style={{ marginTop: 4 }}>
      {kids.length > 0 && <div style={{ marginBottom: 4 }}>
        <div style={{ fontSize: 12, color: DIM }}>School: lessons are {q < 0.95 ? 'thin (nobody here teaches well)' : q > 1.2 ? 'good' : 'steady'}{game.structures.some(st => st.kind === 'schoolroom' && isFinished(st)) ? ', in the schoolroom' : ''}</div>
        {kids.map(p => { const gr = gradeOf(game, p), behind = yearsBehind(game, p), want = expectedGrade(p); return <Row key={p.id} label={p.first} tone={behind >= 2 ? 'warn' : undefined}
          title="540 lesson hours make a grade. A child behind catches up faster in class; a poor teacher or no lessons let the gap grow." value={`grade ${gr} of ${MAX_GRADE}${behind > 0 ? `, ${pluralize(behind, 'year')} behind` : want > 0 ? ', on pace' : ''}`} />; })}
      </div>}
      {here.map(p => {
        const rows = learningRows(game, p, 3), t = std ? tradeOf(game, p.id) : undefined;
        const master = t && game.people.find(x => x.id === t.master);
        const pick = std && !t && p.age >= TRADE_TUNE.minAge && p.age <= TRADE_TUNE.maxAge ? here.filter(m => m.id !== p.id).map(m => ({ m, k: mentorSkill(game, m.id, p.id) })).find(x => x.k && !tradeProblem(game, p.id, x.m.id, x.k)) : undefined;
        const journey = PRACTICED.filter(k => isJourneyman(game, p.id, k));
        if (!rows.length && !t && !pick && !journey.length) return null;
        return <div key={p.id} style={{ fontSize: 12, marginBottom: 4 }}>
          <div>{p.first}{journey.length > 0 && <span style={{ color: '#c9b27a' }}> · journeyman, {journey.map(k => SKILL_NAME[k].toLowerCase()).join(', ')}</span>}</div>
          {t && master && <div style={{ color: TONE.good }}>Apprenticed to {master.first}: {SKILL_NAME[t.skill].toLowerCase()}, {Math.floor(t.hours)} of {TRADE_TUNE.hours} hours <button style={{ ...btn, padding: '0 6px' }} title="End it. Nothing is lost but the hours already spent." onClick={() => g.daily(d => { endApprenticeship(d, p.id); return null; })}>end</button></div>}
          {pick && <div style={{ color: DIM }}>{pick.m.first} could take {p.first} on as an apprentice in {SKILL_NAME[pick.k!].toLowerCase()} <button style={{ ...btn, padding: '0 6px' }} title="The Mentor duty then teaches that trade first, a bit faster. It takes the master's afternoon hours." onClick={() => g.daily(d => { takeApprentice(d, p.id, pick.m.id, pick.k!); return null; })}>take on</button></div>}
          {rows.map(r => <div key={r.skill} style={{ display: 'flex', gap: 5, alignItems: 'center' }} title={r.note ?? `Learning at ${r.rate.toFixed(2)} hours of progress per hour of practice (age, books, mood, schooling).`}>
            <span style={{ width: 118, color: r.note && r.note !== 'apprenticed' ? TONE.warn : undefined }}>{SKILL_NAME[r.skill]}</span>
            <span style={{ width: 16, textAlign: 'right' }}>{Math.floor(r.level)}</span>
            {bar(r.progress * 100, r.note && r.note !== 'apprenticed' ? TONE.warn : '#7aa0d0', `${Math.round(r.progress * 100)}% of the way to ${Math.floor(r.level) + 1}`)}
            <span style={{ width: 92, textAlign: 'right', color: DIM }}>{r.hoursToNext} h to go</span>
          </div>)}
        </div>;
      })}
      <Note>Practice, a mentor, a book or a course move a level. Without anyone to learn from, a hand past level 5 slows down.</Note>
    </div>}
  </div>;
}
