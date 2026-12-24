# GDS coverage table (every section, against origin/main, save v160, re-run 2026-12-23)

Checked line by line against `COMPOUND_BUILDER_GDS.md` on 2026-12-02. This replaces the older row counts in `docs/GDS_AUDIT.md` (a v78 snapshot, kept for history). Paths are under `src/` unless they start with `docs/` or `scripts/`.

Status words: **built** (code and a test or a shot exist), **partial** (the core is there, a named part is not), **missing**, **deferred** (a deliberate decision not to build it now; the DECISIONS row says why), **in progress** (another branch is building it right now; do not build it here).

## Front matter: pillars, tone, decided options
| Requirement | Status | Evidence |
|---|---|---|
| Building is the game; every trade-off visible (stone slow and dear, greenhouse glows) | built | `game/buildkit/*`, `sim/materials.ts`, `sim/opsec.ts` (light, smoke), `sim/buildCatalog.ts` hover bill |
| Beautiful by default | built | `engine/world/*`, `game/atmosphere/*`, `game/lived/*` |
| Surprise with warning signs (ticker, prices, tells) | built | `sim/disaster.ts`, `sim/newsPool.ts`, `ui/Ticker.tsx` |
| Abstract combat from the design, no twitch | built | `sim/battle.ts`, `sim/encounters.ts` |
| Kits plus customization; freeform walls, fences, paths, planting | built | `game/buildkit/*`, `sim/perimeter.ts`, `sim/paths.ts` |
| People build over time: scaffold, frame, cladding; speed by skill and headcount | built | `sim/construction.ts`, `sim/crews.ts`, `game/buildkit/cabinGeometry.ts` |
| Real time with pause, day/night, seasons | built | `sim/engine.ts`, `sim/clockResume.ts`, `ui/hud/*` speed chips |
| Mountain West plus planned regions, each with terrain, vegetation, climate, styles, prices, odds | built | `sim/regions.ts`, `engine/world/terrain`, `game/region/*` |
| Farming at medium depth: season, soil, orchard, greenhouse, chickens, goats, bees, fishpond; yields, spoilage, preserving | built | `sim/crops.ts`, `sim/farm.ts`, `sim/kitchen.ts`, `sim/herd.ts`, `sim/shelf.ts`; kit pieces `apiary`, `pond`, `chicken_coop`, `root_cellar` in `sim/buildCatalog.ts` |
| Camera: diorama, walk/fly, photo mode | built | `game/DioramaCamera.ts`, `engine/world/camera/TourController.ts`, `sim/photos.ts`, `ui/PhotoAlbum.tsx` |
| Tilt-shift look (optional, High only, off by default) | built | `engine/world/post/tiltShift.ts` (DECISIONS 2026-11-11) |
| Cozy / Standard / Hardcore, Hardcore permadeath, Cozy gentle but not deathless | built | `sim/difficulty.ts`, `sim/body.ts`, `ui/SetupScreen.tsx` (Cozy starvation, save v79) |
| JSON export and import in every difficulty | built | `ui/SaveMenu.tsx`, `sim/save/saveFile.ts` |
| Modes: Surprise, Scenario, Free build, God Mode (flagged sandbox) | built | `sim/disaster.ts newDisaster`, `ui/SetupScreen.tsx`, `sim/godMode.ts`, `sim/report.ts` |
| Tone: mixed, pulpy disasters unlockable | built | `PULPY` flag per kind in `sim/disaster.ts` |

## 1. Structure
| Requirement | Status | Evidence |
|---|---|---|
| Phases: peacetime, warning, disaster, survival, report card | built | `sim/disaster.ts`, `sim/report.ts`, `ui/ReportCard.tsx` |
| Building continues on scavenged and produced materials | built | `sim/scavenge.ts`, `sim/forestry.ts`, `sim/barter.ts` |

