/**
 * A suggestion's one-click action (a Next-steps button, a goal's primary button, a What-to-do-now row): one place, so the Build tab and the
 * layout A card do exactly the same thing. `showProjects` is how a "select" jump brings the Projects panel up.
 */
import { closeRingCost, closeRingProblem } from '../../sim/closeRing';
import { useEffect, useState, type ReactNode } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useWorldStore } from '../../store/worldStore';
import { orderPrice } from '../../sim/economy';
import { crewQuote } from '../../sim/crews';
import { useSpendGuard } from './useSpendGuard';
import { driveQuote, powerQuote } from '../../sim/improvements';
import { hireCaretaker, openMoveIn, setBelt } from '../../sim/weekender';
import { takeRestDay } from '../../sim/mind';
import { enroll, setDrills } from '../../sim/courses';
import { setPolicy, setQuarantine } from '../../sim/medical';
import { callGathering } from '../../sim/gatherings';
import { pluralize } from '../../sim/words';
import { useDrawerStore } from '../../store/drawerStore';
import type { SuggestionAct } from '../../sim/guidance';
import { spendItPlan } from '../../sim/spendIt';
import { rentalQuote, rushQuote, rushPermit, startRental } from '../../sim/shelterBridge';

/** The calm line for a crew that is already there: not an error, nothing to do (the card shows it plain, not in the warning color). */
export const CREW_ON_IT = 'A crew is already on it.';

