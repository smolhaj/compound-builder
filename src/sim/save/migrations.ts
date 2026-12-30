/**
 * Save migrations. Every change to GameState's fields bumps SAVE_VERSION and
 * adds a step here that upgrades the previous version's JSON (CLAUDE.md
 * rule 5). Pure — tested in migrations.test.ts.
 */
import { withKnownWalls } from '../perimeter';
import { foundLineage, newLineage } from '../lineage';
import { SAVE_VERSION, startingBedding, type GameState } from '../state';
import { emptyUtilities } from '../utilities';
import { newDisaster } from '../disaster';
import { freshNeeds } from '../needs';
import { generateNeighbors, newGate } from '../encounters';
import { emptyStats } from '../report';
import { newDigs } from '../tunnelers';
import { newFarm } from '../farm';
import { emptyStock } from '../materials';
import { newLand, newRing2 } from '../land';
import { CLASSIC, CLASSIC_IMPROVEMENTS } from '../site';
import { newLights } from '../lights';
import { newPaper } from '../paperwork';
import { newUpkeep } from '../upkeep';
import { newShelf } from '../shelf';
import { pantryFromAggregates } from '../pantry';
import { conditionsFor, newBody } from '../body';
import { newDebt, newFin } from '../finance';
import { newArmory } from '../armory';
import { newBreakins } from '../breakins';
import { newRescue } from '../rescue';
import { newScavenge } from '../scavenge';
import { newMarketState } from '../tradeGoods';
import { newLocals } from '../neighborLife';
import { newWild } from '../wildfood';
import { newWildlife } from '../wildlife';
import { newDaily } from '../daily';
import { dayJob, type Person } from '../family';
import { migrateDogs } from '../pets';
import { starterKit } from '../tools';
import { newPaths } from '../paths';
import { newKin } from '../kin';
import { newNewcomers } from '../newcomers';
import { newJoiners } from '../joinerHome';
import { newWeekend } from '../weekender';

type Raw = Record<string, unknown> & { version?: number };

