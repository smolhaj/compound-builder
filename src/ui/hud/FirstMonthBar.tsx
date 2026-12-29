/**
 * The first-month helpers under the What-to-do card and at the top of the Build drawer (docs/review/PLAY_FINDINGS.md, early-game session):
 * "Your house is ready about May 14" once the home is ordered or going up (sim/homeEta.ts), and one "Fix the basics" button that buys the
 * staples, books the motel and hires the crew in one costed confirm (sim/fixBasics.ts).
 */
import { useMemo, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { homeEta } from '../../sim/homeEta';
import { applyFixBasics, fixBasicsDuplicatesRow, fixBasicsLabel, fixBasicsPlan, fixBasicsReason } from '../../sim/fixBasics';
import { todoKey } from '../../sim/whatToDo';
import { T, tv } from './tokens';

const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

/** The house ETA line alone (the What-to-do card puts it on top, where the reassurance is). */
export function HomeEtaLine() {
  const game = useGameStore(s => s.game), k = todoKey(game);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const eta = useMemo(() => homeEta(game), [k]);
  if (!eta) return null;
  return <div data-testid="home-eta" title={etaTip(eta)} style={{ color: tv.color('text'), fontSize: tv.font('sm') }}>{eta.line}<EtaNote eta={eta} /></div>;
}

/** What the date waits for, in dim small print under it: a late load, or goods a later stage wants that are not ordered yet. */
const EtaNote = ({ eta }: { eta: NonNullable<ReturnType<typeof homeEta>> }) => (eta.note ? <div data-testid="home-eta-note" style={{ color: tv.color('dim'), fontSize: tv.font('fine') }}>{eta.note}</div> : null);

const etaTip = (eta: NonNullable<ReturnType<typeof homeEta>>) => `${eta.hoursLeft} hours of work left${eta.permitDays ? `, ${eta.permitDays} days of county review` : ''}${eta.deliveryDays ? `, materials due in ${eta.deliveryDays} days` : ''}; ${eta.crewed ? 'a hired crew of four' : 'the family'} at about ${eta.perWeek} hours a week. An estimate.`;

/** The ETA (unless `eta` is false) and the Fix the basics button with its confirm. */
/** `rows`: the rows the What-to-do card shows; when they already offer every step (staples, motel, crew) as their own buttons the combined one is not shown a second time. */
export function FirstMonthBar({ eta: showEta = true, rows = [] }: { eta?: boolean; rows?: readonly { act?: { act: { type: string; kind?: string; tab?: string; lines?: readonly import('../../sim/state').OrderLine[] } } }[] } = {}) {
  const g = useGameStore(), game = g.game;
  const [asking, setAsking] = useState(false), [said, setSaid] = useState<string | null>(null);
  // worked out again only when something that changes the answer does (the day, a build, an order, a crew, the cash in 50s)
  const k = todoKey(game);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const eta = useMemo(() => homeEta(game), [k]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => fixBasicsPlan(game), [k]);
  const dup = fixBasicsDuplicatesRow(plan, rows), steps = dup ? [] : plan.steps;
  const btn = (primary: boolean) => ({ fontFamily: 'inherit', fontSize: tv.font('sm'), fontWeight: T.weight.semi, cursor: 'pointer', borderRadius: tv.radius('control'), padding: '4px 9px', lineHeight: 1.25, textAlign: 'left' as const,
    border: `1px solid ${primary ? tv.color('accent') : T.color.lineStrong}`, background: primary ? tv.color('accent') : tv.color('control'), color: primary ? tv.color('onAccent') : tv.color('text') });
  const go = () => { let note = ''; g.money(d => { note = applyFixBasics(d).note; return null; }); setAsking(false); setSaid(note); setTimeout(() => setSaid(null), 6000); };
  if ((!eta || !showEta) && !steps.length && !said) return null;
  return (
    <div data-testid="first-month" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {eta && showEta && <div data-testid="home-eta" title={etaTip(eta)} style={{ color: tv.color('text'), fontSize: tv.font('sm') }}>{eta.line}<EtaNote eta={eta} /></div>}
      {steps.length > 0 && !asking && <div style={{ borderTop: `1px solid ${T.color.line}`, paddingTop: 8, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}><div data-testid="fix-basics-why" style={{ color: tv.color('text'), fontSize: tv.font('sm') }}>{fixBasicsReason(plan)}</div><button type="button" data-testid="fix-basics" onMouseDown={e => e.preventDefault()} onClick={() => { setSaid(null); setAsking(true); }} style={btn(false)} title="Staples for the shelf, a motel for anyone outside, and the crew for the house, in one go">{fixBasicsLabel(plan)}</button></div>}
      {asking && steps.length > 0 && <div data-testid="fix-basics-confirm" style={{ border: `1px solid ${T.color.lineStrong}`, borderRadius: tv.radius('control'), padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 4, fontSize: tv.font('sm') }}>
        {plan.steps.map(x => <div key={x.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{x.label}</span><span style={{ flex: 'none' }}>{usd(x.usd)}</span></div>)}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, borderTop: `1px solid ${T.color.line}`, paddingTop: 4, fontWeight: T.weight.semi }}><span>Total</span><span data-testid="fix-basics-total">{usd(plan.total)}</span></div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" data-testid="fix-basics-go" onMouseDown={e => e.preventDefault()} onClick={go} style={btn(true)}>Do it ({usd(plan.total)})</button>
          <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => setAsking(false)} style={btn(false)}>Not now</button>
        </div>
      </div>}
      {said && <div data-testid="fix-basics-said" style={{ color: tv.color('dim'), fontSize: tv.font('fine') }}>{said}</div>}
    </div>
  );
}
