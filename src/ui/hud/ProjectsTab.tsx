/** The Projects tab: what is under way, how long it will take and why it is slow, crews, fittings, hardening, lines, woods. */
import { LookSection } from './FinishPicker';
import { useEffect, useRef } from 'react';
import { useGameStore } from '../../store/gameStore';
import { BLUEPRINTS } from '../../sim/blueprints';
import { billText, type MaterialId } from '../../sim/materials';
import { orderCost, orderProblem, orderPrice } from '../../sim/economy';
import { ToolNeedsNote } from '../ToolsPanel';
import { handNote } from '../../sim/hands';
import { GATE_OF_KIND, gateNote } from '../../sim/runGates';
import { WOODGAS_KWH_PER_CORD, WOODGAS_USD, hasWoodgas, woodgasProblem, woodgasTended } from '../../sim/woodgas';
import { blockedReason, ROAD_SUFFIX, holdReason, isFinished, orderHold, progress } from '../../sim/construction';
import { isLegacyKind } from '../../sim/legacyDefs';
import { useDrawerStore } from '../../store/drawerStore';
import { CREW_RATE, CREW_SIZE, crewProblem, crewQuote, crewRate, CREW_WEEK, crewsFor, crewsOn } from '../../sim/crews';
import { fixBill, fixBlocked, fixDef, pendingFixes } from '../../sim/improvements';
import { KIT } from '../../game/buildkit/kit';
import { ResidentsLine } from '../QuartersPanel';
import { useSpendGuard } from './useSpendGuard';
import { FIT, FUEL_UNIT_L, fitProblem, plant, serviceOf, UTILITY, SPARE_FOR } from '../../sim/utilities';
import { HARDEN, HARDEN_IDS, type TierDef, hardenCost, hardenProblem, isBunkerRoom, protectionOf, tierOf } from '../../sim/hardening';
import { runFinished, runGrowth } from '../../sim/perimeter';
import { crewWeeksFor, eta, paceOf, slowHint, totalHoursLeft, weeksFor, weeksUntil } from '../../sim/pace';
import { hookupFix } from '../../sim/guidance';
import { hookupsFor, fitRows, needsHookup, drawLabel } from '../../sim/hookups';
import { lineRows, projectRows } from '../../sim/priority';
import { litersText } from '../../sim/format';
import { setBelt } from '../../sim/weekender';
import { CREW_DAY_USD, crewIdea, nextLongStay, nextStageOrder, weekendBudget, weekendsFor } from '../../sim/weekendPlan';
import { dayIndex } from '../../sim/state';
import { permitHold } from '../../sim/paperwork';
import { clearPlan } from '../../sim/clearStuck';
import { groupKeys, groupStuckRows, stuckRows, stuckSectionTitle, stuckShort } from '../../sim/stalls';
import { Clamp, Note, Row, Section } from './common';
import { DrillsCard } from './DrillsCard';
import { TONE, DIM, LINE, btn, usd } from './style';
import { pluralize } from '../../sim/words';
import { digLabel, digState, digVolumes } from '../../sim/dome/dig';
import { TIER, cellsOfKind, tierOfKind } from '../../sim/dome/tiers';
import { bunkerShellPct } from '../../sim/dome/bunkerLive';
import { blueprintOf } from '../../sim/construction';
import type { Structure } from '../../sim/state';