## 2. Building
| Requirement | Status | Evidence |
|---|---|---|
| 2.1 Plot by region and parcel; size, slope, water table, soil, sun, trees, road, distance to town | built | `sim/site.ts`, `sim/lotListing.ts`, `sim/lots.ts`, `sim/land.ts` |
| 2.1 High ground, creek, forest effects | built | `sim/site.ts`, `sim/effects.ts`, `sim/fireRisk.ts` |
| 2.2 Tile grid plus freeform walls, fences, paths, trenches, beds | built | `game/PlacementTool.ts`, `game/PerimeterTool.ts`, `sim/perimeter.ts` |
| 2.2 Modular structure: foundation, walls, roof, interior with material choice | built | `sim/blueprints.ts`, `sim/housingStyles.ts` |
| 2.2 Rooms by function inside buildings | built | `assignRooms` in `sim/quarters.ts` (merged with save v126), `sim/houseHardening.ts` safe room, bunker modules |
| 2.2 Underground layer with its own view | built | `sim/bunkerLife.ts`, `game/buildkit/underground.ts`, key U |
| 2.3 Material stats (cost, time, skill, durability, protection, insulation, fire, visibility, beauty, repairability, home-made) | built | `sim/materials.ts`, `sim/housingStyles.ts` |
| 2.3 All eight materials (timber, log, rammed earth, stone, CMU, earthbag, steel container, glass) | built | `sim/housingStyles.ts`, `sim/perimeter.ts` |
| 2.3 Visible aging: patina, moss, rust, bleaching | built | `game/atmosphere/aging.ts` |
| 2.4 Defense computed from design (continuity, chokes, sightlines, dead ground, fall-back, road distance, lighting) | built | `sim/defenseReport.ts`, `sim/towers.ts`, `sim/battle.ts` |
| 2.4 Defense overlay (covered and blind zones) | built | Sightlines overlay, `game/sightlines/*` |
| 2.4 Visibility (road, air, night) and overlay | built | `sim/opsec.ts`, Sightlines Road / Ridge / Night |
| 2.4 Flow as extra labor hours, no overlay | built | `sim/flow.ts` (DECISIONS 2026-11-04) |
| 2.4 Fire: spacing, firebreaks, roofing, water access | built | `sim/effects.ts`, `sim/fireRisk.ts`, Terrain: Fire |
| 2.4 Comfort and beauty raise morale | built | `sim/comfort.ts`, `sim/mind.ts` |
| 2.5 Water: well, cistern, rain catchment, creek pump, filtration | built | `sim/water.ts`, `sim/blueprints.ts` |
| 2.5 Food buildings: garden, orchard, greenhouse, coop, goats, fishpond, smokehouse, root cellar | built | `sim/buildCatalog.ts` (`pond`, `wood_oven`, `root_cellar`, `apiary`); the smokehouse is the Smoker good and the kitchen's put-by chore (`sim/kitchen.ts`), not a separate building (partial, see the deferral row) |
| 2.5 Power: solar, micro-hydro, wind, generator plus fuel | built | `sim/utilities.ts`, `game/buildkit/renewableBuildings.ts` |
| 2.5 Power: wood gasifier | deferred | DECISIONS 2026-12-02 (GDS coverage pass): needs a new power-source type balanced against the fuel track |
| 2.5 Heat: wood stove, passive solar, thermal mass | built | `sim/heating.ts`, `sim/cold.ts` |
| 2.5 Waste: composting, septic | built | `sim/sanitation.ts`, `sim/farm.ts` (manure, compost) |
| 2.5 Comms: ham radio, antenna mast | built | `sim/radio.ts`, `sim/gear.ts` (`ham_rig`, `radio_mast`) |
| 2.5 Medical: infirmary | built | `sim/medical.ts`, `sim/quarters.ts` (sick bay role) |
| 2.5 Security: walls, gates, towers, lights, dogs, alarms | built | `sim/gateSecurity.ts`, `sim/towers.ts`, `sim/gear.ts` |
| 2.5 Workshop: repairs, crafting | built | `sim/parts.ts`, `sim/tools.ts`, kit piece `workshop`, `forge` |
| 2.5 Workshop: the sawmill | built here | `sim/sawmill.ts`, kit piece `sawmill` (PR for this pass) |