/** version n → n + 1 upgraders. */
const STEPS: Record<number, (s: Raw) => Raw> = {
  // 89 → 90: survival realism (sim/radiation.ts, thirst.ts, cold.ts): `Needs.rad / dry / chill` are optional and made on first use, the hand pump, iodide and radiation meter are stock goods that read as zero. Nothing to back-fill.
  // 91 → 92: life on the county road (sim/roadPassers.ts, sim/roadWarn.ts): `road` is optional and made on first use
  // 93 → 94: the road post (sim/roadPost.ts): `RoadBlock.crew`, `Order.held`, both optional; no old-save work
  // 97 → 98: the per-kind disaster hook seam (sim/disasterFx.ts): `disaster.fx` is optional, made on first use; no old-save work
  // 160 → 161: how a place is laid out (sim/layout.ts): optional `Site.layout`, `LotSpec.turn` and `LotSpec.mirror`; absent is the old map, the road on the east. Nothing to back-fill
  160: s => ({ ...s, version: 161 }),
  // 163 → 164: the family's choices (sim/familyChoices.ts): optional `Person.calling`, `Lineage.courtRest`, the answer on a courtship, `GateState.quiet` and `Needs.awayUntil`. Nothing to back-fill
  163: s => ({ ...s, version: 164 }),
  // 161 → 162: the farm pond's fish (sim/farmPond.ts): optional `Wild.pond`, absent is a full pond. Nothing to back-fill
  161: s => ({ ...s, version: 162 }),
  // 162 → 163: a corner lot's second gate (sim/secondGate.ts): optional `Site.entrance2` and `Pass.side`; absent is no second gate. Nothing to back-fill
  162: s => ({ ...s, version: 163 }),
  // 164 → 165: the optional GameState.fair (sim/countyFair.ts): absent means no fair yet
  164: s => ({ ...s, version: 165 }),
  // 165 → 166: the legacy works (sim/legacyWorks.ts): optional `GameState.legacy`, absent is none begun. Nothing to back-fill
  165: s => ({ ...s, version: 166 }),
  98: s => ({ ...s, version: 99 }),
  99: s => ({ ...s, version: 100 }),
  // 100 → 101: the cash shelter bridge (sim/shelterBridge.ts): optional GameState.rental and Structure.rushed, nothing to back-fill
  100: s => ({ ...s, version: 101 }),
  // 101 → 102: the graded dome pad (sim/dome/grading.ts): `Structure.siteWork`, optional; no old-save work
  101: s => ({ ...s, version: 102 }),
  // 102 → 103: the dome plant (sim/dome/plantUnits.ts): optional `DomeState.spares` and plant fields on `RaidDamage` (kind 'plant'); nothing to back-fill
  102: s => ({ ...s, version: 103 }),
  // 103 → 104: dome links (sim/dome/links.ts): optional `domeLinks` (absent: none), `Dig.link`, the dome's tunnel counterattack card; nothing to back-fill
  103: s => ({ ...s, version: 104 }),
  // 104 → 105: a rich start (`richStart`, optional), `Lineage.unscored` (optional) and the dome's upkeep owed (`DomeState.upkeepOwed`, optional): absent means an ordinary start and nothing owed; nothing to back-fill
  104: s => ({ ...s, version: 105 }),
  // 105 → 106: optional GameState.shellScars (scorch, chip and dent marks a raid leaves on a dome's shell, sim/dome/scars.ts); nothing to back-fill
  105: s => ({ ...s, version: 106 }),
  // 106 to 107: optional DomeState geothermal fields (heatRejection, groundLoop, deepWell, thermalCurtain; sim/dome/geothermal.ts): absent means air-cooled with no loop, well or curtains; nothing to back-fill
  106: s => ({ ...s, version: 107 }),
  // 107 to 108: optional GameState.ledger (the neighbor ledger, sim/neighborLedger.ts): absent means nobody owes anybody; nothing to back-fill
  107: s => ({ ...s, version: 108 }),
  // 108 to 109: optional ledger fields for debt grudges (HouseLedger.grudge and its days, NeighborLedger.head and thefts; sim/neighborGrudge.ts): absent means no grudge; nothing to back-fill
  108: s => ({ ...s, version: 109 }),
  // 109 to 110: optional Lineage.founded (the Founded ending, sim/founded.ts): absent means not founded yet; nothing to back-fill
  109: s => ({ ...s, version: 110 }),
  // 110 to 111: optional Lineage.projects and Lineage.tiers (peace-year projects and dynasty tiers, sim/peaceProjects.ts): absent means none finished; nothing to back-fill
  110: s => ({ ...s, version: 111 }),
  // 111 to 112: optional Bond.carriedBy and Loss.close (sim/temperament.ts, bonds.ts, grief.ts): absent means nobody carried them / no friend grieved; nothing to back-fill
  111: s => ({ ...s, version: 112 }),
  // 112 to 113: optional GameState.weekly (the week's ask and chore marks, sim/weekAsk.ts): absent means no ask yet and no chore marked; nothing to back-fill
  112: s => ({ ...s, version: 113 }),
  // 113 to 114: optional GameState.sinks (season repair bills, hired work, standing toll; sim/moneySinks.ts) and Lineage.chain (threat chains, sim/threatChains.ts): absent means nothing billed and no chain; nothing to back-fill
  113: s => ({ ...s, version: 114 }),
  // 114 to 115: optional GameState.autopilot (standing orders, sim/autopilot.ts): absent means every household is off; nothing to back-fill
  114: s => ({ ...s, version: 115 }),
  // 115 to 116: optional HouseLedger.gPause (no new debt grudge before this day, after a won parley; sim/neighborGrudge.ts): absent means no pause
  115: s => ({ ...s, version: 116 }),
  // 116 to 117: optional GameState.wealth (carrying cost of idle cash, guard overhead, freight / hired guns / buy-outs; sim/lastResort.ts) and Guard.until (a hired gun's term): absent means nothing taken or bought; nothing to back-fill
  116: s => ({ ...s, version: 117 }),
  // 117 to 118: optional GameState.chains (production chains and standing trade routes, sim/tradeChains.ts): absent means none; nothing to back-fill
  117: s => ({ ...s, version: 118 }),
  // 118 to 119: optional Lineage.fedGrown / fedNeed (the year-long average behind the self-fed streak; sim/lineage.ts feedsItself): absent means the average starts from nothing
  118: s => ({ ...s, version: 119 }),
  // 119 to 120: optional GateState.recover (rebuilding window after a held wave, families who come because word got out; sim/recovery.ts): absent means nothing recorded; nothing to back-fill
  119: s => ({ ...s, version: 120 }),
  // 120 to 121: optional GateState.seasonal (seasonal encounter cadence, chains and tallies; sim/seasonalEncounters.ts): absent means none rolled yet; nothing to back-fill
  120: s => ({ ...s, version: 121 }),
  // 121 to 122: parcels may carry closes / fee (the land ladder; optional fields)
  121: s => ({ ...s, version: 122 }),
  // 122 to 123: optional Lineage.courting and Lineage.planning (courtship and family planning, sim/peopleDepth.ts): absent means none under way and planning open; nothing to back-fill
  122: s => ({ ...s, version: 123 }),
  // 123 to 124: optional Lineage.established (the Established tier, sim/founded.ts): absent means not yet; nothing to back-fill
  123: s => ({ ...s, version: 124 }),
  // 124 to 125: optional Lineage.heirlooms and Lineage.epilogues (legacy depth, sim/legacyDepth.ts): absent means none kept yet; nothing to back-fill
  124: s => ({ ...s, version: 125 }),
  // 125 to 126: optional QuartersState.rooms (the player's bedroom choices, sim/quarters.ts `setRoom`): absent means the game assigns every bedroom; nothing to back-fill
  125: s => ({ ...s, version: 126 }),
  // 126 to 127: optional GameState.governance (factions, restless, departures; sim/governance.ts) and RulesState.form / formSince (form of government): absent means the old behavior; nothing to back-fill
  126: s => ({ ...s, version: 127 }),
  // 127 to 128: optional RaidDamage.mat / face / w and the new damage kinds (collapse, rubble, scorch, pocks; sim/raidWear.ts): absent means none; nothing to back-fill
  127: s => ({ ...s, version: 128 }),
  // 128 to 129: optional GameState.nagSnooze (the Snooze 7 days affordance on the persistent nag lines, sim/nagSnooze.ts): absent means nothing is snoozed; nothing to back-fill
  128: s => ({ ...s, version: 129 }),
  // 129 to 130: optional Needs.rescued (the day a neighbor pulled a person back from the edge on Standard, sim/standardAid.ts): absent means never; nothing to back-fill
  129: s => ({ ...s, version: 130 }),
  // 130 to 131: optional Needs.dragged (the day the others dragged a person out of a fight that would have killed them, Standard, sim/smallFamily.ts) and optional Recover.lostSeen (sim/recovery.ts): absent means never / read once; nothing to back-fill
  130: s => ({ ...s, version: 131 }),
  // 131 to 132: optional utilities.woodgas / woodKwh (sim/woodgas.ts, the wood-gas unit on the generator); absent means none; nothing to back-fill
  131: s => ({ ...s, version: 132 }),
  // 132 to 133: optional SeasonalState.last (the day each seasonal card kind last came, sim/seasonalEncounters.ts): absent means none yet; nothing to back-fill
  132: s => ({ ...s, version: 133 }),
  // 133 to 134: optional GameState.archetype (sim/archetype.ts, the family's outlook chosen at setup); absent means none chosen; nothing to back-fill
  133: s => ({ ...s, version: 134 }),
  // 134 to 135: optional neighborSale (a struggling neighbor's offer to sell, sim/neighborSale.ts); absent means no offer yet; nothing to back-fill
  134: s => ({ ...s, version: 135 }),
  // 135 to 136: optional GameState.errand and Order.fetch (sim/deliveryTrips.ts): absent means none; nothing to back-fill
  135: s => ({ ...s, version: 136 }),
  // 136 to 137: optional gate.waves.owed (heads the first-two-years crew ceiling held back from a wave, sim/crewCeiling.ts): absent means none; nothing to back-fill
  136: s => ({ ...s, version: 137 }),
  // 137 to 138: Site.lot.kind may be 'plateau' (and LotSpec.cutbank may sit on a ridge or bench lot): sim/lots.ts; an old save holds none of them, nothing to back-fill
  137: s => ({ ...s, version: 138 }),
  // 138 to 139: optional utilities.gen (generator run hours since the last service, sim/powerCare.ts): absent means a freshly serviced generator; nothing to back-fill
  138: s => ({ ...s, version: 139 }),
  // 139 to 140: optional weather.lore / frost / dry (sim/weatherDepth.ts, ordinary weather depth): absent means none yet; nothing to back-fill
  139: s => ({ ...s, version: 140 }),
  // 140 to 141: optional GameState.hearth (household stories, sim/hearth.ts): absent means none; nothing to back-fill
  140: s => ({ ...s, version: 141 }),
  // 141 to 142: optional medical.resist / resistDay and MedCase.warn / early / tried (Standard medicine depth, sim/medicalDepth.ts): absent means none; nothing to back-fill
  141: s => ({ ...s, version: 142 }),
  // 142 to 143: optional GameState.tradeDepth (price shocks, rumors and their records, specialist services; sim/tradeShocks.ts, tradeDepth.ts): absent means none yet; nothing to back-fill
  142: s => ({ ...s, version: 143 }),
  // 143 to 144: optional RadioState.net / ledger / sweep (sim/radioNet.ts, threatJournal.ts, recon.ts) and Security.signal (sim/signals.ts): absent means listen only, no record, none; nothing to back-fill
  143: s => ({ ...s, version: 144 }),
  // 144 to 145: optional GameState.waterCare (water treatment method and today's result, sim/waterTreat.ts), Kitchen.jars (sim/kitchen.ts): absent means the Standard default (boil) and none; nothing to back-fill
  144: s => ({ ...s, version: 145 }),
  // 145 to 146: optional learning.school and learning.trades (sim/schooling.ts, Standard only); absent means none; nothing to back-fill
  145: s => ({ ...s, version: 146 }),
  // 146 to 147: optional wild.pressure / forage / aquifer / poisoned (sim/landGives.ts) and the goods trap_line and spring_box: all lazy, absent means none; nothing to back-fill
  146: s => ({ ...s, version: 147 }),
  // 147 to 148: GameState.hazards (sim/terrainHazards.ts) is optional and lazily made; nothing to back-fill
  147: s => ({ ...s, version: 148 }),
  // 148 to 149: Site.lot.kind may be 'canyon_mouth', 'alpine_bowl', 'river_bend' or 'lake_cove' (sim/lots.ts); an old save holds none of them, nothing to back-fill
  148: s => ({ ...s, version: 149 }),
  // 149 to 150: Site.lot.kind may be 'forest_clearing' (sim/lots.ts) and LotField gains a derived `open`; an old save holds none of them, nothing to back-fill
  149: s => ({ ...s, version: 150 }),
  // 150 to 151: optional Gun.dirty and Armory.damp (Standard only, sim/armsKeeping.ts): absent means clean and dry; nothing to back-fill
  150: s => ({ ...s, version: 151 }),
  // 151 to 152: neighbor and stranger chains (sim/folkChains.ts) reuse the optional gate.seasonal queue and add no field; pass-through, nothing to back-fill
  151: s => ({ ...s, version: 152 }),
  // 152 to 153: optional Armory.trust and Armory.wear (Standard only, sim/watchcraft.ts): absent means trust 80 and a new wall; nothing to back-fill
  152: s => ({ ...s, version: 153 }),
  // 153 to 154: optional GameState.waste (toilet and trash plan, Standard only, sim/wastePlan.ts): absent means the default plan and no fouling; nothing to back-fill
  153: s => ({ ...s, version: 154 }),
  // 154 to 155: optional GameState.dryRuns (practice runs, sim/drills.ts, Standard only): absent means none; nothing to back-fill
  154: s => ({ ...s, version: 155 }),
  // 155 to 156: optional GameState.commsPlan and Stranded.comms (sim/commsPlan.ts, Standard only): absent means no plan agreed; nothing to back-fill
  155: s => ({ ...s, version: 156 }),
  // 156 to 157: optional GameState.generations (sim/generations.ts): absent means none; nothing to back-fill
  156: s => ({ ...s, version: 157 }),
  // 157 to 158: kids, pets and elders part 2 adds reading_glasses and cane to the stock record (read with ?? 0 in sim/generations.ts); nothing to back-fill
  157: s => ({ ...s, version: 158 }),
  // 158 to 159: optional GameState.aging (wear on roofs, pumps, generator, fences, trucks; the heir; sim/aging.ts): absent means nothing tracked yet; nothing to back-fill
  158: s => ({ ...s, version: 159 }),
  // 159 to 160: GameState.catLife (cats, sim/catCare.ts) and PetLife.ail / asked are optional; an old save holds none of them, nothing to back-fill
  159: s => ({ ...s, version: 160 }),
  97: s => ({ ...s, version: 98 }),
  // 95 → 96: hiding in the bunker (sim/bunkerHide.ts): `Outcome.bunker` on the gate card, optional; no old-save work
  95: s => ({ ...s, version: 96 }),
  94: s => ({ ...s, version: 95 }),
  93: s => ({ ...s, version: 94 }),
  96: s => ({ ...s, version: 97 }),
  91: s => ({ ...s, version: 92 }),
  89: s => ({ ...s, version: 90 }),
  // 78 → 79: Cozy starvation (sim/starvation.ts): `Needs.starved` counts consecutive starving days; old saves start at 0, and a runaway `hunger` is clamped
  78: s => ({ ...s, version: 79, personState: ((s.personState as Array<{ needs?: { hunger?: number; starved?: number } }>) ?? []).map(ps => ps?.needs ? { ...ps, needs: { ...ps.needs, starved: ps.needs.starved ?? 0, hunger: Math.min(ps.needs.hunger ?? 0, 400_000) } } : ps) }),
  // 77 → 78: per-ring gate vetting (sim/gateVetting.ts): no one is checked at the gates until the household chooses
  77: s => ({ ...s, version: 78, gate: { vet: 'none', ...((s.gate as object) ?? {}) } }),
  // 76 → 77: joiners bring their own things and choose where they stay (sim/joinerHome.ts): the ledger of homes being built for them and rigs waiting for a pad; the modular home unit is a new good at zero
  76: s => ({ ...s, version: 77, joiners: newJoiners() }),
  // 71 → 72: tunnel use (sim/corridors.ts): `PerimeterRun.collapsed` (a portal brought down by sappers) and `Vehicle.stranded` (cut off by a lost bridge or tunnel) are optional and absent in every old game: nothing to fill
  71: s => ({ ...s, version: 72 }),
  // 70 → 71: the family can choose where the road comes in (site.entrance, absent: the habitual entrance) and a listed lot's ground is pinned to the lot's seed (site.listed, absent on older saves: they keep the game's seed)
  // 75 → 76: assigned quarters (roles for the sick bay and the guards' quarters)
  75: s => ({ ...s, version: 76, quarters: { roles: {}, ...((s.quarters as object) ?? {}) } }),
  // 74 → 75: orphans (wards), yearly threats, "first winter off-grid" and the capped upgrade notes. A place still on the grid counts as having started on it.
  74: s => {
    const L = s.lineage as Record<string, unknown>, u = s.utilities as { grid?: boolean };
    return { ...s, version: 75, lineage: { wards: [], threat: null, threatYear: -1, startedOnGrid: !!u.grid, gridLeft: null, noteYear: -1, noteCount: 0, ...L } };
  },
  // 80 → 81 (land): the second ring of parcels (sim/land.ts), appended after the old ones and surveyed again
  // 80 → 81: hired security staff (sim/guards.ts): nobody on the payroll
  // 81 → 82: the siege-wave clock (sim/waves.ts). An old run has none: raids stay random, as before
  // 82 → 83: stalled-project clock (sim/stalls.ts)
  // 83 → 84: the wipe ending (sim/wipe.ts) records `Needs.cause` on a new death. An older death has none and is worked out from the body when the ending is shown
  // 84 → 85: raid damage and the gate talks (sim/raidDamage.ts, sim/negotiation.ts). An old run has none
  // 85 → 86: surrender and the fates at a breach (sim/surrender.ts, sim/breachFates.ts). The raiders held at the gate are `gate.aftermath.surrendered`; an old aftermath has none
  85: s => { const g = s.gate as { aftermath?: { surrendered?: number } | null }; return { ...s, version: 86, gate: { ...(g as object), ...(g.aftermath ? { aftermath: { surrendered: 0, ...g.aftermath } } : {}) } }; },
  // 86 → 87: raid depth (sim/breachMeans.ts, crewMercy.ts, raidOrders.ts, raidOutcomes.ts, raidFire.ts). `raidFires` (fires a raid set) is optional and absent on an old save; the bollards are a new shop good (zero stock)
  // 87 → 88: raid openers and the raider's story (sim/raidOpeners.ts, sim/raiderStory.ts). `Encounter.opener` and `raiderStories` are optional and absent on an old save
  // 88 → 89: questioning prisoners and the plans for scouts (sim/interrogation.ts, sim/scoutPlans.ts, sim/parleyChoices.ts). `Prisoner.asked`, `Opener.spotted` are optional and absent on an old save
  // 92 → 93: the photo album (sim/photos.ts). `photos` is optional; the pixels live in the photo vault, not the save
  92: s => ({ ...s, version: 93 }),
  // 90 → 91: farm & kitchen part 3 (sim/haying.ts, swine.ts, poultry.ts): new goods start at zero; `farm.haying / swine / poultry` are made on first use
  90: s => ({ ...s, version: 91 }),
  88: s => ({ ...s, version: 89 }),
  87: s => ({ ...s, version: 88 }),
  86: s => ({ ...s, version: 87 }),
  84: s => ({ ...s, version: 85, raidDamage: [], gate: { ...(s.gate as object), talks: { held: 0, settled: 0, ambushed: 0, refused: 0 } } }),
  83: s => ({ ...s, version: 84 }),
  82: s => ({ ...s, version: 83, stalls: {} }),
  81: s => { const g = { ...(s.gate as object) } as Record<string, unknown>; delete g.waves; return { ...s, version: 82, gate: g }; },
  80: s => {
    const land = s.land as { parcels: Array<{ id: string; ring?: number }>; surveyed?: boolean };
    const home = (s.site as { home: { x0: number; z0: number; x1: number; z1: number } }).home;
    const ids = (s.neighbors as Array<{ id: string }>).map(n => n.id);
    const have = land.parcels.filter(p => !p.ring).length;
    const ring2 = land.parcels.some(p => p.ring === 2) ? [] : newRing2(s.seed as number, ids, home, have);
    return { ...s, version: 81, land: { ...land, parcels: [...land.parcels, ...ring2], surveyed: ring2.length ? false : land.surveyed },
      guards: { staff: [], days: 0, paid: 0, collapseDays: 0, lastQuit: null, ...((s.guards as object) ?? {}) } };
  },
  // 79 → 80: the money sinks (sim/richSinks.ts): three new goods at zero (clinic suite, radio mast, hardened gate house)
  79: s => ({ ...s, version: 80, stock: { clinic_suite: 0, radio_mast: 0, gate_house: 0, ...(s.stock as object) } }),
  // 73 → 74: the hunter-safety course book set (sim/courses.ts): the new good at zero
  73: s => ({ ...s, version: 74, stock: { course_hunter: 0, ...(s.stock as object) } }),
  // 72 → 73: the long game's score parts, built-list and self-fed streak (kinds already finished are not written up again)
  72: s => {
    const L = s.lineage as Record<string, unknown>;
    const built = (s.structures as Array<{ kind: string }>).map(x => x.kind);
    return { ...s, version: 73, lineage: { parts: { years: L.points ?? 0 }, built: [...new Set(built)], selfFedDays: 0, ...L } };
  },
  70: s => ({ ...s, version: 71 }),
  // 69 → 70: house hardening tiers and the bug-out goods (sim/houseHardening.ts, sim/bugout.ts): six new goods, none in stock
  69: s => ({ ...s, version: 70, stock: { security_door: 0, window_shutters: 0, ballistic_panels: 0, safe_room_hardened: 0, bugout_bag: 0, bugout_cache: 0, ...(s.stock as object) } }),
  // 68 → 69: the bridge on the planned way in can be brought down (sim/roadFx.ts): standing in every old game
  68: s => ({ ...s, version: 69, roadBridge: { down: false, due: null } }),
  // 65 → 66: weekender cash pacing (sim/weekender.ts): the belt in town is off; a weekend game keeps its town house as it was (owned, with its mortgage), nobody rents
  // 67 → 68 (provisional number, renumber at merge): the lot archetype of the land (sim/lots.ts): `site.lot`; old places have none (their ground is the classic benches)
  67: s => ({ ...s, version: 68, site: { lot: null, ...(s.site as object) } }),
  65: s => ({ ...s, version: 66, ...(s.weekend ? { weekend: { belt: false, ...(s.weekend as object) } } : {}) }),
  // 64 → 65: farm choices (sim/crops.ts): the plain `seed` is now the cheap hybrid and the heirloom has its own good. Seed on the shelf keeps its kind: what was heirloom
  // (`seed`) becomes `seed_heirloom`, what was hybrid (`seed_hybrid`) becomes the plain `seed`. Fields already sown keep the line they were sown with.
  64: s => {
    const st = { ...((s.stock ?? {}) as Record<string, number>) };
    const heirloom = st.seed ?? 0, hybrid = st.seed_hybrid ?? 0;
    delete st.seed_hybrid;
    return { ...s, version: 65, stock: { ...st, seed: hybrid, seed_heirloom: (st.seed_heirloom ?? 0) + heirloom } };
  },
  // 61 → 62: the herd, the bees and the sugar bush (sim/herd.ts, sim/bees.ts, sim/maple.ts): new goods at zero, the cow's condition, the bees and sugaring chores at zero
  // 66 → 67: classes, courses, drills and the evenings' wear goods (sim/courses.ts, sim/evenings.ts): the new goods at zero; the state is made when first needed
  66: s => ({ ...s, version: 67, stock: { game_pieces: 0, guitar_strings: 0, music_player: 0, batteries: 0, paperbacks_bag: 0, toys: 0, picture_books: 0, course_firstaid: 0, course_ham: 0, course_engines: 0, course_welding: 0, course_carpentry: 0, course_wiring: 0, course_gardening: 0, course_husbandry: 0, course_canning: 0, ...(s.stock as object) } }),
  // 63 → 64: medical depth (sim/medical.ts): the supplies at zero, no cases yet
  63: s => ({ ...s, version: 64, stock: { antibiotics: 0, splints: 0, ors: 0, dental_kit: 0, midwife_kit: 0, medical_books: 0, ...(s.stock as object) } }),
  // 62 → 63: people depth (sim/skills.ts, sim/mind.ts): practice and rust, mental health; the evenings' goods at zero
  62: s => ({ ...s, version: 63, stock: { games: 0, instrument: 0, novels: 0, manuals: 0, ...(s.stock as object) } }),
  61: s => {
    const daily = s.daily as { chores: { levels: Record<string, number> } } | undefined;
    const lv = s.livestock as { condition?: Record<string, number> } | undefined;
    return {
      ...s, version: 62,
      stock: { cow: 0, cheese_kit: 0, vet_kit: 0, bee_nuc: 0, hive_supplies: 0, beeswax: 0, maple_taps: 0, ...(s.stock as object) },
      livestock: lv ? { ...lv, condition: { cow: 1, ...(lv.condition ?? {}) } } : s.livestock,
      daily: daily ? { ...daily, chores: { ...daily.chores, levels: { bees: 0, sugaring: 0, ...daily.chores.levels } } } : daily,
    };
  },
  // 60 → 61: farm & kitchen (sim/crops.ts, sim/kitchen.ts, sim/storage.ts): new goods at zero; every field already on the place counts as sown this year (rotation starts fresh,
  // fertility 1) with a season's saved seed in store; a family that had canning lids keeps its canning (a pressure canner); the spring sowing chore at zero
  60: s => {
    const st = (s.stock ?? {}) as Record<string, number>, clock = s.clock as { t: number; startDoy: number; startYear: number };
    const day = Math.floor(clock.t + 0.25), year = clock.startYear + Math.floor((clock.startDoy - 1 + day) / 365);
    const fields = ((s.structures as Array<{ id: string; kind: string }>) ?? []).filter(x => x.kind === 'field');
    const farm = ((s.farm as Record<string, unknown> | undefined) ?? newFarm()) as Record<string, unknown>;
    const plots: Record<string, unknown> = { ...((farm.plots as object | undefined) ?? {}) };
    for (const f of fields) plots[f.id] ??= { kind: 'field', fert: 1, prev: null, prev2: null, crop: null, loads: 0, cover: false, settled: -1, planted: true, sown: { y: year, doy: 150, line: 'heirloom', v: 1, late: 1 } };
    const daily = s.daily as { chores: { levels: Record<string, number> } } | undefined;
    return {
      ...s, version: 61,
      stock: { seed_hybrid: 0, seed_cover: 0, canner: (st.lids ?? 0) > 0 ? 1 : 0, dehydrator: 0, crocks: 0, grain_mill: 0, manure: 0, compost: 0, ...st, seed_saved: st.seed_saved ?? Math.ceil(fields.length * 1.25) },
      farm: { ...farm, plots },
      daily: daily ? { ...daily, chores: { ...daily.chores, levels: { sowing: 0, ...daily.chores.levels } } } : daily,
    };
  },
  // 59 → 60: neighbors and strangers who joined (`newcomers`, sim/newcomers.ts); everyone already on the place is the founding household or kin, so no bonds
  59: s => ({ ...s, version: 60, newcomers: (s.newcomers as object | undefined) ?? newNewcomers() }),
  // 58 → 59: the weekender (`weekend`, sim/weekender.ts): a game that was set up as a weekend getaway (it could not be played before) gets the town house; everyone else has none
  58: s => ({ ...s, version: 59, ...(s.lifestyle === 'weekend' && !s.weekend ? { weekend: newWeekend(s.people as Person[], s.seed as number, ((s.site as { miles?: number } | undefined)?.miles) ?? 10) } : {}) }),
  // 57 → 58: laid walks (`paths`, sim/paths.ts); worn tracks are derived, not saved
  57: s => ({ ...s, version: 58, paths: (s.paths as object | undefined) ?? newPaths() }),
  // 55 → 56: the fleet (sim/vehicles.ts): vehicle parts in the stock, a service reading on each vehicle
  55: s => ({ ...s, version: 56, stock: { vehicle_parts: 0, ...(s.stock as object) }, vehicles: (s.vehicles as Array<Record<string, unknown>> | undefined)?.map(v => ({ serviceAt: v.oilAt, ...v })) }),
  // 54 → 55: extended family (sim/kin.ts): nobody in town, no requests in a game already under way
  54: s => ({ ...s, version: 55, kin: (s.kin as object | undefined) ?? newKin([], false) }),
  // 53 → 54: the fortress ring (sim/walkway.ts, sim/garage.ts, sim/fortress.ts): runs may be a wall-top walkway (`kind: 'wall_walk'`, `hostId`), gates may be a garage's (`garage`),
  // and a gatehouse garage carries its parked vehicles (`Structure.parked`). All optional: an old save has none, and no field needs a default.
  53: s => ({ ...s, version: 54 }),
  // 52 → 53: "work on this first" (`focus`, sim/priority.ts); dogs: no puppies unless the player allows them (`petLife.allowPups`)
  52: s => ({ ...s, version: 53, focus: (s.focus as string | null | undefined) ?? null, petLife: s.petLife ? { allowPups: false, ...(s.petLife as object) } : s.petLife }),
  // 50 → 51: tunnelers (the dig in progress, the party sent out, tallies), ground sensors and passage hatches in the stock; runs may carry a buried skirt / unlocked / revealed / permitAt (none yet)
  50: s => ({ ...s, version: 51, digs: (s.digs as object | undefined) ?? newDigs(), stock: { ground_sensor: 0, passage_hatch: 0, ...(s.stock as object) } }),
  // 46 → 47: the family's tools (sim/tools.ts): a starter kit from the trades, as if they had brought it
  46: s => ({ ...s, version: 47, tools: (s.tools as object | undefined) ?? starterKit(s.people as Person[], s.seed as number) }),
  // 38 → 39: the pantry, item by item (the aggregate staples / canned / frozen split into a default breakdown at their shelf ages)
  38: s => {
    const st = s.stock as Record<string, number>, sh = s.shelf as { age?: Record<string, number> } | undefined;
    return { ...s, version: 39, pantry: pantryFromAggregates({ staples: st.staples, canned: st.canned, frozen: st.frozen }, { staples: sh?.age?.staples, canned: sh?.age?.canned, frozen: sh?.age?.frozen }) };
  },
  // 1 → 2: felling jobs, firewood stock and the stove's burn (M2 step 5)
  1: s => ({
    ...s, version: 2,
    stock: { firewood: 0, ...(s.stock as object) },
    forestry: { jobs: [], cleared: [] },
    heat: { burned: 0, warned: -1 },
  }),
  // 2 → 3: concrete joins the stockpile (workshop slab, cellar, log house footings)
  2: s => ({ ...s, version: 3, stock: { concrete: 0, ...(s.stock as object) } }),
  // 3 → 4: the perimeter (fences, hedges, walls) and its materials
  3: s => ({ ...s, version: 4, perimeter: [], stock: { wire: 0, seedlings: 0, container: 0, ...(s.stock as object) } }),
  // 4 → 5: water and power (utilities state, their materials)
  4: s => ({ ...s, version: 5, utilities: emptyUtilities(), stock: { pipe: 0, cable: 0, fixtures: 0, pump: 0, drilling: 0, solar_panel: 0, battery: 0, inverter: 0, generator: 0, fuel: 0, tank: 0, septic_tank: 0, ...(s.stock as object) } }),
  // 5 → 6: the underground (bunker materials, and the spoil pile digs turn up)
  5: s => ({ ...s, version: 6, stock: { rebar: 0, membrane: 0, excavator: 0, blast_door: 0, nbc_filter: 0, spoil: 0, ...(s.stock as object) } }),
  // 6 → 7: the escape tunnel (culvert, egress hatch)
  6: s => ({ ...s, version: 7, stock: { culvert: 0, egress_hatch: 0, ...(s.stock as object) } }),
  // 56 → 57: the self-sufficient interior (sim/farm.ts): greenhouse heat, orchard care, ponds, equipment-yard bays; new goods (production greenhouse kit, trout fry, crayfish, fish feed, sheep) join the stockpile at zero; a flock's condition and the three new chores (orchard, greenhouse, pond) at zero
  56: s => ({ ...s, version: 57, farm: (s.farm as object | undefined) ?? newFarm(), stock: { greenhouse_pro_kit: 0, trout_fry: 0, crayfish_stock: 0, fish_feed: 0, sheep: 0, ...(s.stock as object) }, livestock: s.livestock ? { ...(s.livestock as object), condition: { sheep: 1, ...((s.livestock as { condition: object }).condition) } } : s.livestock, daily: s.daily ? { ...(s.daily as object), chores: { ...((s.daily as { chores: object }).chores), levels: { orchard: 0, greenhouse: 0, pond: 0, ...((s.daily as { chores: { levels: object } }).chores.levels) } } } : s.daily }),
  // 51 → 52: light discipline: the family's lights-out routine (`opsec.auto`) and blackout curtains join the stockpile at zero (sim/blackout.ts)
  51: s => ({ ...s, version: 52, stock: { blackout_curtains: 0, gen_baffles: 0, gen_vault: 0, ...(s.stock as object) }, opsec: s.opsec ? { auto: 'off', ...(s.opsec as object) } : s.opsec }),
  // 45 → 46: daily life (sim/daily.ts): an Auto roster (the planner fills it on the first sub-step), no chores behind, nobody tired; the losses ledger (sim/grief.ts)
  45: s => ({ ...s, version: 46, losses: (s.losses as unknown[] | undefined) ?? [], daily: (s.daily as object | undefined) ?? newDaily(), personState: (s.personState as Array<Record<string, unknown>>).map(ps => ({ fatigue: 0, ...ps })) }),
  // 44 → 45: where the starting money came from (old saves: not recorded; they keep their jobs and the old flat passive income)
  44: s => ({ ...s, version: 45, startFunds: null }),
  // 49 → 50: dogs are named family pets (each old guard dog in the stockpile becomes a named adult dog), and the new dog goods start at zero
  49: s => {
    const { dogs, petLife } = migrateDogs(s as unknown as Parameters<typeof migrateDogs>[0]);
    return { ...s, version: 50, dogs, petLife, stock: { puppy: 0, kibble: 0, dogbed: 0, doghouse: 0, ...(s.stock as object), dog: 0 } };
  },
  // 47 → 48: bedding for the housing model (sim/housing.ts): a bag each and a dome tent for anyone past the wall tent's four
  47: s => ({ ...s, version: 48, stock: { ...startingBedding((s.people as unknown[]).length), ...(s.stock as object) } }),
  // 43 → 44: structures may carry `replaces` (a watch-tower upgrade in place, sim/towers.ts; none yet) and the top towers' mount and turret goods join the stockpile at zero
  48: s => ({ ...s, version: 49, wildlife: (s.wildlife as object | undefined) ?? newWildlife(), stock: { ai_sensor_module: 0, ...(s.stock as object) }, lights: s.lights ? { ai: {}, animalUntil: -1, animalNights: [], ...(s.lights as object) } : s.lights }),
  43: s => ({ ...s, version: 44, stock: { gun_mount: 0, turret_head: 0, ...(s.stock as object) }, lights: (s.lights as object | undefined) ?? newLights() }),
  // 42 → 43: a raid rolled for the day waits for its hour of arrival (`gate.incoming`, sim/siege.ts); none yet
  42: s => ({ ...s, version: 43, gate: { incoming: null, ...(s.gate as object) } }),
  // 41 → 42: perimeter runs may carry `replaces` (an upgrade of a finished run in place); none yet
  41: s => ({ ...s, version: 42 }),
  // 40 → 41: scavenging places and runs, the crossroads market and its trade-goods bag, the neighbors' lives (none yet: made on the first day after the hit)
  40: s => ({ ...s, version: 41, scavenge: (s.scavenge as object | undefined) ?? newScavenge(), market: (s.market as object | undefined) ?? newMarketState(), locals: (s.locals as object | undefined) ?? newLocals() }),
  // 39 → 40 (encounter realism): what's owed on the
  // card (fin.debt: a negative checking balance moves onto it the first day it runs), trial camps outside the wall, a crew coming back
  39: s => ({ ...s, version: 40, fin: { debt: newDebt(), ...(s.fin as object) }, gate: { camps: [], comeBack: null, ...(s.gate as object) } }),
  // 37 → 38: the taken and getting them back (sim/rescue.ts): no records yet (anyone already taken gets one on the first day it runs)
  37: s => ({ ...s, version: 38, rescue: (s.rescue as object | undefined) ?? newRescue() }),
  // 36 → 37: raider temper on an encounter and `taken` on a person (both optional: old saves have desperate raiders and nobody taken)
  36: s => ({ ...s, version: 37 }),
  // 35 → 36: hail is remembered by year (weather.hail) instead of unbuilding the beds; old saves: no hail this year
  35: s => ({ ...s, version: 36 }),
  // 34 → 35: the greenhouse kit and fruit trees (new goods at zero)
  34: s => ({ ...s, version: 35, stock: { greenhouse_kit: 0, fruit_trees: 0, ...(s.stock as object) } }),
  // 33 → 34: peacetime break-ins and the law (the evidence locker,
  // a felony record (no guns), legal costs, the last local-news story: sim/breakins.ts); a raid reputation starting at nothing.
  33: s => ({ ...s, version: 34, breakins: (s.breakins as object | undefined) ?? newBreakins(), gate: { respect: 0, ...(s.gate as object) } }),
  // 32 → 33: after the shooting (sim/aftermath.ts): no decision waiting, no prisoners yet
  32: s => ({ ...s, version: 33, gate: { aftermath: null, prisoners: [], mercy: 0, executed: 0, ...(s.gate as object) } }),
  // 31 → 32: helmets and soft armor (none yet)
  31: s => ({ ...s, version: 32, stock: { helmet: 0, soft_armor: 0, ...(s.stock as object) } }),
  // 30 → 31: livestock, radios, black-market goods (new goods at zero); vehicles, OPSEC, weather, barter and radio state are made on first use
  30: s => ({ ...s, version: 31, stock: { goat: 0, pig: 0, steer: 0, rabbit: 0, hay: 0, feed: 0, sw_radio: 0, ham_rig: 0, grenades: 0, rpg_launcher: 0, rpg_rounds: 0, suppressor: 0, mines: 0, ...(s.stock as object) } }),
  // 29 → 30: the long game (kinship on the family already here, no eras yet)
  29: s => {
    const people = s.people as Person[];
    for (const p of people) p.kin ??= /^p\d+$/.test(p.id);
    foundLineage(people.filter(p => p.kin), s.seed as number);
    return { ...s, version: 30, lineage: newLineage(people[0]?.last ?? 'The family') };
  },
  // 28 → 29: wild food (game as it was), fishing gear, snares, smoker
  28: s => ({ ...s, version: 29, wild: newWild(), stock: { fishing_gear: 0, snares: 0, smoker: 0, ...(s.stock as object) } }),
  // 27 → 28: water goods (jugs, totes, the trailer, filter, RO, softener, greywater)
  27: s => ({ ...s, version: 28, stock: { water_jugs: 0, ibc_tote: 0, water_trailer: 0, water_filter: 0, ro_system: 0, softener: 0, greywater: 0, ...(s.stock as object) } }),
  // 26 → 27: personal kit, watching the place, hardening (all goods in the stockpile)
  26: s => ({ ...s, version: 27, stock: { plate_carrier: 0, ifak: 0, nvg: 0, thermal: 0, radios: 0, cameras: 0, thermal_cam: 0, driveway_alarm: 0, floodlights: 0, tripwire: 0, dog: 0, steel_door: 0, window_bars: 0, sandbags: 0, safe_room: 0, ...(s.stock as object) } }),
  // 25 → 26: the armory (old saves: none), the gun safe and cleaning kit
  25: s => ({ ...s, version: 26, armory: newArmory(), stock: { gun_safe: 0, gun_cleaning: 0, ...(s.stock as object) } }),
  // 24 → 25: accounts and metals (old saves: everything in checking)
  24: s => ({ ...s, version: 25, fin: newFin() }),
  // 23 → 24: chronic conditions and medicine on hand, hygiene supplies
  23: s => ({ ...s, version: 24, body: newBody(), stock: { hygiene: 0, ...(s.stock as object) }, people: (s.people as Person[]).map(p => ({ ...p, conditions: p.conditions ?? conditionsFor(p, s.seed as number) })) }),
  // 22 → 23: shelf life and pests (old stores count as new), stabilizer and traps
  22: s => ({ ...s, version: 23, shelf: newShelf(), stock: { stabilizer: 0, traps: 0, ...(s.stock as object) } }),
  // 21 → 22: seasoning firewood, creosote, the plow blade
  21: s => ({ ...s, version: 22, upkeep: newUpkeep(), stock: { plow: 0, ...(s.stock as object) } }),
  // 20 → 21: permits, property tax, insurance (old saves: permits on, insured)
  20: s => ({ ...s, version: 21, paper: newPaper() }),
  // 19 → 20: how the world comes out of it (old runs: all the way back)
  19: s => ({ ...s, version: 20, disaster: { fate: 'full', ceiling: {}, ...(s.disaster as object) } }),
  // 18 → 19: what came with the land (old places: raw land, power and a drive at the road), hookups, deliveries left at the road
  18: s => ({ ...s, version: 19, site: { ...(s.site as object), improvements: { ...CLASSIC_IMPROVEMENTS } }, siteJobs: { power: null, drive: null }, roadside: [] }),
  // 17 → 18: hired crews
  17: s => ({ ...s, version: 18, crews: [] }),
  // 16 → 17: the place is a listing (old saves: the 40 with the creek through it)
  16: s => ({ ...s, version: 17, site: structuredClone(CLASSIC), lifestyle: 'fulltime' }),
  // 15 → 16: field seed and canning jars; the rolling year of food grown vs needed
  15: s => ({ ...s, version: 16, stock: { seed: 0, lids: 0, ...(s.stock as object) }, stats: { grownYear: 0, needYear: 0, ...(s.stats as object) } }),
  // 14 → 15: neighbor land
  14: s => ({ ...s, version: 15, land: newLand(s.seed as number, (s.neighbors as Array<{ id: string }>).map(n => n.id)) }),
  // 13 → 14: run stats and the ending
  13: s => ({ ...s, version: 14, stats: emptyStats(), ending: null }),
  // 12 → 13: electronics fried by an EMP
  12: s => ({ ...s, version: 13, utilities: { fried: [], ...(s.utilities as object) } }),
  // 11 → 12: neighbors and the gate
  11: s => ({ ...s, version: 12, neighbors: generateNeighbors(s.seed as number), gate: newGate(s.seed as number) }),
  // 10 → 11: food in the stockpile, each person's needs, yesterday's eating
  10: s => ({ ...s, version: 11, stock: { fresh: 0, frozen: 0, canned: 0, staples: 0, meds: 0, ...(s.stock as object) }, personState: (s.personState as Array<Record<string, unknown>>).map(ps => ({ needs: freshNeeds(), ...ps })), food: { needKcal: 0, ateKcal: 0, producedKcal: 0, spoiledKcal: 0, fromStores: true, kinds: [], daysLeft: 0 } }),
  // 9 → 10: the county grid (old saves stay off it), breakers, who had power, the bill in the report
  9: s => ({ ...s, version: 10, utilities: { ...(s.utilities as object), grid: false, off: [], lit: [], report: { gridKwh: 0, billUsd: 0, shed: [], ...((s.utilities as { report: object }).report) } } }),
  // 8 → 9: the collapse clock (old saves become Free build) and day jobs (off: they've been building full time)
  8: s => ({ ...s, version: 9, disaster: newDisaster(s.seed as number, 'sandbox'), people: (s.people as Person[]).map(p => (p.kid || p.job ? p : { ...p, job: dayJob(p, s.seed as number) })) }),
  // 7 → 8: bunker hardening (lead, Faraday mesh, blast valves, HEPA sets; the retrofit job list)
  7: s => ({ ...s, version: 8, hardenJobs: [], stock: { lead_sheet: 0, faraday_mesh: 0, blast_valve: 0, filter_set: 0, ...(s.stock as object) } }),
};

