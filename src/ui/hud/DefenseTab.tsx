/** The Defense tab: score, the property line (with "Wall my property"), upgrades, lights, towers, readiness checks. */
import { sentenceName } from '../../sim/kindName';
import { hourLabel } from '../../sim/clockText';
import { useState } from 'react';
import { waterLines } from '../../sim/waterWorks';
import { yardLines } from '../../sim/vehicleYard';
import { terrainDefense } from '../../sim/terrainFx';
import { drainageLines } from '../../sim/drainage';
import { retainingLines } from '../../sim/retaining';
import { HAZARD_NAME, WORKS, allRisks, hazardsOn, oddsText, riderPrice, workPrice, workProblem } from '../../sim/terrainHazards';
import { spotsText } from '../../sim/format';
import { LightDiscipline } from '../LightDiscipline';
import { VISIBILITY_NAME, lightsOutReason, visibilityOf } from '../../sim/blackout';
import { lightLinesOf } from '../../sim/opsec';
import { useGameStore } from '../../store/gameStore';
import { useWorldStore } from '../../store/worldStore';
import { defenseReport, type Check } from '../../sim/defenseReport';
import { setGuard } from '../../sim/pets';
import { MATERIALS, type MaterialId } from '../../sim/materials';
import { orderCost } from '../../sim/economy';
import { PERIMETER, RAZOR, SALVAGE, UPGRADE_NEXT, runBill, runFinished, runHours, upgradeProblem, wallLength } from '../../sim/perimeter';
import { STRUCTURE_SALVAGE, isFinished as structFinished } from '../../sim/construction';
import { AI_MODULE, ARMORY_LIGHTS, LIGHT_MODES, LIGHT_MODE_NAME, aiModulesUsed, hasAiSensor, lightList, lightMode, lightsOf } from '../../sim/lights';
import { floodTowerIds, TOWERS, TOWER_NEXT, highBonus, highShare, isTower, towerBill, towerUpgradeProblem } from '../../sim/towers';
import { ungatedCrossings } from '../../sim/roadGate';
import { razorBill, razorHours, razorProblem } from '../../sim/razor';
import { bridgeDown, rebuildQuote, roadBridgeOf, roadLine } from '../../sim/roadFx';
import { clearQuote, corridorLines } from '../../sim/corridors';
import { canHostWalkway, walkOn, walkwayBill, walkwayProblem } from '../../sim/walkway';
import { firstWinter, sinceHit } from '../../sim/adaptive';
import { adaptOf, postureOf } from '../../sim/encounters';
import { lookVsStrength, reputation } from '../../sim/reputation';
import { dayIndex } from '../../sim/state';
import { Group, Hint, Note, Row, Section } from './common';
import { armsReadout, cullAmmo } from '../../sim/armsKeeping';
import { CALIBER } from '../../sim/armory';
import { repairLine, watchcraftReadout } from '../../sim/watchcraft';
import { readiness } from '../../sim/courses';
import { MAX_GUARDS, WAGE, dismissGuard, guardCount, guardMonthUsd, guardPosture, guardProblem, type WageTier } from '../../sim/guards';
import { INSIDER, isVetted, loyaltyOf, loyaltyWord, startVet, vetProblem } from '../../sim/insider';

const DRILL_NAME = ['', 'weekly drills', 'drills twice a week', 'drills three times a week'] as const;
import { TONE, DIM, btn, usd } from './style';
import { WallProperty } from './WallProperty';
import { FortifyRing } from './FortifyRing';
import { HouseHardening } from './HouseHardening';
import { WallTopsPanel } from './WallTopsPanel';
import { GateSecurityPanel } from './GateSecurityPanel';
import { CommunityPanel } from './CommunityPanel';
import { Page } from './SubPages';
import { RoadSection } from '../RoadPanel';
import { pluralize } from '../../sim/words';
import { lengthText } from '../../sim/units';

/** One checklist line: a tick or a cross, what it is, and why. */
function CheckRow({ c }: { c: Check }) {
  const money = useGameStore(s => s.money);
  const dog = c.id.startsWith('dog:') ? c.id.slice(4) : null;
  return <div title={c.detail} style={{ display: 'flex', gap: 6, padding: '2px 0', alignItems: 'baseline' }}>
    <span style={{ color: TONE[c.tone], width: 14, textAlign: 'center' }}>{c.ok ? '✓' : '✕'}</span>
    <span style={{ flex: 1 }}>{c.label}</span>
    <span style={{ color: DIM, fontSize: 12, textAlign: 'right', maxWidth: '55%', overflowWrap: 'anywhere' }} title={c.detail}>{c.detail}</span>
    {dog && <button style={{ ...btn(), padding: '1px 6px', fontSize: 12 }} title="Put this dog on a post at the line, or keep it inside with the family" onClick={() => money(g => { const d = g.dogs.find(x => x.id === dog); return d ? setGuard(g, dog, !d.guard) : null; })}>{c.detail.startsWith('on the post') ? 'bring in' : 'post'}</button>}
  </div>;
}