## 3. People
| Requirement | Status | Evidence |
|---|---|---|
| Family of 4 to 6, generated and named | built | `sim/family.ts` |
| Others join after the disaster | built | `sim/newcomers.ts`, `sim/kin.ts`, `sim/joinerHome.ts` |
| Skills gate building and running; learned by courses | built | `sim/skills.ts`, `sim/courses.ts` |
| Needs, morale, relationships, kids grow up | built | `sim/needs.ts`, `sim/mind.ts`, `sim/bonds.ts`, `sim/lineage.ts` |
| Jobs by schedule (watch, garden, chores) | built | `sim/schedule.ts`, `sim/daily.ts` |

## 4. Disasters
| Requirement | Status | Evidence |
|---|---|---|
| Grid-down, financial, lawless, drought, pandemic, nuclear, solar flare, wildfire, ash winter | built | `sim/disaster.ts`, `sim/disasters/*` |
| Runaway heat, ice age (owner-approved 2026-11-19) | built | `sim/disasters/ice_age.ts`, `sim/climateCurve.ts`, `docs/design/climate_disasters.md` |
| Cyberattack, zombies, invasion, civil war, bioweapon, asteroid, alien / unknown | built | `sim/disaster.ts` (kinds `cyberattack`, `zombies`, `invasion`, `civil_war`, `bioweapon`, `asteroid`, `unknown`), `sim/cyberMath.ts` |
| One primary plus a chained aftermath | built | `sim/disaster.ts` chains |
| Warning varies by disaster | built | `warn` ranges per kind in `sim/disaster.ts` |
| Visibility threat matrix (fortress vs gray man) | built | `sim/reputation.ts`, `sim/stealth.ts`, `sim/encounters.ts` |
| Neighbors: named households, disposition, radio net, trade, mutual aid | built | `sim/neighborLife.ts`, `sim/pact.ts`, `sim/neighborTrade.ts`, `sim/neighborLedger.ts` |
| Medical dependency per person (insulin, blood pressure, thyroid, asthma) | built | `sim/body.ts` |
| Run-level forced insulin or oxygen draw | deferred | the GDS itself says not built and not planned (owner decision 2026-11-12) |
| Nuclear severity rolled, nuclear winter | built | `sim/nuclear.ts`, `sim/winter.ts` |
| Slow climate disasters rules (not in first Surprise, never back to back with another winter, Cozy 1.5x, Hardcore 1.2x) | built | `sim/climateCurve.ts`, `sim/disaster.ts` |
| Government help-or-hinder roll | built | `sim/disaster.ts` |
| Civil war uses invented factions | built | `sim/disaster.ts`, `sim/invaders.ts` |
| Modes and peacetime length (Surprise random, Scenario short / medium / long, Free build) | built | `ui/SetupScreen.tsx`, `sim/disaster.ts` |
| News-ticker warning signs, darkening with tension | built | `ui/Ticker.tsx`, `sim/newsPool.ts` |
| Peacetime money: savings plus a day job that costs build hours | built | `sim/startFunds.ts`, `sim/weekender.ts`, `sim/economy.ts` |
| Money after the disaster: barter, cash fades | built | `sim/barter.ts`, `sim/finance.ts` |
| Collapse clock with tracks (power, water, fuel, food, medical, law, comms) | built | `sim/disaster.ts` (`tracks`) |
| Zombie herds as a pressure field; individuals as encounters | built | `sim/threats.ts` |
| Radiation: dose, PF, 7-10 decay, uptake by water, crops, livestock; overlay | built | `sim/radiation.ts`, `sim/nuclear.ts`, Blueprint PF readout |
| Gate choices move a humanity track graded on the card | built | `sim/report.ts`, `ui/GateCard.tsx` |
| Nuclear: four warning kinds, strike, dash, 2-week shelter life, neighbors at the hatch | built | `sim/nuclear.ts`, `sim/bunkerLife.ts`, `sim/felt/kinds/nuclear.ts` |
| Grid-down: causes, water depends on build, power priorities, generator audible, order curve, rural lag | built | `sim/blackout.ts`, `sim/utilities.ts`, `sim/opsec.ts` |
| Peacetime grid billed per kWh; solar grid-tied unless hybrid | built | `sim/utilities.ts` |
| Encounters: dossier, stances (hide, parley, warn off, defend, trade), vignette | built | `sim/encounters.ts`, `ui/GateCard.tsx`, `ui/BattleOverlay.tsx` |
| Food 2,000 to 2,500 kcal, spoilage, monotony | built | `sim/needs.ts`, `sim/shelf.ts` |
| Injuries, illness, radiation sickness; death by difficulty | built | `sim/body.ts`, `sim/medical.ts`, `sim/difficulty.ts` |
| Report card, newspaper style | built | `sim/report.ts`, `ui/ReportCard.tsx` |
| End of a run: recovery, 95 percent self-fed, family lost; endless continue | built | `sim/report.ts`, `sim/eras.ts` |
| Buying land: parcels, disposition, prices, benefits | built | `sim/land.ts`, `sim/landLadder.ts` |
| Bunker hardening: 4 upgrades, 3 tiers, per room, retrofit, visible inside | built | `sim/hardening.ts`, `game/buildkit/bunkerFurniture.ts` |
| EMP: Faraday room protects stored goods | built | `sim/hardening.ts`, `sim/disaster.ts` |
| Hiding in the bunker costs supplies and can be found | built | `sim/bunkerLife.ts` |
| Defense pays (measured tiers) | built | `scripts/defenseTiers.test.ts`, `sim/defenseTiers.test.ts` |
| Aftermath report says why (raid breakdown) | built | `sim/raidFacts.ts`, `sim/aftermath*.ts` |