export function useRunAct(showProjects: () => void): { run: (a: SuggestionAct) => void; arm: (tool: string) => void; note: string | null; setNote: (n: string | null) => void; guardNode: ReactNode } {
  const g = useGameStore();
  const markTrees = useWorldStore(w => w.markNearestTrees);
  const [note, setNote] = useState<string | null>(null);
  // a refusal note is a one-time line: it fades, so a stale "Could not hire them" never sits on the card for months
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 8000); return () => clearTimeout(t); }, [note]);
  const { guard, node: guardNode } = useSpendGuard();
  const game = g.game;
  const arm = (tool: string) => g.setTool(g.tool === tool ? null : tool);
  const run = (a: SuggestionAct) => {
    setNote(null);
    if (a.type === 'stake') arm(a.kind);
    else if (a.type === 'tool') g.setTool(a.tool);
    else if (a.type === 'order') { const lines = a.lines; guard(orderPrice(game, lines), () => { if (!g.order(lines)) setNote('Could not place that order.'); }); }
    else if (a.type === 'spendIt') { const p = spendItPlan(game); guard(p?.total ?? 0, () => { const why = g.spendIt(); if (why) setNote(why); }); }
    else if (a.type === 'markTrees') { const n = markTrees?.(a.n, a.logs) ?? 0; setNote(n ? `Marked ${pluralize(n, 'tree')}: the family fells ${n === 1 ? 'it' : 'them'} in work hours.` : a.logs ? 'There are no more pines or aspens to mark on your land. Logs are not for sale: buy a different kind of house instead.' : 'No more trees to mark near the yard.'); }
    else if (a.type === 'caretaker') { const why = g.money(d => hireCaretaker(d, a.kind)); if (why) setNote(`Could not arrange that: ${why}.`); }
    else if (a.type === 'fire') g.fireAllHands(a.on);
    else if (a.type === 'belt') { const why = g.daily(d => setBelt(d, a.on)); if (why) setNote(why[0].toUpperCase() + why.slice(1) + '.'); }
    else if (a.type === 'crew') { const id = a.id, st = game.structures.find(x => x.id === id) ?? game.perimeter.find(x => x.id === id); const lines = a.lines, count = a.count ?? 1; guard((st ? crewQuote(st).usd : 0) + (lines ? orderPrice(game, lines) : 0), () => { if (lines && !g.order(lines, { for: [`s:${id}`, `r:${id}`] })) { setNote('Could not place that order.'); return; } const why = g.hire(id, count); if (why) setNote(/already on it/.test(why) ? CREW_ON_IT : `Could not hire them: ${why}.`); }); }
    else if (a.type === 'focus') { const why = g.setFocus(a.id); setNote(why ? `Could not do that: ${why}.` : 'The wall comes first now. Clear it in the Projects tab.'); }
    else if (a.type === 'ringWall') { const geo = useWorldStore.getState().siteGeo ?? {}, why = closeRingProblem(game, geo); if (why) setNote(`No ring staked and nothing spent: ${why}. Draw a wall by hand in Defense, Walls & towers.`); else guard(closeRingCost(game, geo), () => { if (g.closeRing(geo)) setNote('Staked a closed wall round the homes: the family builds it as the goods come in (Projects).'); }); }
    else if (a.type === 'roadGate') { const n = g.cutRoadGates(useWorldStore.getState().siteGeo?.drive); setNote(n ? `${n === 1 ? 'A gate stands' : `${n} gates stand`} where the drive comes in.` : 'No gate fits there. Draw the wall again clear of the drive in Defense, Walls & towers.'); }
    else if (a.type === 'hookup') { const q = a.what === 'drive' ? driveQuote(game.site.improvements, game.site, game.seed).usd : powerQuote(game.site.improvements, game.site).usd; guard(q, () => { const why = g.hookup(a.what); if (why) setNote(`Could not arrange that: ${why}.`); }); }
    else if (a.type === 'rent') { const q = rentalQuote(game, a.kind); guard(q.upfront + q.nightly, () => { const why = g.money(d => startRental(d, a.kind)); if (why) setNote(`Could not rent it: ${why}.`); }); }
    else if (a.type === 'rush') { const st = game.structures.find(x => x.id === a.id), q = st ? rushQuote(game, st) : null; guard(q?.fee ?? 0, () => { const why = g.money(d => rushPermit(d, a.id)); if (why) setNote(`Could not rush it: ${why}.`); }); }
    else if (a.type === 'shop') g.openShop(true, a.tab);
    else if (a.type === 'open') { if (a.right === 'utilities' && game.dome?.lockdown && game.dome.alarm !== 'ok') useDrawerStore.getState().setPage('utilities', 'dome'); else if (a.page) useDrawerStore.getState().setPage(a.right, a.page); g.focusHud({ right: a.right, ...(a.supplies ? { supplies: a.supplies } : {}) }); }
    else if (a.type === 'restDay') { const why = g.daily(d => takeRestDay(d)); if (why) setNote(why); }
    else if (a.type === 'quarantine') { const why = g.daily(d => setQuarantine(d, a.on)); if (why) setNote(why); }
    else if (a.type === 'fit') { const why = g.fit(a.id, a.fit); setNote(why ? `Not now: ${why}.` : `The ${a.fit === 'wire' ? 'wiring' : 'plumbing'} is on the family's list: it goes in as the parts come to hand (Utilities).`); }
    else if (a.type === 'medPolicy') { g.daily(d => { setPolicy(d, a.policy); return null; }); setNote('The course starts with the next round of care. The switch is in People.'); }
    else if (a.type === 'fx') { const said = g.fxChoice(a.choice); if (said) setNote(said); }
    else if (a.type === 'rx') g.stockUpRx();
    else if (a.type === 'terrain') useWorldStore.getState().setTerrainMode(a.mode);
    else if (a.type === 'enroll') { const why = g.money(d => enroll(d, a.course, a.pid, a.mode, a.teacher)); if (why) setNote(`Could not sign up: ${why}.`); }
    else if (a.type === 'drills') g.daily(d => { setDrills(d, a.perWeek); return null; });
    else if (a.type === 'terraces') { const why = g.stakeTerraces(a.tiers); setNote(why ? `Cannot stake the terraces: ${why}.` : `Staked ${a.tiers.length} terraced garden beds down the slope: each is cut into the hill on its own flat pad and walled in dry-stack stone as its foundation goes in (Projects).`); }
    else if (a.type === 'drain') { const why = g.planSpan('drain_channel', a.a, a.b); setNote(why ? `Cannot lay it there: ${why}.` : 'Planned the drainage channel above the building: the family digs it as the materials come in (Projects).'); }
    else if (a.type === 'span') { const k = a.kind ?? 'tunnel_bridge', why = g.planSpan(k, a.a, a.b); setNote(why ? `Cannot lay it there: ${why}.` : k === 'rock_tunnel' ? 'Planned the rock tunnel: the family drives it as the materials and the excavator come in (Projects).' : 'Planned the tunnel-bridge across the gorge: the family builds it as the materials come in (Projects).'); }
    else if (a.type === 'gather') { const why = g.daily(d => callGathering(d, a.kind)); if (why) setNote(why); }
    else if (a.type === 'moveIn') { const why = g.money(d => openMoveIn(d)); if (why) setNote(why[0].toUpperCase() + why.slice(1) + '.'); }
    else { g.select(a.id); showProjects(); const st = game.structures.find(x => x.id === a.id); if (st && !st.unplaced) useWorldStore.getState().frameCamera([st]); }
  };
  return { run, arm, note, setNote, guardNode };
}