/** Hardcore only: why the crews are getting bigger and what the first winter will take (sim/adaptive.ts), so it reads as a world that learns. */
function HardcoreNotes() {
  const game = useGameStore(s => s.game);
  const a = adaptOf(game), since = sinceHit(game), w = firstWinter(game);
  const winterOver = !w || dayIndex(game.clock.t) > w.thaw;
  return <>
    {!!game.disaster.kind && <Row label="How the crews have adapted" value={a <= 0 ? 'nothing yet' : `${Math.round(a * 100)}%`} tone={a >= 0.67 ? 'bad' : a > 0 ? 'warn' : 'good'} title="Hardcore: after the first year, the better a place is defended, the more the crews that come for it have prepared" />}
    <Hint more={since <= 365 || a <= 0
      ? 'From the second year on, the crews that come for a well-defended place come bigger, better armed and more often, and may test the wire with a pair of men first. A weak place draws no such attention.'
      : 'The crews that still come have learned from the ones who failed: more of them, better armed, more often. Walls and rifles buy time, not immunity: keep adding to them.'}>{since <= 365 || a <= 0 ? 'Hardcore: raiders adapt.' : 'Word has spread that this place is hard to take.'}</Hint>
    {!winterOver && <Hint tone="warn" more="The first winter after the hit brings a deep freeze that burns the woodpile and the fuel, then a thaw that spoils fresh and frozen food. Stock up on wood and fuel, and eat the fresh food first.">Hardcore: a hard first winter is coming.</Hint>}
  </>;
}

/** Defense and preparedness: a score, whether the place is walled in, what's built, and how ready it is for other trouble. */
function GuardsSection() {
  const game = useGameStore(s => s.game);
  const money = useGameStore(s => s.money);
  const [msg, setMsg] = useState<string | null>(null);
  const n = guardCount(game), why = guardProblem(game), p = guardPosture(game), last = game.guards?.lastQuit;
  const wage = game.guards?.wage ?? 'fair', vetNew = !!game.guards?.vetNew;
  const month = guardMonthUsd(game, 1).toLocaleString('en-US');
  const setG = (f: (g: NonNullable<typeof game.guards>) => void) => money(d => { f(d.guards ??= { staff: [], days: 0, paid: 0, collapseDays: 0, lastQuit: null }); return null; });
  return <Section title="Security staff">
    <Row label="Guards at the gate" value={n + ' of ' + MAX_GUARDS + (n ? ' · $' + guardMonthUsd(game, n).toLocaleString('en-US') + ' a month' : '')} title="Contract guards from an agency: each adds a fighter at the gate and warning on the road. They leave when the money runs out, or if the world collapses for good (banks and law both below 25% for a week)." />
    {n > 0 && <Hint more="Each guard works one 8-hour shift; only the one on shift counts. With a hardened gate house they bunk in it, otherwise they park their cars at the drive. In a permanent collapse (banks and law gone for a week) they leave one by one.">{p.fighters ? '+' + p.fighters + ' fighter, +' + p.detection + ' warning at the gate now' : 'nobody on shift this hour'}</Hint>}
    {game.guards?.staff.map(g => {
      const l = Math.round(loyaltyOf(g)), vp = vetProblem(game, g.id);
      const state = isVetted(g) ? 'cleared: loyal for good' : g.vet === 'pending' ? `check back in ${Math.max(1, Math.ceil((g.vetDue ?? 0) - game.clock.t))} d` : g.vet === 'flagged' ? 'check found something' : 'not vetted';
      return <div key={g.id} data-testid="guard-row" style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, padding: '2px 0' }}>
        <span style={{ flex: 1 }} title={`Loyalty ${l}: ${loyaltyWord(l)}. Low pay and low loyalty make an unvetted man easy to buy; a cleared man cannot be.`}>{g.name} · {hourLabel(g.shift)} · <span style={{ color: l >= 55 ? TONE.good : l >= 40 ? TONE.warn : TONE.bad }}>{loyaltyWord(l)} ({l})</span> · <span style={{ color: isVetted(g) ? TONE.good : g.vet === 'flagged' ? TONE.bad : DIM }}>{state}</span></span>
        <button style={{ ...btn(!vp), padding: '1px 6px', fontSize: 12 }} disabled={!!vp} title={vp ?? `Background check: $${INSIDER.VET_COST} and ${pluralize(INSIDER.VET_DAYS, 'day')}. It finds a man working for someone else nine times in ten; a cleared man is loyal for good.`} onClick={() => setMsg(money(d => startVet(d, g.id)))}>Vet · ${INSIDER.VET_COST}</button>
        <button style={{ ...btn(true), padding: '1px 6px', fontSize: 12 }} onClick={() => money(d => { dismissGuard(d, g.id); return null; })}>Let go</button>
      </div>;
    })}
    {last && n === 0 && <Note tone="warn">{last.name} was the last to quit (day {last.day}). The guards are gone for good.</Note>}
    {last && n > 0 && <Note tone="warn">{last.name} quit on day {last.day}; {n} left.</Note>}
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12 }} title="Pay against the agency rate. Below it, loyalty falls and an unvetted guard can be bought; above it, loyalty rises. Cleared guards are loyal either way.">
      <span style={{ color: DIM }}>Wage</span>
      {(Object.keys(WAGE) as WageTier[]).map(w => <button key={w} style={{ ...btn(wage === w), padding: '1px 6px', fontSize: 12, whiteSpace: 'nowrap' }} onClick={() => setG(G => { G.wage = w; })}>{WAGE[w].name}</button>)}
      <label style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }} title={`Order a background check on every new hire (+$${INSIDER.VET_COST}, ${pluralize(INSIDER.VET_DAYS, 'day')})`}><input type="checkbox" checked={vetNew} onChange={e => setG(G => { G.vetNew = e.target.checked; })} /> Vet new hires</label>
    </div>
    <div style={{ display: 'flex', gap: 6 }}>
      <button style={{ ...btn(!why), flex: 1 }} disabled={!!why} title={why ?? 'Hire one: $' + month + ' a month' + (vetNew ? ' plus the background check' : '')} onClick={() => setMsg(useGameStore.getState().hireGuard())}>Hire a guard · ${month}/mo{vetNew ? ` + $${INSIDER.VET_COST} check` : ''}</button>
    </div>
    {n > 0 && game.guards.staff.some(g => !isVetted(g)) && <Hint tone="warn" more="An unvetted guard can be a crew's plant, or bought if his loyalty is low. He can leak the layout, open the gate for a raid (no wall stops that) or steal. A cleared guard, or a lone guard you take in at the end, is loyal for good.">{game.guards.staff.filter(g => !isVetted(g)).length} unvetted: an insider is possible.</Hint>}
    {(msg || (why && n === 0)) && <Note tone="warn">{msg ?? why}</Note>}
  </Section>;
}

