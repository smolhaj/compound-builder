/**
 * Years > Works (sim/legacyWorks.ts): the three legacy works. For each: what it is and gives, its five stages, what is paid, the question it waits on
 * and the button that pays for the next stage. Nothing here starts by itself, and the price is on the button.
 */
import { useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { BLUEPRINTS, totalBill } from '../sim/blueprints';
import { orderCost } from '../sim/economy';
import { MATERIALS, type MaterialId } from '../sim/materials';
import { blueprintOf, holdReason, isFinished } from '../sim/construction';
import {
  EVENINGS, inscription, LEGACY, LEGACY_KINDS, LEGACY_TUNE, legacyOpen, legacyProblem, LOCAL, openChoice, payProblem, spareFor, stageDays, stageUsd, workLine, workName, worksOf,
  type Door, type LegacyAnswer, type LegacyKind, type LegacyWork, type Names, type Stone,
} from '../sim/legacyWorks';
import { Hint, Note, Section } from './hud/common';
import { btn, card, DIM, FS, TONE, usd } from './hud/style';
import { CatIcon } from './hud/catalogIcons';
import { useRunAct } from './hud/useRunAct';
import { pluralize } from '../sim/words';

/** What each work gives, in one plain line (the numbers are the rules': sim/legacyWorks.ts). */
const pct = (n: number): string => `${Math.round(n * 100)}%`;
const GIVES: Record<LegacyKind, string> = {
  stone_chapel: `Grief weighs ${pct(LEGACY_TUNE.GRIEF)} less. The table can vote here. The bell is an alarm: +${LEGACY.stone_chapel.warning} warning.`,
  county_library: `Children's lessons go ${pct(LEGACY_TUNE.LESSON)} faster. Each spring the vault makes up ${LEGACY_TUNE.SEED} seasons of heirloom seed.`,
  observatory: `The family's own forecast is right ${Math.round(LEGACY_TUNE.CAST * 100)} points more often. The gallery sees over the trees: +${LEGACY.observatory.warning} warning.`,
};
const MOMENT: Record<LegacyKind, string> = { stone_chapel: 'November 1: the bell is rung for the dead and the living.', county_library: 'A January night: the chronicle is read aloud.', observatory: 'August 12: the meteors, on the grass.' };

const STONES: Array<[Stone, string, string]> = [
  ['local', 'Stone off the place', `Fieldstone from your own ground: the footing and the walls cost ${pct(1 - LOCAL.USD)} less and take ${pct(LOCAL.DAYS - 1)} longer.`],
  ['cut', 'Cut limestone', 'Squared blocks by the truck from the county quarry: full price, the shortest time.'],
];
const NAMES: Array<[Names, string, string]> = [
  ['founders', 'Who began it', 'The name of the one who staked it.'],
  ['lost', 'The ones we lost', 'The names of the dead. At a chapel, grief weighs a little less still.'],
  ['hands', 'Everyone who worked', `No names, a count of hands. The neighbors who helped think better of you (+${LEGACY_TUNE.HANDS_GOODWILL}).`],
];
const DOORS: Array<[Door, string, string]> = [
  ['county', 'Open to the county', `Neighbors at home think better of you (+${LEGACY_TUNE.COUNTY_GOODWILL}, and +${LEGACY_TUNE.GOODWILL_YEAR} each year), and they come on its night.`],
  ['family', 'Kept for the family', `A quieter place: everyone here is a little prouder of it (+${LEGACY_TUNE.FAMILY_DOOR} morale).`],
];

function Pick<T extends string>({ title, list, value, onPick }: { title: string; list: Array<[T, string, string]>; value?: T; onPick: (v: T) => void }) {
  return <div style={{ margin: '5px 0' }}>
    <div style={{ fontSize: FS.small, color: DIM }}>{title}</div>
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      {list.map(([id, label, why]) => <button key={id} type="button" style={btn(value === id)} aria-pressed={value === id} title={why} onClick={() => onPick(id)}>{label}</button>)}
    </div>
    <div style={{ fontSize: FS.small, color: DIM, marginTop: 2 }}>{(list.find(([id]) => id === value) ?? null)?.[2] ?? list.map(([, l, w]) => `${l}: ${w}`).join(' ')}</div>
  </div>;
}

function Stages({ w, stage, done }: { w: LegacyWork; stage: number; done: boolean }) {
  return <div style={{ margin: '4px 0' }}>
    {BLUEPRINTS[w.kind].stages.map((st, i) => {
      const past = done || i < stage, now = !done && i === stage;
      return <div key={st.id} style={{ display: 'flex', gap: 6, fontSize: FS.small, padding: '1px 0', color: past ? DIM : now ? '#f0ead8' : DIM }}>
        <span style={{ width: 12, flex: 'none', color: past ? TONE.good : now ? '#d8c08a' : DIM }}>{past ? '✓' : now ? '▸' : '·'}</span>
        <span style={{ flex: 1 }}>{st.name}</span>
        <span style={{ flex: 'none', fontVariantNumeric: 'tabular-nums' }}>{w.paid > i ? 'paid' : usd(stageUsd(w, i))} · {pluralize(stageDays(w, i), 'day')}</span>
      </div>;
    })}
  </div>;
}

type Store = Pick<ReturnType<typeof useGameStore.getState>, 'game' | 'payLegacy' | 'answerLegacy' | 'select'>;
function WorkCard({ kind, g }: { kind: LegacyKind; g: Store }) {
  const game = g.game, [why, setWhy] = useState<string | null>(null);
  const { arm } = useRunAct(() => undefined);
  const w = worksOf(game).find(x => x.kind === kind), st = w ? game.structures.find(x => x.id === w.id) : undefined, d = LEGACY[kind];
  const total = d.stages.reduce((a, s) => a + s.usd, 0), days = d.stages.reduce((a, s) => a + s.days, 0);
  const answer = (x: LegacyAnswer) => setWhy(w ? g.answerLegacy(w.id, x) : null);
  const head = <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
    <CatIcon cat="legacy" kind={kind} size={36} />
    <div style={{ flex: 1, minWidth: 0 }}>
      <b>{w?.done ? cap(workName(game, w)) : d.name}</b>
      <div style={{ fontSize: FS.small, color: DIM }}>{w?.done ? `Finished in ${w.done.year} by ${w.done.by}. Begun by ${w.by}.` : w ? `Begun by ${w.by}. ${usd(w.spent)} of ${usd(d.stages.reduce((a, _s, i) => a + stageUsd(w, i), 0))} spent` : `${usd(total)} to the masons in five payments and about ${usd(materialsUsd(kind))} of materials, ${(days / 365 + 0.2).toFixed(1)} years or more`}</div>
    </div>
  </div>;
  if (!w || !st) {
    const off = legacyProblem(game, kind);
    return <div style={card(false)} data-testid={`work-${kind}`}>
      {head}
      <div style={{ fontSize: FS.small, margin: '4px 0' }}>{GIVES[kind]} <span style={{ color: DIM }}>{MOMENT[kind]}</span></div>
      <button type="button" style={{ ...btn(!off), width: '100%' }} disabled={!!off} onClick={() => arm(kind)}>{off ? `Not yet: ${off}` : `Choose the ground (first payment ${usd(d.stages[0].usd)})`}</button>
    </div>;
  }
  if (w.done) {
    const up = isFinished(st);
    return <div style={card(false)} data-testid={`work-${kind}`}>
      {head}
      <div style={{ fontSize: FS.small, margin: '4px 0', fontStyle: 'italic', color: '#d8c08a' }}>&ldquo;{inscription(game, w)}&rdquo;</div>
      <div style={{ fontSize: FS.small }}>{up ? GIVES[kind] : `Its roof is off, so it gives nothing for now. ${holdReason(game, st) ?? 'It is being mended.'}`} <span style={{ color: DIM }}>{MOMENT[kind]}{up ? ` ${EVENINGS[kind]}` : ''}</span></div>
      <div style={{ fontSize: FS.small, color: DIM }}>{w.door === 'county' ? 'The door is open to the county.' : 'The door is kept for the family.'} {usd(w.spent)} went into it.</div>
      <button type="button" style={{ ...btn(), marginTop: 4 }} onClick={() => g.select(w.id)}>Show it</button>
    </div>;
  }
  const q = openChoice(w, st.stage), pay = payProblem(game, w.id), cost = stageUsd(w, st.stage), hrs = blueprintOf(st).stages[st.stage]?.hours ?? 0, hold = holdReason(game, st);
  return <div style={card(true)} data-testid={`work-${kind}`}>
    {head}
    <Stages w={w} stage={st.stage} done={false} />
    <Note tone={q || (w.paid <= st.stage && pay) ? 'warn' : undefined}>{workLine(game, w)}</Note>
    {w.paid > st.stage && !q && <div style={{ fontSize: FS.small, color: DIM }}>The family&apos;s part: {Math.round(st.done)} of {Math.round(hrs)} hours.{hold && /^Waiting/.test(hold) ? ` ${hold}.` : ''}</div>}
    {w.paid <= 1 && <Pick title="Which stone?" list={STONES} value={w.stone} onPick={a => answer({ q: 'stone', a })} />}
    {st.stage >= 3 && <Pick title="Whose names go over the door?" list={NAMES} value={w.names} onPick={a => answer({ q: 'names', a })} />}
    {st.stage >= 3 && <Pick title="Who is the door open to?" list={DOORS} value={w.door} onPick={a => answer({ q: 'door', a })} />}
    {w.paid <= st.stage && <button type="button" style={{ ...btn(!pay), width: '100%', marginTop: 4 }} disabled={!!pay} onClick={() => setWhy(g.payLegacy(w.id))}>Pay the masons {usd(cost)}</button>}
    {w.paid <= st.stage && pay && <Note tone="warn">{cap(pay)}.</Note>}
    {why && <Note tone="warn">{cap(why)}.</Note>}
    <button type="button" style={{ ...btn(), marginTop: 4 }} onClick={() => g.select(w.id)}>Show it</button>
  </div>;
}
/** What the materials cost at the store today's list, to the nearest $1,000 (sim/buildCatalog.ts prices them the same way). */
const materialsUsd = (kind: LegacyKind): number => Math.round(orderCost(Object.entries(totalBill(BLUEPRINTS[kind])).filter(([m]) => MATERIALS[m as MaterialId].price !== null).map(([material, qty]) => ({ material: material as MaterialId, qty: qty as number }))) / 1000) * 1000;
const cap = (x: string) => x[0].toUpperCase() + x.slice(1);

export function LegacyPanel() { return <LegacyWorksView g={useGameStore()} />; }
/** The page for a given store state (the tests hand it one: a server render reads the store's first state). */
export function LegacyWorksView({ g }: { g: Store }) {
  const game = g.game, o = legacyOpen(game), spare = spareFor(game);
  return <Section title="Legacy works">
    {!o.open && <Note>{cap(o.why ?? '')}.</Note>}
    <Hint more={`Each stage is paid out of spare cash only: what is left over the living reserve, the crews' wages and a cushion of ${usd(LEGACY_TUNE.CUSHION)}. The masons go at their own pace and do not lay stone in deep winter. A work waits half built for as long as you like, and nobody starts or pays for one but you: not the steward, not the caretaker.`}>Three great works. One at a time; each takes years, and stands for good.</Hint>
    {o.open && <div style={{ fontSize: FS.small, color: DIM, margin: '2px 0 4px' }}>Spare cash today: {usd(spare)}</div>}
    {LEGACY_KINDS.map(k => <WorkCard key={k} kind={k} g={g} />)}
  </Section>;
}
