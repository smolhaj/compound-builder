/**
 * Family → Relatives: the extended family (sim/kin.ts). Who lives here and
 * whose they are, what the retirees bring in, who is waiting for a place of
 * their own, and who is still in town.
 */
import { useGameStore } from '../store/gameStore';
import { dayIndex } from '../sim/state';
import { fullName } from '../sim/family';
import { cachedPlan, SEPARATE_DWELLINGS } from '../sim/housing';
import { kinTitle, mindingElders, residents, retireeIncomePerDay } from '../sim/kin';
import { pendingStays } from '../sim/joinerHome';
import { BLUEPRINTS } from '../sim/blueprints';
import { Hint, Note, Row, Section } from './hud/common';

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

import { whereText } from './kinText';
import { sentenceName } from '../sim/kindName';

export function KinPanel() {
  const game = useGameStore(s => s.game);
  const kin = game.kin;
  const rel = residents(game);
  const retire = retireeIncomePerDay(game);
  const banks = game.disaster.tracks.banks >= 0.5 && game.disaster.tracks.stores >= 0.5;
  const pending = pendingStays(game), rigs = game.joiners?.waiting ?? [];
  if (!rel.length && !kin?.away.length && !kin?.waiting.length && retire === 0 && !pending.length && !rigs.length) return null;
  const day = dayIndex(game.clock.t);
  const own = rel.length > 0 && !rel.some(p => cachedPlan(game).sleepers.find(x => x.id === p.id)?.own) && !game.structures.some(s => s.finishedAt !== null && SEPARATE_DWELLINGS.has(s.kind));
  return (
    <Section title="Relatives">
      {rel.map(p => <Row key={p.id} label={<span>{p.first} <span style={{ opacity: 0.7 }}>({kinTitle(p, game.people)})</span></span>} value={<span style={{ fontSize: 12 }}>{whereText(game, p.id)}</span>} />)}
      {retire > 0 && <Row label="Retirees bring in" value={banks ? `${usd(retire * 30)} a month` : 'nothing: the banks are closed'} tone={banks ? 'good' : 'warn'} title="Social Security and pensions, paid while the banks work; it stops at the collapse" />}
      {mindingElders(game) > 0 && game.people.some(p => p.kid && p.age < 8) && <Hint more="The grandparents mind the little ones and take the lessons: the parents get their hours back.">Grandparents are minding the little ones.</Hint>}
      {own && <Hint tone="warn" more={<>A guest house, a cottage or Mom{'\''}s house (Build → Home &amp; work) keeps the old happier.</>}>They are sleeping in the main house or worse.</Hint>}
      {kin?.waiting.map(w => {
        const st = w.build ? game.structures.find(x => x.id === w.build) : undefined;
        const bp = st ? BLUEPRINTS[st.kind] : undefined;
        const pct = st && bp ? Math.round(Math.min(1, (bp.stages.slice(0, st.stage).reduce((a, x) => a + x.hours, 0) + st.done) / bp.stages.reduce((a, x) => a + x.hours, 0)) * 100) : 0;
        return <Note key={w.ids.join()} tone="warn">{w.people.map(fullName).join(' and ')} wait for {st ? `the ${sentenceName(st.kind)} you staked (${pct}% built)` : 'a place of their own: stake one in Build → Home & work'}: day {Math.max(0, day - w.since)} of {w.until - w.since}.</Note>;
      })}
      {rigs.map(w => <Note key={w.id} tone="warn">{w.owners.map(id => game.people.find(p => p.id === id)?.first).filter(Boolean).join(' and ')}{'\u2019'}s {w.kind === 'rv_camper' ? 'RV' : 'travel trailer'} waits for a pad: Build → Home &amp; work.</Note>)}
      {pending.map(p => <Note key={p.names + p.what} tone="warn">{p.names}: {p.kind === 'modular' ? 'their modular home' : p.kind === 'own_build' ? 'the cabin they are building' : 'a place'} ({p.what}), {p.pct}% done; they sleep in tents till then.</Note>)}
      {kin && kin.away.length > 0 && <Hint more={<>{kin.away.map(p => `${p.first} (${kinTitle(p, game.people)})`).join(', ')}{kin.open ? '; they may ask to come.' : '.'}</>}>{kin.away.length} still in town{kin.open ? ', may ask to come' : ''}.</Hint>}
    </Section>
  );
}