/** Light discipline and stealth, folded with a one-line summary (how seen from the road, whether the lights are out). */
function LightGroup() {
  const game = useGameStore(s => s.game);
  const vis = visibilityOf(lightLinesOf(game).reduce((a, l) => a + l.points, 0)), out = lightsOutReason(game);
  return <Group id="def-lightdisc" title="Light discipline and stealth" extra={`${VISIBILITY_NAME[vis]}${out ? ' · lights out' : ''}`} defaultOpen={false}><LightDiscipline bare /></Group>;
}

/** What the county road says about the place (sim/reputation.ts): how hard it looks, the neighbors' read of it, and the drivers. */
function ReputationSection() {
  const game = useGameStore(s => s.game);
  const r = reputation(game, postureOf(game)), drive = useWorldStore(w => w.siteGeo?.drive);
  const tone = r.hard >= 0.4 ? TONE.good : DIM;
  return <Section title="Reputation on the county road">
    <Row label="From the road" value={`${r.label}, ${Math.round(r.hard * 100)} of 100`} tone={r.hard >= 0.4 ? 'good' : undefined} title="How hard the place looks and is known to be. Opportunists (looters, burglars) weigh it; organized crews plan around it. It is not the defense score, which is how the place holds in a fight." />
    <div data-testid="look-vs-strength" style={{ fontSize: 12, color: DIM }}>{lookVsStrength(r.hard, defenseReport(game, drive))}</div>
    {r.dome && <Row label="The dome is seen from" value={`${r.dome.seenMi < 10 ? r.dome.seenMi.toFixed(1) : Math.round(r.dome.seenMi)} miles · ${r.dome.attraction >= 0.5 ? 'an invitation' : r.dome.attraction >= 0.2 ? 'draws attention' : 'well answered'}`} tone={r.dome.attraction >= 0.5 ? 'bad' : r.dome.attraction >= 0.2 ? 'warn' : 'good'} title={`${r.dome.line}. Visibility the walls do not answer draws looters, gangs, scouts and the curious; the road's word for the place (above) answers it.`} />}
    <Row label="The neighbors say" value={r.neighbors + (r.goodwill != null ? ` · goodwill ${r.goodwill}` : '')} title="A fortress look cools neighbors who do not know you yet (never allies); a good-neighbor record warms them." />
    {r.lines.map((l, i) => <div key={i} style={{ color: DIM, fontSize: 12 }}>{l}</div>)}
    <Group id="def-ledger" title="The ledger" extra={`${r.drivers.filter(d => d.points > 0).length} of ${r.drivers.length} adding · ${Math.round(r.hard * 100)}`} defaultOpen={false}>
      {r.drivers.map(d => <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, padding: '1px 0' }} title={d.note}><span style={{ color: DIM }}>{d.label} <i>({d.note})</i></span><span style={{ color: tone }}>+{Math.round(d.points)}</span></div>)}
    </Group>
  </Section>;
}