export function ProjectsTab() {
  const g = useGameStore();
  const { guard, node: guardNode } = useSpendGuard();
  const selSeen = useRef<string | null>(g.selected);   // (a selection that was already there when the drawer opened is not a click: the drawer opens at the top)
  useEffect(() => { if (!g.selected) selSeen.current = null; }, [g.selected]);
  const game = g.game;
  const sel = game.structures.find(s => s.id === g.selected) ?? game.structures.find(s => !isFinished(s)) ?? null;
  const pace = paceOf(game), left = totalHoursLeft(game), weeks = weeksFor(left, pace);
  const crewIds = (game.crews ?? []).map(c => c.target), crewWeeks = Math.max(0, ...crewIds.map(id => crewWeeksFor(game, id) ?? 0)), crewLeft = crewIds.length ? crewWeeks : 0;
  const selWeeks = sel && !isFinished(sel) ? weeksUntil(game, sel.id, pace) : null;
  const hint = left > 0 ? slowHint(game, weeks, pace) : null;
  const rows = projectRows(game), todo = needsHookup(game), stuck = stuckRows(game), stuckGroups = groupStuckRows(game, stuck), clearable = clearPlan(game);
  const openCrews = (game.crews ?? []).map(c => ({ ...c, kind: game.structures.find(x => x.id === c.target)?.kind ?? '' }));
  const wkPlan = game.weekend?.mode === 'split' ? weekendBudget(game) : null;
  const wkNext = wkPlan ? nextStageOrder(game, 1) : null, wkStay = wkPlan ? nextLongStay(game.clock.startDoy, game.clock.startYear, dayIndex(game.clock.t)) : null, wkCrew = wkPlan ? crewIdea(game) : null;
  return <>
    <DrillsCard />
    {wkPlan && <Section title="Weekend plan">
      <Row label="A month in town" value={<span style={{ color: wkPlan.net < 0 ? TONE.bad : wkPlan.net < 2000 ? TONE.warn : undefined }}>{wkPlan.net >= 0 ? '+' : '\u2212'}{usd(Math.abs(wkPlan.net))}</span>} title={`The jobs pay ${usd(wkPlan.wages)}; groceries and bills ${usd(wkPlan.living)}; the town ${wkPlan.rented ? 'rent' : 'house'} ${usd(wkPlan.town)}${wkPlan.caretaker ? `; the caretaker ${usd(wkPlan.caretaker)}` : ''}`} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 3 }}>
        <span style={{ color: DIM }}>Belt in town</span>
        <button style={btn(wkPlan.belt)} title={wkPlan.belt ? 'Back to ordinary weekdays' : `Cheaper upkeep and groceries (about ${usd(wkPlan.beltSaves)} a month) for a little less mood in town`} onClick={() => g.daily(d => setBelt(d, !wkPlan.belt))}>{wkPlan.belt ? 'Tight: loosen it' : `Tighten it (saves ~${usd(wkPlan.beltSaves)}/mo)`}</button>
      </div>
      {wkNext && <>
        <Row label="Order next" value={`${wkNext.name}: ${usd(wkNext.cost)}`} title={wkNext.stages.map(x => `${x.name} (${x.hours} h)`).join(', then ')} />
        <div style={{ fontSize: 12, color: DIM }}>{wkNext.stages.map(x => x.name).join(', then ')} · {wkNext.hours} h{weekendsFor(game, wkNext.hours) ? `, about ${weekendsFor(game, wkNext.hours)} weekends` : ''}</div>
        <button style={{ ...btn(), width: '100%', marginTop: 3 }} disabled={!!orderProblem(game, wkNext.lines)} title={orderProblem(game, wkNext.lines) ? 'Cannot order that now (money, or nobody delivering)' : 'A stage at a time keeps cash for the next one'} onClick={() => g.order(wkNext.lines)}>Order this stage ({usd(wkNext.cost)})</button>
      </>}
      {wkStay && <Row label="Next long stay" value={`${wkStay.name}, ${pluralize(wkStay.days, 'day')} from ${wkStay.label}`} title="More building than three ordinary weekends: have the next stage on site before it" />}
      {wkCrew && <button style={{ ...btn(), width: '100%', marginTop: 3 }} title={`${usd(CREW_DAY_USD)} a day for four, billed only for the hours they work; they build the weekdays while you are at the jobs`} onClick={() => g.hire(wkCrew.st.id)}>Hire a crew for the weekdays: ~{usd(wkCrew.usd)}, {wkCrew.weeks} week{wkCrew.weeks === 1 ? '' : 's'}</button>}
    </Section>}
    {(left > 0 || crewLeft > 0) && <Section title="Pace">
      {left > 0 && <Row label="Work left" value={`${Math.round(left).toLocaleString('en-US')} h`} />}
      {left > 0 && <Row label="At the family's pace" value={eta(weeks)} tone={weeks !== null && weeks > 26 ? 'warn' : undefined} title={`${Math.round(pace.perWeek)} effective hours of building a week`} />}
      {crewLeft > 0 && <Row label={`With the ${(game.crews ?? []).length === 1 ? 'crew' : 'crews'}`} value={eta(crewWeeks)} title="The longest of the hired crews, at four people on weekdays; they work alongside the family" />}
      {selWeeks !== null && sel && <Row label={`${KIT[sel.kind].name} done in`} value={eta(selWeeks)} title="Counting what the family finishes first, in the order of the list" />}
      {hint && <Clamp text={hint}><span style={{ color: TONE.warn }}>{hint}</span></Clamp>}
    </Section>}
      {rows.length > 1 && <Section title="Under way, in the order the family works">
        {rows.slice(0, 8).map((r, i) => <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 0', borderBottom: `1px solid ${LINE}` }}>
          <span style={{ flex: 1, cursor: r.kind === 'building' ? 'pointer' : 'default' }} title={r.blocked ?? undefined} onClick={() => r.kind === 'building' && g.select(r.id)}>
            {i === 0 && r.first ? '★ ' : ''}{r.kind === 'building' ? (KIT[r.name]?.name ?? r.name) : r.name} <span style={{ color: DIM, fontSize: 12 }}>{Math.round(r.pct * 100)}% · {Math.round(r.hours).toLocaleString('en-US')} h</span>
            {r.blocked && <div style={{ fontSize: 12, color: TONE.warn }}>{r.blocked}</div>}
            {r.kind === 'line' && (() => {
              // how long the family and hired crews need for a run (the crews side by side)
              const run = game.perimeter.find(x => x.id === r.id), n = crewsOn(game, r.id);
              if (!run || r.hours < 100) return null;
              const fam = weeksFor(r.hours, pace), cw = crewWeeksFor(game, r.id), more = crewsFor(game, run, 4);
              return <div style={{ fontSize: 12, color: DIM }}>
                Family: {eta(fam)}{cw !== null ? ` · ${n} ${n === 1 ? 'crew' : 'crews'}: ${eta(cw)}` : ''}
                {more > 0 && !crewProblem(game, run) && <> · <a style={{ color: TONE.good, cursor: 'pointer' }} title={`Wages come to about ${usd(crewQuote(run, 1, crewRate(game)).usd)} either way: more crews finish sooner, the bill is the same`} onClick={() => guard(crewQuote(run, 1, crewRate(game)).usd, () => { g.hire(r.id, more); })}>hire {more} {more === 1 ? 'crew' : 'crews'} ({eta(r.hours / (CREW_WEEK * (n + more)))})</a></>}
              </div>;
            })()}
          </span>
          {!(i === 0) && <button style={btn()} title="Put this ahead of everything else (the family still works on something else while it waits for materials)" onClick={() => g.setFocus(r.id)}>Work on this first</button>}
          {i === 0 && r.first && <button style={btn()} onClick={() => g.setFocus(null)}>Clear</button>}
        </div>)}
        {rows.length > 8 && <Note>…and {rows.length - 8} more.</Note>}
      </Section>}
      {(stuck.length > 0 || openCrews.length > 0) && <Section title={stuckSectionTitle(stuck.length, openCrews.length)}>
        {stuckGroups.slice(0, 6).map(x => <div key={x.key} data-testid="stuck-row" style={{ padding: '3px 0', borderBottom: `1px solid ${LINE}`, overflowWrap: 'anywhere' }}>
          <div><b>{x.label}</b>{x.count > 1 && <b> ×{x.count}</b>} <span style={{ color: TONE.warn }}>{x.count > 1 ? `have waited ${x.minDays === x.days ? pluralize(x.days, 'day') : `${x.minDays} to ${pluralize(x.days, 'day')}`} for ${x.what} each` : `has waited ${pluralize(x.days, 'day')} for ${x.what}`}</span></div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
            {x.lines && <button style={{ ...btn(true), whiteSpace: 'normal', textAlign: 'left' }} onClick={() => g.order(x.lines!, { for: groupKeys(x, stuck) })}>{x.count > 1 ? `Order all ${x.count}, ${usd(x.cost)}` : stuckShort({ ...x, lines: x.lines, escalated: false, others: 0 })}</button>}
            {x.at && <button style={btn()} onClick={() => g.select(x.at!)}>Open{x.count > 1 ? ' the oldest' : ''}</button>}
          </div>
        </div>)}
        {stuckGroups.length > 6 && <Note>…and {stuckGroups.length - 6} more kinds.</Note>}
        {clearable.ids.length > 0 && <div style={{ marginTop: 3 }}><button style={btn()} data-testid="clear-stuck" title="Take down the projects that have waited 60 days or more for materials. What was built into them comes back to the stockpile; the footing is lost." onClick={() => {
          if (window.confirm(`Clear ${pluralize(clearable.ids.length, 'stuck project')} (${clearable.names.slice(0, 4).join(', ')}${clearable.names.length > 4 ? ', and more' : ''})?\n${clearable.text ? `${clearable.text} (about ${usd(clearable.usd)}) goes back to the stockpile.` : 'Nothing was built into them yet.'} The footings are lost. This cannot be undone.`)) { const m = g.clearStuckProjects(); if (m) g.showToast(m); }
        }}>Clear stuck projects ({clearable.ids.length})</button></div>}
        {openCrews.map(c => <div key={c.id} data-testid="crew-row" style={{ padding: '3px 0', borderBottom: `1px solid ${LINE}`, display: 'flex', justifyContent: 'space-between', gap: 6 }}>
          <span>Crew on the {KIT[c.kind]?.name ?? c.kind} {(() => { const held = (() => { const st = game.structures.find(x => x.id === c.target); return st ? permitHold(game, st) : null; })(); return held ? <span style={{ color: DIM, fontSize: 12 }}>{held[0].toLowerCase()}{held.slice(1)} · ${Math.round(c.paid).toLocaleString('en-US')} so far</span> : <span style={{ color: DIM, fontSize: 12 }}>${Math.round(c.paid).toLocaleString('en-US')} so far</span>; })()}</span>
          <button style={btn()} onClick={() => g.select(c.target)}>Open</button>
        </div>)}
      </Section>}
      {todo.length > 0 && <Section title="Finished, but not working yet">
        {todo.slice(0, 6).map((t, i) => <div key={t.id + t.kind + i} style={{ padding: '3px 0', borderBottom: `1px solid ${LINE}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
            <span><b>{KIT[t.name]?.name ?? t.name}</b>: <span style={{ color: TONE.warn }}>{t.text}</span></span>
            <button style={btn()} onClick={() => g.select(t.id)}>Open</button>
          </div>
          <div style={{ fontSize: 12, color: DIM }}>{t.todo}</div>
          {(() => { const f = hookupFix(game, t); if (!f) return null; const a = f.act, off = a.type === 'order' ? orderProblem(game, a.lines) : null;
            return <button style={{ ...btn(!off), marginTop: 2 }} disabled={!!off} title={off ? (off === 'cannot_afford' ? 'Not enough cash' : 'Cannot order that now') : undefined}
              onClick={() => { if (a.type === 'order') g.order(a.lines); else g.setTool(a.type === 'tool' ? a.tool : a.type === 'stake' ? a.kind : null); }}>{f.label}</button>; })()}
        </div>)}
        {todo.length > 6 && <Note>…and {todo.length - 6} more.</Note>}
      </Section>}
      {!sel && !rows.length && !game.forestry.jobs.length && !todo.length && !stuck.length && !openCrews.length && <Note>Nothing under way. Stake something out from the Build tab.</Note>}
      {sel && (
        <Section title={KIT[sel.kind].name} flashKey={`struct:${sel.id}`}>
          <div ref={el => { if (el && g.selected === sel.id && selSeen.current !== sel.id) { selSeen.current = sel.id; el.scrollIntoView?.({ block: 'start' }); } }} />
          <Row label="Stage" value={sel.pre ? 'Came with the land' : isFinished(sel) ? 'Finished' : BLUEPRINTS[sel.kind].stages[sel.stage].name} />
          {!sel.pre && !isFinished(sel) && <DigLine st={sel} />}
          {sel.underDome && <div data-testid="bunker-under-dome-line"><Note>{sel.underDome.with ? 'Built with the dome: it shares the crater, so it takes about half the hours.' : 'Dug under the dome\'s floor with shoring: it takes longer than in the open.'}{sel.underDome.footFt > 0 ? ` Its deep footing takes the skirt ${sel.underDome.footFt} ft deeper.` : ''}</Note></div>}
          {isFinished(sel) && <ResidentsLine id={sel.id} />}
          <LookSection id={sel.id} />
          {(sel.fixes ?? []).length > 0 && <>
            {(sel.fixes ?? []).map(f => <div key={f.part} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginTop: 3 }}>
              <span style={{ color: DIM }} title={billText(fixBill(f))}>{fixDef(f).name} <span style={{ fontSize: 12 }}>({f.cond}, {f.hours} h)</span></span>
              <span style={{ color: f.done >= f.hours ? TONE.good : f.done > 0 ? '#eee' : f.cond === 'poor' ? TONE.bad : TONE.warn }}>{f.done >= f.hours ? 'done' : f.done > 0 ? `${Math.round(f.done / f.hours * 100)}%` : fixBlocked(game, sel, f) ? 'needs materials' : 'next up'}</span>
            </div>)}
            {pendingFixes(sel).some(f => fixBlocked(game, sel, f)) && (() => {
              const need: Partial<Record<MaterialId, number>> = {};
              for (const f of pendingFixes(sel)) if (!f.supplied) for (const [m, q] of Object.entries(fixBill(f)) as Array<[MaterialId, number]>) need[m] = (need[m] ?? 0) + q;
              const lines = (Object.entries(need) as Array<[MaterialId, number]>).map(([material, q]) => ({ material, qty: Math.max(0, q - game.stock[material]) })).filter(l => l.qty > 0);
              return lines.length > 0 && <button style={{ ...btn(), width: '100%', marginTop: 4 }} disabled={!!orderProblem(game, lines)} onClick={() => g.order(lines)}>Order the repair materials: {usd(orderPrice(game, lines))}</button>;
            })()}
            {pendingFixes(sel).some(f => f.part === 'roof') && <Note tone="warn">The roof leaks: the stove burns more to keep the house warm.</Note>}
            {pendingFixes(sel).some(f => f.cond === 'poor' && (f.part === 'wiring' || f.part === 'plumbing')) && <Note tone="warn">Unsafe {pendingFixes(sel).filter(f => f.cond === 'poor' && f.part !== 'roof' && f.part !== 'septic').map(f => f.part).join(' and ')}: shut off until it's redone.</Note>}
          </>}
          <div style={{ height: 6, background: '#333', borderRadius: 3, margin: '4px 0' }}>
            <div style={{ width: `${progress(sel) * 100}%`, height: '100%', background: '#c9b27a', borderRadius: 3 }} />
          </div>
          {!isFinished(sel) && <Note tone={holdReason(game, sel) ? 'warn' : undefined}>{holdReason(game, sel) ?? `${Math.round(progress(sel) * 100)}% done`}</Note>}
          {isLegacyKind(sel.kind) && <button style={{ ...btn(), marginBottom: 3 }} onClick={() => useDrawerStore.getState().showPage('chronicle', 'works')}>Open the works (Years)</button>}
          <ToolNeedsNote game={game} st={sel} />
          {!isFinished(sel) && handNote(game, sel.kind) && <Note tone="warn"><span data-testid="hand-note">{handNote(game, sel.kind)}</span></Note>}
          {(!isFinished(sel) || pendingFixes(sel).length > 0) && (() => {
            const crew = game.crews.find(c => c.target === sel.id), q = crewQuote(sel), why = crewProblem(game, sel);
            return crew
              ? <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 4 }}>
                  <span style={{ color: DIM }}>Crew of {CREW_SIZE} on it · ${Math.round(crew.paid).toLocaleString('en-US')} so far</span>
                  <button style={btn()} onClick={() => g.dismiss(crew.id)}>Send home</button>
                </div>
              : <>
                {!why && !isFinished(sel) && blockedReason(game, sel) && <Note tone="warn">{blockedReason(game, sel) === holdReason(game, sel) && /permit/i.test(blockedReason(game, sel)!)
                  ? 'A crew would stand idle (billing nothing) until the permit clears.'
                  : isLegacyKind(sel.kind) && orderHold(game, sel)
                  ? 'The masons set the pace here: a crew would stand idle (billing nothing) until the stage is paid and their days are in.'
                  : blockedReason(game, sel)!.endsWith(ROAD_SUFFIX)
                  ? 'The materials are at the road. A crew carries them in first, on its own hours; a gravel drive ends the carrying.'
                  : `Still need ${blockedReason(game, sel)!.replace(/^Waiting for /, '')}: order first, a crew would stand idle (billing nothing).`}</Note>}
                <button style={{ ...btn(), width: '100%', marginTop: 4 }} disabled={!!why} title={why ?? `${CREW_SIZE} workers at $${CREW_RATE}/h, weekdays 8 to 5; you still buy the materials`} onClick={() => guard(q.usd, () => g.hire(sel.id))}>
                  Hire a crew{!why && !isFinished(sel) && blockedReason(game, sel) ? ' anyway' : ''}: ~{usd(q.usd)}, about {q.weeks} week{q.weeks > 1 ? 's' : ''}
                </button>
                {guardNode}
              </>;
          })()}
          {(!isFinished(sel) || pendingFixes(sel).length > 0) && !game.crews.some(c => c.target === sel.id) && game.money < crewQuote(sel).usd && !crewProblem(game, sel) && (() => {
            const wk = Math.floor(game.money / (CREW_RATE * CREW_SIZE * 45));
            return <Note tone="warn">Money for about {wk} week{wk === 1 ? '' : 's'} of a crew; they go home when it runs out.</Note>;
          })()}
          {isFinished(sel) && (() => {
            const p = plant(game), sv = serviceOf(game, p, sel.id);
            const job = (k: 'plumb' | 'wire') => game.utilities.fittings.find(f => f.building === sel.id && f.kind === k);
            const show = fitRows(sel.kind, sv.wired || !!job('wire'), sv.plumbed || !!job('plumb'));
            const hooks = hookupsFor(game, sel, p).filter(h => h.state !== 'done');
            const row = (k: 'plumb' | 'wire', label: string, on: boolean) => {
              const j = job(k), why = fitProblem(game, p, sel, k);
              const h = hooks.find(x => x.kind === k);
              return <div style={{ marginTop: 3 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ color: DIM }}>{label}</span>
                  {j || on ? <span style={{ color: on || j!.finishedAt ? TONE.good : undefined }}>{on ? 'working' : j!.finishedAt ? 'fitted, but not connected' : `${Math.round((j!.done / j!.hours) * 100)}%`}</span>
                    : <button style={btn(!why)} disabled={!!why} title={why ?? `${FIT[k].hours} h · ${billText(FIT[k].materials)}`} onClick={() => g.fit(sel.id, k)}>{k === 'plumb' ? 'Plumb it' : 'Wire it'}</button>}
                </div>
                {/* a greyed button always says why, in text: a tooltip is not enough */}
                {!j && !on && h && <div style={{ fontSize: 12, color: h.state === 'ready' ? TONE.warn : TONE.bad, marginTop: 1 }}>{h.text}. {h.todo}</div>}
                {!j && !on && !h && why && <div style={{ fontSize: 12, color: DIM, marginTop: 1 }}>{why}</div>}
              </div>;
            };
            return <>
              {show.plumb && row('plumb', 'Running water', sv.plumbed)}
              {show.wire && row('wire', 'Electric', sv.wired)}
              {hooks.filter(h => h.kind !== 'wire' && h.kind !== 'plumb').map(h => <div key={h.kind} style={{ marginTop: 3 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><span style={{ color: DIM }}>{h.label}</span><span style={{ color: TONE.bad }}>{h.text}</span></div>
                <div style={{ fontSize: 12, color: DIM }}>{h.todo}</div>
                {h.tool && <button style={{ ...btn(), marginTop: 2 }} onClick={() => g.setTool(h.tool)}>{drawLabel(h.tool)}</button>}
              </div>)}
              {sel.kind === 'battery_shed' && <Row label="Charge" value={`${Math.round(game.utilities.report.batteryPct * 100)}%`} title="Yesterday's battery state of charge" />}
              {sel.kind === 'generator_shed' && <Row label="Fuel on hand" value={litersText(game.stock.fuel * FUEL_UNIT_L)} />}
              {sel.kind === 'generator_shed' && <WoodgasLine />}
              {GATE_OF_KIND[sel.kind] && gateNote(game, GATE_OF_KIND[sel.kind]!) && <Note tone="warn"><span data-testid="gate-note">{gateNote(game, GATE_OF_KIND[sel.kind]!)}</span></Note>}
              {sel.kind.startsWith('bunker_') && <Note>{game.structures.some(x => x.kind === 'bunker_plant' && isFinished(x)) ? 'The plant room supplies air, power and water to the bunker: no cable or pipe to run.' : 'The bunker\'s air, power and water come from the plant room: build it (Build, Underground).'}</Note>}
              {(sv.wired || UTILITY[sel.kind]?.water?.needsPower) && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 3 }}>
                <span style={{ color: DIM }}>Breaker: {game.utilities.off.includes(sel.id) ? 'off' : game.utilities.lit.includes(sel.id) ? 'on' : 'on, no power'}</span>
                <button style={btn()} onClick={() => g.setBreaker(sel.id, game.utilities.off.includes(sel.id))}>{game.utilities.off.includes(sel.id) ? 'Switch on' : 'Switch off'}</button>
              </div>}
              {game.utilities.fried.includes(sel.id) && <button style={{ ...btn(true), marginTop: 3 }} title={`Fried by the EMP: needs a spare ${SPARE_FOR[sel.kind]} and a hardware kit`} onClick={() => g.fixFried(sel.id)}>Replace the fried {SPARE_FOR[sel.kind]} ({game.stock[SPARE_FOR[sel.kind]] >= 1 ? 'spare on hand' : 'no spare'})</button>}
              {game.utilities.broken.includes(sel.id) && <button style={{ ...btn(true), marginTop: 3 }} onClick={() => g.repairPump(sel.id)}>{sel.kind === 'generator_shed' ? 'Repair the generator (half a hardware kit)' : 'Repair the pump (1 hardware kit)'}</button>}
            </>;
          })()}
        </Section>
      )}
      {sel && isBunkerRoom(sel.kind) && isFinished(sel) && (
        <Section title="Hardening">
          {(() => {
            const p = protectionOf(sel);
            return <>
              <Row label="Fallout (PF)" value={p.pf.toLocaleString('en-US')} />
              <Row label="EMP survival" value={`${Math.round(p.empSurvive * 100)}%`} />
              <Row label="Air" value={p.filter === 'none' ? 'unfiltered' : p.filter === 'dust' ? 'dust filtered' : p.filter === 'gas' ? 'gas-tight' : 'overpressure'} />
              <Row label="Blast" value={`${p.psi} psi`} />
            </>;
          })()}
          {HARDEN_IDS.map(id => {
            const t = tierOf(sel, id), job = game.hardenJobs.find(j => j.building === sel.id && j.upgrade === id && j.finishedAt === null);
            const next = t < 3 ? (HARDEN[id].tiers as readonly TierDef[])[t] : null, why = hardenProblem(game, sel, id);
            const cost = next ? hardenCost(sel.kind, id, (t + 1) as 1 | 2 | 3) : null;
            const buy = cost ? Object.entries(cost.materials).map(([material, qty]) => ({ material: material as MaterialId, qty: qty as number })) : [];
            return <div key={id} style={{ marginTop: 6, paddingTop: 4, borderTop: `1px solid ${LINE}` }}>
              <Row label={HARDEN[id].name} value={`${t ? HARDEN[id].tiers[t - 1].name : 'none'}${job ? ` → ${Math.round((job.done / job.hours) * 100)}%` : ''}`} />
              {next && !job && <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
                <button style={btn()} disabled={!!why} title={`${next.blurb} · ${cost!.hours} h`} onClick={() => g.harden(sel.id, id)}>{next.name} ~{usd(orderCost(buy))}</button>
                <button style={btn()} disabled={!!why} title="Order this tier for every room of the bunker" onClick={() => g.harden(sel.id, id, true)}>Whole bunker</button>
              </div>}
            </div>;
          })}
        </Section>
      )}
      {game.perimeter.some(r => !runFinished(r) || runGrowth(r, game.clock.t) < 1) && (
        <Section title="Lines going in">
          {lineRows(game).slice(0, 6).map(r => <Row key={r.key} label={r.label} value={r.value} />)}
        </Section>
      )}
      {game.forestry.jobs.length > 0 && (
        <Section title="Woods">
          {(['marked', 'felled', 'bucked'] as const).map(st => {
            const n = game.forestry.jobs.filter(j => j.stage === st).length;
            return n ? <Row key={st} label={st === 'marked' ? 'Marked to fell' : st === 'felled' ? 'Down, to buck' : 'Bucked, to skid'} value={n} /> : null;
          })}
        </Section>
      )}

  </>;
}

/** A dome's ground works, in words: what the crew is doing now (the crater, the utilities, the skirt, the backfill) and how much dirt there is. */
export function DigLine({ st }: { st: Structure }) {
  const game = useGameStore(g => g.game);
  const tier = tierOfKind(st.kind);
  if (!tier) return null;
  const hrs = blueprintOf(st).stages[st.stage]?.hours ?? 1, d = digState(tier, st.stage, st.done / hrs, st.supplied), cells = cellsOfKind(st.kind) ?? TIER[tier].cells;
  const shell = bunkerShellPct(game, st.id);
  return <div data-testid="dome-dig-line"><Note>{digLabel(tier, d, d.phase === 'excavation' ? digVolumes(tier, cells, d.depthFt) : undefined)}</Note>
    {shell !== null && <Note tone={st.stage === 2 && shell < 100 ? 'warn' : undefined}><span data-testid="dome-bunker-shell">Bunker shell: {shell} percent{shell < 100 ? ' (the crater is not backfilled until its walls and roof stand)' : ''}</span></Note>}</div>;
}

/** The generator's wood-gas unit (sim/woodgas.ts): a Mechanics 4 hand fits it; it burns the woodpile for power. */
export function WoodgasLine() {
  const game = useGameStore(g => g.game), fit = useGameStore(g => g.fitWoodgas);
  const why = woodgasProblem(game);
  if (hasWoodgas(game)) {
    return <div data-testid="woodgas-line"><Row label="Wood-gas unit" value={woodgasTended(game) ? 'running on firewood first' : 'idle: no Mechanics 4 hand here'} />
      <Note>{`A face cord of seasoned wood makes about ${WOODGAS_KWH_PER_CORD} kWh. It draws the same woodpile as the stove.`}</Note></div>;
  }
  return <div data-testid="woodgas-line">
    <button style={{ ...btn(!why), width: '100%', marginTop: 3 }} disabled={!!why} title={why ?? 'Runs the generator on firewood while a mechanic tends it'} onClick={() => fit()}>Fit a wood-gas unit: {usd(WOODGAS_USD)}</button>
    {why && <Note>{why}</Note>}
  </div>;
}
