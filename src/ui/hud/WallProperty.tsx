/**
 * "Wall my property": pick a wall type once, see the whole closed property
 * line planned (length, creek bars, the road gate, cost, hours, how long),
 * confirm, and the family has the lot on their list (sim/propertyWall.ts).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { PlansOrderButton } from './SpendConfirm';
import { useGameStore } from '../../store/gameStore';
import { useWorldStore } from '../../store/worldStore';
import { CONTAINER_LOOKS, PERIMETER, isContainerKind, type ContainerLook, type PerimeterKind } from '../../sim/perimeter';
import { ROAD_GATE_W, WALL_CHOICES, planPropertyWall } from '../../sim/propertyWall';
import { compoundRegion } from '../../sim/fortress';
import { RING_SHAPES, type RingShape } from '../../sim/ringShape';
import { costPer100m, perimeterNote, perimeterTiers, plansNeedLines } from '../../sim/guidance';
import { eta, paceOf, slowHint, totalHoursLeft, weeksFor } from '../../sim/pace';
import { billText } from '../../sim/materials';
import { GateBollards } from './GateBollards';
import { Note } from './common';
import { btn, DIM, LINE, usd } from './style';
import { lengthText, perHundredFeet } from '../../sim/units';

export function WallProperty() {
  const g = useGameStore();
  const w = useWorldStore();
  const game = g.game;
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const [kind, setKind] = useState<PerimeterKind>('chain_link');
  const [laid, setLaid] = useState(false);
  const [look, setLook] = useState<ContainerLook>('black');
  /** 'line' walls the property line; any other value walls a compound of that shape around the family's buildings. */
  const [around, setAround] = useState<'line' | RingShape>('line');
  // the planner opens below the fold in a long panel: bring it into view the moment it opens
  useEffect(() => {
    if (open) panelRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [open]);
  // show the property line on the ground while planning; put it back as it was
  useEffect(() => {
    if (!open) return;
    const was = useWorldStore.getState().showBoundary;
    useWorldStore.getState().setShowBoundary(true);
    return () => useWorldStore.getState().setShowBoundary(was);
  }, [open]);
  const plan = useMemo(() => (open ? planPropertyWall(game, kind, w.siteGeo ?? {}, around === 'line' ? {} : { region: compoundRegion(game, w.siteGeo ?? {}, around, ROAD_GATE_W) }) : null), [open, game, kind, w.siteGeo, around]);
  const tiers = useMemo(() => perimeterTiers().map(t => ({ ...t, kinds: t.kinds.filter(k => WALL_CHOICES.includes(k)) })).filter(t => t.kinds.length), []);

  if (!open) {
    return <button style={{ ...btn(true), width: '100%', margin: '2px 0 6px' }} title="Trace the whole property line in one wall type: creek bars where the creek crosses, a gate on the road, cost and time shown first" onClick={() => { setLaid(false); setOpen(true); }}>Wall my property…</button>;
  }
  const pace = paceOf(game);
  const own = plan ? billText(Object.fromEntries(plan.own.map(o => [o.material, o.qty]))) : '';
  const weeks = plan ? weeksFor(totalHoursLeft(game) + (laid ? 0 : plan.hours), pace) : null;
  const note = perimeterNote(game, kind);
  const need = plansNeedLines(game);
  return <div ref={panelRef} style={{ scrollMarginTop: 8, border: `1px solid #d8c9a0`, borderRadius: 8, padding: 8, margin: '2px 0 8px', background: 'rgba(216,201,160,0.07)' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <b>Wall my property</b>
      <button style={{ ...btn(), padding: '1px 7px' }} onClick={() => setOpen(false)}>{laid ? 'Done' : 'Close'}</button>
    </div>
    {laid ? <>
      <Note tone="good">Laid out. The family builds it as the materials come in; the Defense tab's "Property line" check turns green when it is done.</Note>
      {need.length > 0 && <PlansOrderButton lines={need} />}
      <GateBollards />
    </> : <>
      <Note>One wall type for the whole line, or around a compound of the shape you pick. Pick it; the plan below updates.</Note>
      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'center', padding: '2px 0 4px' }}>
        <span style={{ flex: 1, color: DIM }}>Around</span>
        <button style={{ ...btn(around === 'line'), padding: '2px 7px' }} title="The whole property line (the Defense tab's line check reads it)" onClick={() => setAround('line')}>Property line</button>
        {RING_SHAPES.map(sh => <button key={sh.id} style={{ ...btn(around === sh.id), padding: '2px 7px' }} title={`A ${sh.name.toLowerCase()} compound around the family's buildings: ${sh.blurb}`} onClick={() => setAround(sh.id)}>{sh.name}</button>)}
      </div>
      {plan && <div style={{ borderTop: `1px solid ${LINE}`, borderBottom: `1px solid ${LINE}`, margin: '6px 0', padding: '6px 0' }}>
        <div style={{ color: DIM, fontSize: 12, marginBottom: 2 }}>The plan for {PERIMETER[kind].name.toLowerCase()} (chips below show $ per 100 ft):</div>
        {plan.runs.length === 0
          ? <Note tone="good">{plan.heldM > 0 ? 'The whole line is already held by what you have laid out.' : 'Nothing to lay out.'}</Note>
          : <>
            <div>Property line <b>{lengthText(plan.lineM)}</b>{plan.heldM > 0 && <span style={{ color: DIM }}> · {lengthText(plan.heldM)} already held</span>}</div>
            <div>New wall <b>{lengthText(plan.wallM)}</b></div>
            {plan.creekCrossings > 0 && <div>Creek bars at <b>{plan.creekCrossings}</b> crossing{plan.creekCrossings > 1 ? 's' : ''} ({lengthText(plan.barsM)})</div>}
            <div>{plan.gates > 0 ? <>Gate at the road <span style={{ color: DIM }}>· {plan.gateSpot?.onDrive ? 'where the driveway crosses the wall' : 'on the road side'}</span></> : <span style={{ color: DIM }}>No gate planned{plan.gateNote ? `: ${plan.gateNote}` : ''}</span>}</div>
            <div style={{ marginTop: 3 }}>Cost <b>{usd(plan.cost)}</b>{own ? <span style={{ color: DIM }}> + {own}</span> : null} · <b>{plan.hours.toLocaleString('en-US')} h</b> of work</div>
            <div style={{ color: DIM, fontSize: 12 }}>With everything else on the list: {eta(weeks)}.</div>
            {note && <Note tone="warn">{note}</Note>}
            {slowHint(game, weeks, pace, 10) && <Note tone="warn">{slowHint(game, weeks, pace, 10)}</Note>}
            {game.money < plan.cost && <Note tone="warn">You have {usd(game.money)}: the materials are bought as you can pay (Supplies: Order what the plans need).</Note>}
            <button style={{ ...btn(true), width: '100%', marginTop: 4 }} onClick={() => { if (g.wallProperty(kind, w.siteGeo ?? {}, around === 'line' ? undefined : around, isContainerKind(kind) ? look : undefined) > 0) setLaid(true); }}>Lay it out: {usd(plan.cost)}, {plan.hours} h</button>
          </>}
      </div>}
      {isContainerKind(kind) && <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'center', padding: '2px 0 4px' }}>
        <span style={{ flex: 1, color: DIM }}>Paint</span>
        {CONTAINER_LOOKS.map(l => <button key={l.id} style={{ ...btn(look === l.id), padding: '2px 7px' }} onClick={() => setLook(l.id)}>{l.name}</button>)}
      </div>}
      {tiers.map(t => <div key={t.id} style={{ marginBottom: 4 }}>
        <div style={{ fontSize: 12, color: DIM }} title={t.hint}>{t.title} <span style={{ opacity: 0.7 }}>· {t.hint}</span></div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginTop: 2 }}>
          {t.kinds.map(k => <button key={k} style={{ ...btn(k === kind), padding: '2px 6px', fontSize: 12 }} title={PERIMETER[k].blurb} onClick={() => setKind(k)}>{PERIMETER[k].name.replace(/ \(.*\)/, '')} <span style={{ opacity: 0.7 }}>{costPer100m(k) > 0 ? `$${(perHundredFeet(costPer100m(k)) / 1000).toFixed(1)}k` : 'labor'}</span></button>)}
        </div>
      </div>)}
    </>}
  </div>;
}