export function DefenseTab() {
  const game = useGameStore(s => s.game);
  const money = useGameStore(s => s.money);
  const w = useWorldStore();
  const d = defenseReport(game, w.siteGeo?.drive);
  const missingGate = ungatedCrossings(game, w.siteGeo?.drive).length;
  const exposed = d.homes.filter(h => !h.covered);
  const hardcore = game.disaster.difficulty === 'hardcore';   // (the crews adapt a little on every difficulty; the notes about it are Hardcore's)
  const terrain = terrainDefense(game);
  const layoutA = w.layout === 'a';   // (layout A files the road section here; Classic keeps it in Family)
  return <>
    <Page id="score"><Section title="Defense">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
        <span style={{ fontSize: 30, fontWeight: 700, color: TONE[d.tone] }}>{d.score}</span>
        <span style={{ fontSize: 15, color: TONE[d.tone] }}>{d.label}</span>
        <span style={{ color: DIM, fontSize: 12 }}>of 100</span>
      </div>
      <Row label="Keeps people out" value={`${Math.round(d.barrier)}%`} tone={d.barrier >= 65 ? 'good' : d.barrier >= 35 ? 'warn' : 'bad'} title="How hard the walls, gates and bars stop a crew, as the gate card and the battle read it" />
      <Row label="Early warning" title="How early you would notice a crew coming: watch posts, towers, cameras, dogs and a clear view of the road" value={`${Math.round(d.detection)}%`} tone={d.detection >= 60 ? 'good' : d.detection >= 35 ? 'warn' : 'bad'} />
      {game.armory.guns.length > 0 && <Row label="Drilled for the alarm" value={`${Math.round(100 * readiness(game))}%${game.courses?.drills.perWeek ? ` · ${DRILL_NAME[game.courses.drills.perWeek]}` : ' · no drills'}`} tone={readiness(game) >= 0.5 ? 'good' : readiness(game) >= 0.2 ? 'warn' : undefined} title="How practiced the household is at the alarm: fewer seconds frozen when it sounds. Set the drill schedule on the Family tab (Classes and drills)." />}
      {(() => {
        const wc = watchcraftReadout(game);
        if (!wc) return null;
        const pct = (v: number) => `${Math.round(v * 100)}%`;
        return <>
          {wc.best && wc.worst && wc.worst.p.id !== wc.best.p.id && <Row label="Night eyes" value={`${wc.best.p.first} ${pct(wc.best.v)} · ${wc.worst.p.first} ${pct(wc.worst.v)}`} tone={wc.worst.v < 0.6 ? 'warn' : undefined} title="How well each shooter sees in the dark: eyes go with age and the person. A poor night shot misses more after dark (floodlights take the dark away); the night watch goes to the best eyes first. Standard only." />}
          {wc.guns > 0 && <Row label="Load-out" value={`${wc.carry.toLocaleString('en-US')} of ${wc.stock.toLocaleString('en-US')} rounds at the posts`} tone={wc.carry < wc.stock * 0.5 ? 'warn' : undefined} title="In a fight a gun can only use what its shooter carries (a magazine or six for a rifle, a handful for a revolver), not the whole safe. A long night spends the load-out, so more guns and fighters carry more." />}
          <Row label="Trust in the alarm" value={`${wc.trust}%`} tone={wc.trust < 40 ? 'bad' : wc.trust < 65 ? 'warn' : 'good'} title="A tired or frightened watcher sometimes wakes the house for nothing. Each false alarm costs trust, and a house that has stopped trusting the alarm freezes longer when a real one sounds. Rested watchers keep it up; it comes back slowly." />
          {wc.lineLen > 0 && <Row label="Wall and gate wear" value={pct(wc.wear)} tone={wc.wear >= 0.5 ? 'bad' : wc.wear >= 0.25 ? 'warn' : 'good'} title="Walls and gates wear after the hit, faster in the wet months: up to 40% off how hard the line is to cross. Repairing costs materials and the adults' hours." />}
          {wc.lineLen > 0 && wc.wear >= 0.1 && <div style={{ margin: '4px 0' }}><button style={btn()} disabled={game.money < wc.bill.usd} title={`${wc.bill.hours} hours of the family's work and $${wc.bill.usd.toLocaleString('en-US')} of posts, wire and hardware`} onClick={() => money(g => repairLine(g))}>Repair the line · ${wc.bill.usd.toLocaleString('en-US')} · {wc.bill.hours} h</button></div>}
        </>;
      })()}
      {(() => {
        const a = armsReadout(game);
        if (!a) return null;
        return <>
          <Row label="Guns clean" value={a.fouled ? `${a.fouled} of ${a.guns} fouled` : 'all clean'} tone={a.worstLoss >= 0.25 ? 'bad' : a.fouled ? 'warn' : 'good'} title="A gun fired 100 rounds without a cleaning starts to jam, some designs sooner than others (an AR the most, a revolver or a bolt-action the least). A household adult with a cleaning kit cleans them each day; a better shot gets more of the fouling out. Standard only." />
          {a.damp.map(d => <Row key={d.cal} label={`${CALIBER[d.cal].name} ammo`} value={`${Math.round(d.share * 100)}% corroded`} tone={d.share >= 0.25 ? 'bad' : 'warn'} title="Ammunition kept out of a gun safe goes bad in the damp; bad rounds jam the guns that fire them. Cull it to throw out the bad share." />)}
          {a.damp.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '4px 0' }}>{a.damp.map(d => <button key={'c' + d.cal} style={btn()} title="Throw out the corroded rounds; the rest are wiped and stored dry." onClick={() => money(g => cullAmmo(g, d.cal))}>Cull {CALIBER[d.cal].name}</button>)}</div>}
        </>;
      })()}
      <button style={{ ...btn(w.showBoundary), marginTop: 4 }} onClick={() => w.setShowBoundary(!w.showBoundary)} title="Draw the property line on the ground">{w.showBoundary ? 'Hide' : 'Show'} property line</button>
      {hardcore && <HardcoreNotes />}
    </Section></Page>
    <Page id="staff"><GuardsSection /></Page>
    <Page id="staff"><ReputationSection /></Page>
    <Page id="walls"><Section title="The property line">
      {d.walls.map(c => <CheckRow key={c.id} c={c} />)}
      {missingGate > 0 && <div style={{ border: '1px solid #c9a24a', borderRadius: 6, padding: 6, margin: '4px 0' }}>
        <Note tone="warn">The road comes through here: {missingGate} wall{missingGate > 1 ? 's' : ''} cross{missingGate > 1 ? '' : 'es'} the driveway with no gate, so the trucks and the family's vehicles cannot get in.</Note>
        <button style={{ ...btn(true), width: '100%' }} title="Opens a vehicle gate in each wall where the driveway crosses it" onClick={() => useGameStore.getState().cutRoadGates(w.siteGeo?.drive)}>Add a gate where the road comes in</button>
      </div>}
      <WallProperty />
      <FortifyRing />
      {d.gaps.length > 0 && <Note tone="warn">Open ground on the line, e.g. on the {spotsText(d.gaps, game.site.home, 3, game.site)}. Turn on the property line to see it.</Note>}
    </Section>
    <Section title="Upgrade the walls">
      {game.perimeter.filter(r => runFinished(r) && UPGRADE_NEXT[r.kind]).length === 0 && <Hint more="A finished fence or wall can be upgraded in place to the next tier: the old one stands until the new one is up, and half its materials come back.">Nothing to upgrade yet.</Hint>}
      {game.perimeter.filter(r => runFinished(r) && UPGRADE_NEXT[r.kind]).slice(0, 8).map(r => {
        const next = UPGRADE_NEXT[r.kind]!, len = wallLength(r);
        const price = (k: typeof next, f: number) => orderCost(Object.entries(runBill(k, len)).filter(([m]) => MATERIALS[m as MaterialId].price !== null).map(([material, qty]) => ({ material: material as MaterialId, qty: Math.ceil((qty as number) * f) })));
        const net = Math.max(0, price(next, 1) - price(r.kind, SALVAGE));
        const why = upgradeProblem(game, r);
        return <div key={r.id} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '3px 0' }}>
          <span style={{ flex: 1 }}>{PERIMETER[r.kind].name} <span style={{ color: DIM }}>({lengthText(len * 6)})</span> <span style={{ color: DIM }}>→</span> {PERIMETER[next].name}</span>
          <button style={btn(false)} disabled={!!why} title={why ?? `${Math.round(runHours(next, len))} h of work; about ${usd(net)} after the salvage of the old one (${Math.round(SALVAGE * 100)}% of its materials back)`} onClick={() => { const w = useGameStore.getState().upgradeRun(r.id); if (w) alert(w); }}>{why ? 'Under way' : `Upgrade ~${usd(net)}`}</button>
        </div>;
      })}
    </Section>
    </Page>
    <Page id="ground">
    <Group id="def-ground" title="The ground and the tunnels" defaultOpen={false}>
      {terrain.lines.length > 0 ? terrain.lines.map(l => <Note key={l}>{l}</Note>) : <Note>The ground here gives a crew no particular way in (Terrain overlay: Lanes).</Note>}
      {drainageLines(game).map(l => <Note key={l}>{l}</Note>)}
      {retainingLines(game).map(l => <Note key={l}>{l}</Note>)}
      <GroundHazards />
      <Row label="The ground's share of the defense" value={`${Math.round(terrain.score * 100)}%`} tone={terrain.score >= 0.5 ? 'good' : terrain.score >= 0.25 ? 'warn' : undefined} title="Hard lanes, a held choke and towers on real high ground: one input to how hard a crew finds the place (never a second scaling)" />
      {corridorLines(game).map(l => <Note key={l}>{l}</Note>)}
      {waterLines(game).map(l => <Note key={l}>{l}</Note>)}
      {yardLines(game).map(l => <Note key={l}>{l}</Note>)}
      {game.perimeter.filter(r => PERIMETER[r.kind].vehicleWay).map(r => <div key={r.id} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '3px 0' }}>
        <span style={{ flex: 1 }}>{PERIMETER[r.kind].name} <span style={{ color: DIM }}>({lengthText(wallLength(r) * 6)}, {r.collapsed ? 'choked with rubble' : runFinished(r) ? 'standing' : r.dropped ? 'dropped: rebuild it from Projects' : 'being built'})</span></span>
        {r.collapsed && <button style={btn(game.money >= clearQuote(r).usd)} disabled={game.money < clearQuote(r).usd || r.collapsed.clearsAt !== null} title={`A contractor with an excavator hauls the fall out: about ${pluralize(clearQuote(r).days, 'day')}`} onClick={() => { const w = useGameStore.getState().clearCollapse(r.id); if (w) alert(w); }}>{r.collapsed.clearsAt !== null ? `Clearing, ${pluralize(Math.max(1, Math.ceil(r.collapsed.clearsAt - game.clock.t)), 'day')}` : `Clear the fall ${usd(clearQuote(r).usd)}`}</button>}
        {runFinished(r) && !r.collapsed && PERIMETER[r.kind].bore && <span style={{ color: DIM }} title="A bore is driven through solid rock: it cannot be brought down, only held. The steel doors lock at night and when the alarm goes.">rock: hold the doors</span>}
        {runFinished(r) && !PERIMETER[r.kind].bore && <button style={btn(false)} title="Bring it down on purpose: nothing crosses there until it is rebuilt, and a crew has to ford and climb the gorge. Half the steel comes back." onClick={() => { if (window.confirm('Drop this tunnel? It has to be rebuilt to use it again.')) { const w = useGameStore.getState().dropBridge(r.id); if (w) alert(w); } }}>Drop it</button>}
      </div>)}
    </Group>
    {game.site.improvements.drive && roadBridgeOf(game) && (() => {
      const q = rebuildQuote(game)!, down = bridgeDown(game), due = game.roadBridge.due;
      return <Section title="The way in">
        <Note>{roadLine(game)}.</Note>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '3px 0' }}>
          <span style={{ flex: 1 }}>The bridge on the way in <span style={{ color: DIM }}>({down ? (due !== null ? `being rebuilt, ${pluralize(Math.max(1, Math.ceil(due - game.clock.t)), 'day')}` : 'down') : 'standing'})</span></span>
          {!down && <button style={btn(false)} title="Bring it down on purpose: nothing with wheels crosses the creek until it is rebuilt. A crew's trucks stop there and they have to ford it on foot, but your own deliveries stop there too and get carried in by hand." onClick={() => { if (window.confirm('Drop the bridge on the way in? Trucks, yours and theirs, stop at the creek until it is rebuilt.')) { const w = useGameStore.getState().dropRoadBridge(); if (w) alert(w); } }}>Drop it</button>}
          {down && due === null && <button style={btn(game.money >= q.usd)} disabled={game.money < q.usd} title={`A crew rebuilds it: about ${pluralize(q.days, 'day')}`} onClick={() => { const w = useGameStore.getState().rebuildRoadBridge(); if (w) alert(w); }}>Rebuild {usd(q.usd)}</button>}
        </div>
      </Section>;
    })()}
    </Page>
    <Page id="walls">
    <Group id="def-walkway" title="Wall-top walkway" defaultOpen={false}>
      <Hint more="A steel patrol deck along the top of a container, steel or concrete wall (4 ft wide, a handrail, stairs at the gates and about every 260 ft). Guards on watch walk it and see farther; a post on it fights from above and fewer crews get over. It stays on through a wall upgrade.">Guards see farther from the wall top.</Hint>
      {game.perimeter.filter(r => canHostWalkway(r.kind) && !r.replaces).length === 0 && <Note>No wall that can take one yet: container, steel or concrete.</Note>}
      {game.perimeter.filter(r => canHostWalkway(r.kind) && !r.replaces).slice(0, 8).map(r => {
        const len = wallLength(r), deck = walkOn(game, r.id), why = walkwayProblem(game, r.id);
        const price = orderCost(Object.entries(walkwayBill(len)).filter(([m]) => MATERIALS[m as MaterialId].price !== null).map(([material, qty]) => ({ material: material as MaterialId, qty: qty as number })));
        return <div key={r.id} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '3px 0' }}>
          <span style={{ flex: 1 }}>{PERIMETER[r.kind].name} <span style={{ color: DIM }}>({lengthText(len * 6)})</span></span>
          <button style={btn(!!deck && runFinished(deck))} disabled={!!why} title={why ?? `${Math.round(runHours('wall_walk', len))} h of work; about ${usd(price)} of materials (rebar, roofing sheet, hardware: Shop, Fencing)`} onClick={() => { const w = useGameStore.getState().addWalkway(r.id); if (w) alert(w); }}>{deck ? (runFinished(deck) ? 'Walkway built' : 'Walkway under way') : why ? 'Not yet' : `Add walkway ~${usd(price)}`}</button>
        </div>;
      })}
    </Group>
    <Group id="def-razor" title="Razor wire" defaultOpen={false}>
      <Hint more={<>Concertina coils along the top of a finished wall or fence: a crew going over it leaves skin and time (+{Math.round(RAZOR.PEOPLE * 100)} points of what the run stops). The family hangs it from the stockpile (wire and hardware: Shop, Fencing); it is lost when the wall is upgraded. Steel and electrified walls carry their own.</>}>Coils on a finished wall slow a crew over it.</Hint>
      {game.perimeter.filter(r => RAZOR.HOSTS.includes(r.kind) && runFinished(r) && !r.replaces).length === 0 && <Note>No finished wall or fence that can take it yet.</Note>}
      {game.perimeter.filter(r => RAZOR.HOSTS.includes(r.kind) && runFinished(r) && !r.replaces).slice(0, 8).map(r => {
        const len = wallLength(r), why = razorProblem(game, r);
        const price = orderCost(Object.entries(razorBill(len)).filter(([m]) => MATERIALS[m as MaterialId].price !== null).map(([material, qty]) => ({ material: material as MaterialId, qty: qty as number })));
        return <div key={r.id} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '3px 0' }}>
          <span style={{ flex: 1 }}>{PERIMETER[r.kind].name} <span style={{ color: DIM }}>({lengthText(len * 6)})</span></span>
          <button style={btn(!!r.razor)} disabled={!!why} title={why ?? `${Math.round(razorHours(len))} h of work; about ${usd(price)} of wire and hardware`} onClick={() => { const w = useGameStore.getState().addRazor(r.id); if (w) alert(w); }}>{r.razor ? 'Wired' : 'Hang razor wire'}</button>
        </div>;
      })}
    </Group>
    <WallTopsPanel />
    <GateSecurityPanel />
    </Page>
    <Page id="staff"><CommunityPanel /><LightGroup /></Page>
    <Page id="walls">
    <Group id="def-lights" title="Floodlights" defaultOpen={false}>
      <Hint more="Part of the night-time suite: lights that stay on draw the road's eyes to the camp. Always on costs power and is seen from the road; a motion sensor lights up when a threat is detected near and for a little after; off keeps the place dark. Light discipline (above) can turn every light off.">Lights that stay on draw eyes to the camp.</Hint>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap', padding: '3px 0' }}>
        <span style={{ flex: 1 }}>Default for all</span>
        {LIGHT_MODES.map(m => <button key={m} style={btn(lightsOf(game).mode === m)} onClick={() => useGameStore.getState().setLightDefault(m)}>{LIGHT_MODE_NAME[m]}</button>)}
      </div>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap', padding: '3px 0' }}>
        <span style={{ flex: 1, color: DIM }}>Set all lights (clears overrides)</span>
        {LIGHT_MODES.map(m => <button key={m} style={btn(false)} onClick={() => useGameStore.getState().setAllLights(m)}>{LIGHT_MODE_NAME[m]}</button>)}
      </div>
      <Hint more={<>A basic motion sensor trips on anything that moves at night: deer, coyotes, a bear. That burns power and the glow is seen from the road. An AI sensor module ({game.stock[AI_MODULE]} owned, {aiModulesUsed(game)} fitted; Shop, Defense) tells people from animals: the light comes on for people only.</>}>An AI sensor tells people from animals.</Hint>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap', padding: '3px 0' }}>
        <span style={{ flex: 1, color: DIM }}>AI sensor, all lights</span>
        <button style={btn(false)} onClick={() => { const n = useGameStore.getState().setAllLightsAi(lightList(game, floodTowerIds(game)).map(l => l.id), true); if (!n) alert(game.stock[AI_MODULE] - aiModulesUsed(game) < 1 ? 'No spare AI sensor module: buy one in the Shop (Defense).' : 'Nothing to fit (the lights need power).'); }}>Fit all</button>
        <button style={btn(false)} onClick={() => useGameStore.getState().setAllLightsAi(lightList(game, floodTowerIds(game)).map(l => l.id), false)}>Strip all</button>
      </div>
      {lightList(game, floodTowerIds(game)).length === 0 && <Note>No floodlights yet: buy a set (Shop, Defense) or build a tower with a light mast.</Note>}
      {lightList(game, floodTowerIds(game)).map(l => <div key={l.id} style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap', padding: '3px 0' }}>
        <span style={{ flex: 1 }}>{l.name}{l.id !== ARMORY_LIGHTS ? '' : ''}</span>
        {LIGHT_MODES.map(m => <button key={m} style={btn(lightMode(game, l.id) === m)} onClick={() => useGameStore.getState().setLightMode(l.id, lightsOf(game).per[l.id] === m ? null : m)}>{LIGHT_MODE_NAME[m]}</button>)}
        <button style={btn(hasAiSensor(game, l.id))} title="AI sensor module: this light ignores animals and comes on for people only (needs a spare module and power)" onClick={() => { const why = useGameStore.getState().setLightAi(l.id, !hasAiSensor(game, l.id)); if (why) alert(why); }}>AI {hasAiSensor(game, l.id) ? 'on' : 'off'}</button>
      </div>)}
    </Group>
    <Group id="def-towers" title="Upgrade the towers" defaultOpen={false}>
      <Hint more="A watch tower goes: rise &amp; lookout, wooden tower, concrete &amp; steel, floodlights, a manned mounted gun, an automated turret. The next tier rises beside the old one, which keeps watch until it is up.">Towers upgrade tier by tier.</Hint>
      {game.structures.every(st => !isTower(st.kind)) && <Note>No tower yet. Build a rise &amp; lookout from the Build menu (Watch towers).</Note>}
      {game.structures.filter(st => isTower(st.kind) && structFinished(st)).map(st => {
        const def = TOWERS[st.kind as keyof typeof TOWERS], nk = TOWER_NEXT[st.kind];
        const hb = highBonus(st, st.kind as keyof typeof TOWERS);
        const hg = highShare(st) > 0.05 ? <span style={{ color: TONE.good }} title="The ground under it stands above the land around it: the watch sees farther and earlier (capped)."> · high ground +{lengthText((st.high ?? 0) * 6)}: sees {lengthText(hb.viewR * 6)} farther, +{Math.round(hb.view)} warning</span> : null;
        if (!nk) return <div key={st.id} style={{ padding: '3px 0' }}>{def.name} <span style={{ color: DIM }}>(tier {def.tier} of 6, the last)</span>{hg}</div>;
        const price = (bill: ReturnType<typeof towerBill>, f: number) => orderCost(Object.entries(bill).filter(([m]) => MATERIALS[m as MaterialId].price !== null).map(([material, qty]) => ({ material: material as MaterialId, qty: Math.ceil((qty as number) * f) })));
        const net = Math.max(0, price(towerBill(nk), 1) - price(towerBill(st.kind as keyof typeof TOWERS), STRUCTURE_SALVAGE));
        const why = towerUpgradeProblem(game, st);
        return <div key={st.id} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '3px 0' }}>
          <span style={{ flex: 1 }}>{def.name} <span style={{ color: DIM }}>(tier {def.tier})</span>{hg} <span style={{ color: DIM }}>→</span> {TOWERS[nk].name}</span>
          <button style={btn(false)} disabled={!!why} title={why ?? `${TOWERS[nk].blurb} About ${usd(net)} after the salvage of the old one (${Math.round(STRUCTURE_SALVAGE * 100)}% of its materials back).`} onClick={() => { const w = useGameStore.getState().upgradeTower(st.id); if (w) alert(w); }}>{why ? 'Under way' : `Upgrade ~${usd(net)}`}</button>
        </div>;
      })}
    </Group>
    </Page>
    <Page id="houses">
    <HouseHardening />
    <Group id="def-houses" title="The houses" extra={exposed.length ? `${exposed.length} exposed` : undefined} defaultOpen={false}>
      {d.homes.length === 0 && <Note>No house is finished yet. Once one stands it is listed here, with whether the line and the walls cover it.</Note>}
      {d.homes.map(h => <CheckRow key={h.id} c={{ id: h.id, label: h.name, ok: h.covered, tone: h.covered ? 'good' : 'bad', detail: h.how }} />)}
      {exposed.length > 0 && <Note tone="bad">{exposed.length} home{exposed.length > 1 ? 's are' : ' is'} exposed: close the property line (and bar the creek) or wall a ring around {exposed.length > 1 ? 'them' : 'it'}.</Note>}
    </Group>
    </Page>
    <Page id="ground">
    {d.linked.length > 0 && <Section title="Linked yards">
      {d.linked.map(c => <CheckRow key={c.id} c={c} />)}
      {d.linkList.filter(l => l.kind === 'passage').map(l => {
        const run = game.perimeter.find(r => r.id === l.runId);
        const exposed = d.hatches.some(h => h.runId === l.runId && h.exposed);
        return <div key={l.runId} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '3px 0' }}>
          <span style={{ flex: 1 }}>Passage blast doors <span style={{ color: DIM }}>{exposed ? '(one end comes up outside a wall)' : '(both ends inside walls)'}</span></span>
          <button style={btn(!run?.unlocked)} onClick={() => useGameStore.getState().lockPassage(l.runId, !!run?.unlocked)}>{run?.unlocked ? 'Unbolted: bolt them' : 'Bolted: unbolt'}</button>
        </div>;
      })}
      <Hint more={<>A covered walkway is steel and glass above ground, lit if there is power, with a doorway cut in each yard wall. A passage is hidden below it; only a hatch outside every wall could ever be found. The doors bolt themselves when a raid starts.</>}>Walkways are above ground, passages below.</Hint>
    </Section>}
    {d.digging.length > 0 && <Section title="Digging">
      {d.digging.map(c => <CheckRow key={c.id} c={c} />)}
      {d.skirtable.map(r => <div key={r.id} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '3px 0' }}>
        <span style={{ flex: 1 }}>{r.label}</span>
        <button style={btn(false)} disabled={!!r.problem} title={r.problem ?? 'Sink a steel-and-concrete skirt 13 ft down under the wall; the crew has it in the ground in a few days'} onClick={() => { const w = useGameStore.getState().addSkirt(r.id); if (w) alert(w); }}>{r.has ? 'Skirt buried' : r.problem && !/Waiting/.test(r.problem) ? r.problem : 'Add a buried skirt'}</button>
      </div>)}
      <Hint more={<>Organized crews dig under walls over a week or more, late in the collapse. A skirt stops them; a ditch floods the tunnel; sensors, dogs and a watch give you days of warning. Then you can wait for them at the breakout with the party.</>}>A skirt stops diggers.</Hint>
    </Section>}
    </Page>
    <Page id="road">{layoutA && <RoadSection />}</Page>
    <Page id="checks">
    <Group id="def-watch" title="Watching" extra={`${d.watch.filter(c => c.ok).length}/${d.watch.length}`} defaultOpen={false}>{d.watch.map(c => <CheckRow key={c.id} c={c} />)}</Group>
    <Group id="def-fight" title="Fighting" extra={`${d.fight.filter(c => c.ok).length}/${d.fight.length}`} defaultOpen={false}>{d.fight.map(c => <CheckRow key={c.id} c={c} />)}</Group>
    <Group id="def-shelter" title="Shelter" extra={`${d.shelter.filter(c => c.ok).length}/${d.shelter.length}`} defaultOpen={false}>{d.shelter.map(c => <CheckRow key={c.id} c={c} />)}</Group>
    <Group id="def-catastrophes" title="Other catastrophes" extra={`${d.catastrophes.filter(c => c.ok).length}/${d.catastrophes.length}`} defaultOpen={false}>{d.catastrophes.map(c => <CheckRow key={c.id} c={c} />)}</Group>
    <Section title="Built for defense">
      {d.improvements.length ? <div style={{ color: DIM, lineHeight: 1.5 }}>{d.improvements.join(' · ')}</div> : <Note>Nothing yet. Fences, walls, a tower, a dog and cameras all count.</Note>}
    </Section>
    </Page>
  </>;
}