## 5. Scale
| Requirement | Status | Evidence |
|---|---|---|
| 5.1 Arrivals of all five kinds (the Groups kind added 2026-12-03: `church_group`, `work_crew`, `travelers`) | built | `sim/newcomers.ts` (`groupReady`), `sim/encounters.ts`, `sim/newcomersGroups.test.ts` |
| 5.2 Dossier with hidden traits; negotiator skill and acquaintance decide what shows | built | `ui/GateCard.tsx`, `sim/gateVetting.ts` |
| 5.2 Options: take in, trial, trade and send on, turn away, point to a neighbor | built | `sim/trial.ts`, `sim/neighborLife.ts` (stances `take_in`, `trial`, `turn_away`, neighbor referral) |
| 5.3 Growth unlocks projects, housing, latrines, school | built | `sim/quarters.ts`, `game/buildkit/civicBuildings.ts` (Schoolroom, Grain mill, Trade post) |
| 5.3 Meeting hall, clinic | built | `game/buildkit/civicBuildings.ts`, `sim/civic.ts` (save v126) |
| 5.3 Stages homestead, compound, hamlet, walled village, small town | built | `sim/settlement.ts` |
| 5.3 Districts (residential, fields, workshops, defense ring) | built | `sim/zoning.ts` (district zoning with HOA covenants, save v126), `sim/rings.ts`, `sim/roadPlan.ts` |
| 5.3 Each stage raises visibility and threat attention | built | `sim/stageAttention.ts` (save v128): exposure points, raid pressure and crew size by stage |
| 5.3 Market | built | the Trade post is the market (owner decision 2026-12-23); `sim/market.ts` |
| 5.4 Rules votes from the hamlet stage (rations, night watch, admitted) | built | `sim/rules.ts` (DECISIONS 2026-11-09) |
| 5.4 Council, patriarch, factions, leaving | built | `sim/governance.ts`, `sim/rules.ts` (save v127); the vote stage stays at 15 living heads (owner decision 2026-12-23) |
| 5.5 Neighbor memory, mutual aid, trade, militia | built | `sim/neighborLedger.ts`, `sim/pact.ts`, `sim/barterSeason.ts` |
| 5.5 Absorbing neighbors | in progress | governance branch |
| 5.6 Play styles Hermit / Clan / Ark / Haven | built | `sim/settlement.ts`, shown on the card |

## 6. Presentation
| Requirement | Status | Evidence |
|---|---|---|
| UE-quality toolkit (sky, shadows, bloom, SSAO, grading, god rays) | built | `engine/world/*` |
| Weather, seasons, snow, water, wind trees | built | `engine/world/weather`, `season`, `water`, `trees` |
| Walk mode at eye level; photo mode with time and season | built | `engine/world/camera/TourController.ts`, `sim/photos.ts` |
| Overlays toggles: defense, visibility, fire, sun, shade | built | `game/sightlines/*`, `game/terrain/*`, `sim/fireRisk.ts`, `sim/shade.ts` |
| UI stays out of the way | built | `ui/hud/*` (layout A, declutter passes) |