export class SaveVersionError extends Error {}

/** Upgrade a parsed save to the current version (throws on unknown / newer saves). */
export function migrate(raw: unknown): GameState {
  if (!raw || typeof raw !== 'object') throw new SaveVersionError('Not a save file');
  let s = raw as Raw;
  const v = s.version;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new SaveVersionError('Save has no version');
  if (v > SAVE_VERSION) throw new SaveVersionError(`Save is from a newer version (${v} > ${SAVE_VERSION})`);
  while ((s.version as number) < SAVE_VERSION) {
    const up = STEPS[s.version as number];
    if (!up) throw new SaveVersionError(`No migration from version ${s.version}`);
    s = up(s);
  }
  for (const k of ['seed', 'clock', 'money', 'stock', 'orders', 'people', 'personState', 'structures', 'forestry', 'heat', 'perimeter', 'utilities', 'hardenJobs', 'disaster', 'food', 'neighbors', 'gate', 'stats', 'land', 'site', 'lifestyle', 'crews', 'siteJobs', 'roadside', 'paper', 'upkeep', 'shelf', 'pantry', 'body', 'fin', 'armory', 'wild', 'lineage', 'log', 'nextId'] as const) {
    if (!(k in s)) throw new SaveVersionError(`Save is missing "${k}"`);
  }
  // goods added since the save was made start at zero (a new material needs no migration step)
  s = { ...s, stock: { ...emptyStock(), ...(s.stock as object) } };
  // a wall run of a kind this build does not know reads as the weakest known kind (the raid code looks each kind up)
  s = { ...s, perimeter: withKnownWalls({ perimeter: (s.perimeter ?? []) as never }).perimeter };
  return s as unknown as GameState;
}

/** JSON export (pretty, with a header the importer checks). */
export function exportJson(s: GameState, photoData?: Record<string, string>): string {
  return JSON.stringify({ game: 'compound-builder', ...s, ...(photoData && Object.keys(photoData).length ? { photoData } : {}) }, null, 1);
}

export function importJson(text: string, photoOut?: { data?: unknown }): GameState {
  const raw = JSON.parse(text) as Raw;
  if (raw.game !== 'compound-builder') throw new SaveVersionError('Not a Compound Builder save');
  delete raw.game;
  if (photoOut) photoOut.data = raw.photoData;
  delete raw.photoData;
  return migrate(raw);
}