/** Ground hazards of the buildings that stand, with the priced work for each (sim/terrainHazards.ts). Standard only. */
function GroundHazards() {
  const game = useGameStore(s => s.game);
  if (!hazardsOn(game)) return null;
  const rows = allRisks(game).slice(0, 5);
  const rider = !!game.hazards?.rider, rp = riderPrice(game);
  if (!rows.length && !rider) return null;
  return <div data-testid="ground-hazards" style={{ margin: '4px 0' }}>
    <Note>Ground hazards (Terrain overlay: Hazards shows where):</Note>
    {rows.map(({ st, risks }) => <div key={st.id} style={{ padding: '2px 0' }}>
      <div>{sentenceName(st.kind)}</div>
      {risks.map(r => {
        const why = workProblem(game, st.id, r.kind), done = r.pYear < r.pBare * 0.999;
        return <div key={r.kind} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
          <span style={{ flex: 1, color: r.band === 'high' ? TONE.bad : r.band === 'moderate' ? TONE.warn : DIM }} title={r.why}>{HAZARD_NAME[r.kind]}: {r.band}, {oddsText(r.pYear)}</span>
          {done ? <span style={{ color: DIM }}>{WORKS[r.kind].name}: done</span> : <button style={btn(false)} disabled={!!why} title={why ?? WORKS[r.kind].blurb} onClick={() => { const w = useGameStore.getState().buyHazardWork(st.id, r.kind); if (w) alert(w); }}>{WORKS[r.kind].name} {usd(workPrice(r.kind, st.kind))}</button>}
        </div>;
      })}
    </div>)}
    {(rp > 0 || rider) && <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
      <span style={{ flex: 1 }}>Plain homeowner's insurance excludes earth movement.</span>
      <button style={btn(rider)} title="Pays 70% of the materials after a slide, rockfall, avalanche, sinkhole or earthquake" onClick={() => { const w = useGameStore.getState().toggleGroundRider(); if (w.startsWith('Cannot')) alert(w); }}>{rider ? 'Ground rider on' : `Add ground rider ${usd(rp)}/yr`}</button>
    </div>}
  </div>;
}