## 7. MVP
Built and far exceeded: one region and parcel, a family, grid-down, gate arrivals, a report. God Mode from day one: `sim/godMode.ts`.

## 8. Tech
| Requirement | Status | Evidence |
|---|---|---|
| Stack (Vite, TS, React, Zustand, Three.js, Vitest) | built | `package.json` |
| Pure seeded `step(state)` over a plain `GameState` (no ECS) | built | `sim/engine.ts`; the GDS text already says so (it was updated to match before this pass) |
| Procedural art only | built | `engine/world/materials/normalMapGen.ts`; no asset files |
| 8.1 Step 1, the engine port (every module in the table) | built | `src/engine/world/*`, `docs/PORTING.md` |
| 8.1 Step 2, build kit with PBR materials, weathering, construction stages | built | `game/buildkit/*`, `game/atmosphere/aging.ts` |
| 8.1 Damage states: scorch, breach, rubble | built | `RaidDamage` kinds collapse, rubble, scorch, pocks that persist until repaired (save v128, `sim/structureDamage.ts`), broken glass `game/props/brokenGlass.ts`, soot and ruin looks in `game/fx/ruinedWorld.ts` |
| 8.1 Step 3, overlays | built | see section 6 |
| Quality tiers, instancing, merging, LOD, 60 fps and 30 fps | built | `engine/perf/*`, `game/perfCensus.ts`, `scripts/perfBudget.json` |
| QA screenshot harness | built | `scripts/shots.mjs`, `game/qaRender.ts` |

## 9. Open questions (all answered in DECISIONS.md)
| Question | Status | Evidence |
|---|---|---|
| 1 Parcel from a map or generated | built | seeded listings: `sim/lotListing.ts` |
| 2 Family backstory and goals | built | occupations, reroll, lifestyle: `sim/family.ts`, `sim/startFunds.ts` (the Prepper or Dreamer outlook is built light, `sim/archetype.ts`, save v134) |
| 3 Permadeath | built | `sim/difficulty.ts` |
| 4 Kids age into skilled adults | built | `sim/lineage.ts` |
| 5 End states beyond N years | built | `sim/eras.ts`, `sim/founded.ts`, `sim/report.ts` |
| 6 Joiners betray or leave with supplies | built | `sim/insider.ts`, `sim/trial.ts`, `sim/governance.ts` (restless, then leaves with a share) |

## 10. v1 additions
| Requirement | Status | Evidence |
|---|---|---|
| 10.1 Listings: water, timber, soil, slope, road, neighbors, prices follow features | built | `sim/lotListing.ts`, `sim/site.ts` |
| 10.2 Buying water: hauler truck, bottled, trailer | built | `sim/water.ts` (`orderTanker`, `waterPrice`, jugs, IBC tote, trailer) |
| 10.2 Storage tanks, cistern, tower, jugs | built | `sim/blueprints.ts`, `sim/water.ts` |
| 10.2 Rainwater with filter; greywater; wastewater purification; contamination | built | `sim/water.ts`, `sim/shelves.ts`, `sim/radiation.ts` |
| 10.3 Wild food by land, thinning game, licenses (deer, elk, small game, fishing; big game without a tag risks the warden's fine like small game) and poaching fines, traps, smoking, contamination | built | `sim/wildfood.ts`, `sim/wildlife.ts` |
| 10.4 Expiry and rotation, wear and service | built | `sim/shelf.ts`, `sim/parts.ts` |
| 10.4 Livestock: goats, pigs, rabbits, cow, bees | built | `sim/herd.ts`, `sim/swine.ts`, `sim/livestockPlague.ts`, `sim/greenhouse.ts` |
| 10.4 Vehicles: pickup, trailer, tractor | built | `sim/vehicles.ts` |
| 10.4 Courses and slow learning | built | `sim/courses.ts`, `sim/skills.ts` |
| 10.4 County: permits, inspections, property tax; neighbors notice deliveries | built | `sim/paperwork.ts`, `sim/permitWait.ts`, `sim/moneySinks.ts`, `sim/opsec.ts` |
| 10.4 HOA and zoning limits in peacetime (section 1) | built | `sim/zoning.ts` |
| 10.5 Firewood, freezing, outhouse-to-well distance, dysentery | built | `sim/heating.ts`, `sim/cold.ts`, `sim/sanitation.ts` |
| 10.5 Barter values, market day, mutual-aid pact, shared watch and harvest | built | `sim/barter.ts`, `sim/market.ts` (the crossroads market), `sim/pact.ts`, `sim/barterSeason.ts` |
| 10.5 Scavenging trips with finds that run out | built | `sim/scavenge.ts` |
| 10.5 Seed saving, forge, soap and candles, smokehouse (a good plus a kitchen chore), parts scarcer | built | `sim/crops.ts` (`seed_saved`), `sim/tradeChains.ts`, `sim/parts.ts` |
| 10.6 Chronic meds, infections, surgery checks, childbirth, dental | built | `sim/medical.ts`, `sim/body.ts`, `sim/peopleDepth.ts` |
| 10.6 Radio and rumors, scouting to confirm | built | `sim/radio.ts`, `sim/felt/radioKinds.ts`, `sim/scoutPlans.ts` |
| 10.6 Weather threats: blizzard, flood, hail, tornado, drought | built | `sim/felt/kinds/*`, `sim/effects.ts` |
| 10.6 Family life: kids learn, aging, pregnancy, grief, breakdown, schooling | built | `sim/lineage.ts`, `sim/peopleDepth.ts`, `sim/mind.ts`, kit piece `schoolroom` |
| 10.7 Three lifestyles, hired crews, crews build walls, caretaker, break-ins, upkeep slips, bug-out | built | `sim/weekender.ts`, `sim/crews.ts`, `sim/breakins.ts`, `sim/bugout.ts`, `sim/bugoutRoute.ts` |
| 10.8 Armory: tracked firearms, 2025 prices, background check delay, bulk-buy notice | built | `sim/armory.ts`, `sim/blackMarket.ts` |
| 10.8 Personal kit, watching, hardening, storage and upkeep | built | `sim/gear.ts`, `sim/houseHardening.ts` |
| 10.9 Budget by lifestyle, 2025 prices, improvements, hookups, nest egg by disaster, family varieties | built | `sim/startFunds.ts`, `sim/improvements.ts`, `sim/hookups.ts`, `sim/finance.ts`, `sim/family.ts` |
| 10.10 Metals: eagles, bars, junk silver, safe, cache, deposit box, spot drift | built | `sim/finance.ts`, `ui/ShopWindow.tsx` |
| 10.10 Barter goods and haggling; the Shop with tabs, cart and delivery | built | `sim/barter.ts`, `ui/ShopWindow.tsx`, `sim/shopQuickBuy.ts` |
| 10.11 Indefinite play, era variants, generations, chronicle, dynasty score, milestones | built | `sim/eras.ts`, `sim/lineage.ts`, `sim/founded.ts`, `sim/midGoals.ts` |

## Not in the GDS but built (listed so the spec can be updated)
Domes and the arcology (`sim/dome/`, `docs/DOME_COMPOUND.md`), the neighbor ledger and production chains, peace-year projects, weekly asks, autopilot, land ladder, guards and insider threat. GDS section 8 mentions only environment; see DECISIONS 2026-12-02 (GDS coverage pass).

## Built since v125 and not in the GDS (list so the spec can be updated)
Governance (v127), settlement stage attention and damage states (v128), wood-gas unit (v132), Prepper or Dreamer outlook (v134), crew-size ceiling (v137), security and information depth (v138), armory depth (v140, v151, v153), skills depth (v146), wild food and water by biome (v147), terrain hazards and lot kinds (v148 to v150), neighbor and stranger chains (v152), toilet and trash plan, practice runs, family communication plan (v154 to v156), food and water depth (v157), kids, pets and elders (v158), aging and succession (v159), cats, a vet and letting a pet go (v160). Rows by DECISIONS date: `docs/DECISIONS_INDEX.md`.

## Counts
Rows: about 120. Built: every row. Deferred: run-level medical dependency, a separate smokehouse building (struck: the smokehouse is a good plus a chore), a standalone gasifier power source. Built by the 2026-12-23 pass: the stale 5.3, 5.4 and 8.1 rows and the market line.
