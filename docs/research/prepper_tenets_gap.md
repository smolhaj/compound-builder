# Prepper tenets gap report

Date: 2026-12-11. Scope: does Compound Builder miss any core prepper or survival tenet? Method: read the design docs and the player manual, then searched the open web for what prepper and preparedness sources repeat. This is a research note, not a design: every gap is framed as a question for the owner (repo rule: ask before inventing mechanics). No balance numbers are proposed.

## How far to trust this

- Search results came back as summaries of pages; I did not open full pages. Source names and links are the pages those searches returned. Counts of "sources that agree" are counts of those returned pages.
- Reddit (r/preppers, r/homestead, r/Prepperintel) was not reachable through search. One mirror of an r/preppers thread appeared in results (linked under Drills). Treat "what Reddit says" as unverified; the claims below rest on blogs, retailer guides, extension services and government pages.
- Prepper blogs are often retailers. I weight a point by how many unrelated sources repeat it, and I mark government or extension pages separately.
- Nothing here was checked against a running game. Coverage claims come from reading `docs/MANUAL.md` (generated from game data), `docs/DEPTH_AUDIT.md`, `CLAUDE.md` and grepping `src/sim`.

## 1. What the game already covers (inventory)

Read: `COMPOUND_BUILDER_GDS.md`, `CLAUDE.md`, `docs/DEPTH_AUDIT.md`, `docs/MANUAL.md`, `docs/BACKLOG.md`.

| Area | Where it lives |
|---|---|
| Rule of threes: shelter, water, food, power, defense as the first-hour checklist | `sim/operational.ts`, manual "The four pillars", "Get operational" |
| Water: wells, cisterns, treatment, boiling, hand pump, thirst, graywater, dysentery from a privy near a well | `sim/purify.ts`, `waterTreat.ts`, `thirst.ts`, `sanitation.ts`; manual "Water" |
| Food: pantry, expiry and rotation, Mylar and absorbers, diet variety in the morale target, canning, farm, livestock, wild food | `sim/pantry.ts`, `shelf.ts`, `needs.ts` (variety), `kitchen.ts`, `farm.ts` |
| Power and fuel: off-grid sources, generator wear, fuel shelf life and stabilizer, wood-gas, firewood by season | `sim/utilities.ts`, `renewables.ts`, `heating.ts`, `woodgas.ts` |
| Medical: chronic meds, antibiotics, infection, surgery, childbirth, dental, medical books, first-aid course, helipad evacuation | `sim/medical.ts`, `body.ts`, `courses.ts`, `outposts.ts` |
| Defense and security: walls, towers, guards, vetting, insiders, dogs, armory, raids, stealth and fortress reputation | `sim/battle.ts`, `guards.ts`, `insider.ts`, `stealth.ts`, `reputation.ts` |
| OPSEC and the grey man: neighbors notice deliveries, chimney and night noise, one posture | `sim/opsec.ts`, `stealth.ts` |
| Comms and news: ham, emergency radio, rumors, scouting, signals | `sim/radio.ts`, `rumors.ts`; manual "News, scouting and signals" |
| Faraday and EMP: EMP, solar flare, spares in a metal box | `sim/disasters/emp.ts`, `flareFry.ts` |
| Bug-out and bug-in: bug-out bag, buried cache, helicopter charter, "stranded on the road", the weekender phase | `sim/bugout.ts`, `weekender.ts`; manual "Weekenders and the trip home" |
| Community: mutual-aid pact, shared watch, shared harvest, barter, favor ledger, trade chains, joiners, orphans | `sim/pact.ts`, `neighborLife.ts`, `neighborLedger.ts`, `tradeChains.ts` |
| Skills and training: skills by practice, courses, books, apprentices, school | `sim/skills.ts`, `courses.ts` |
| Morale and mind: grief, depression, breakdown, cards and board games, bonds | `sim/mind.ts`, `grief.ts`, `bonds.ts`; manual Medical and household |
| Money and barter: cash, gold and silver, bank freeze, barter values, market day | `sim/economy.ts`, `barter.ts`, `market.ts` |
| Disasters: about 30 kinds, including grid-down, nuclear, pandemic, financial collapse, wildfire, flood, quake, solar flare, EMP, famine, water war, fuel shock | manual "The disasters" |
| Long game: generations, heirs, succession, founded tiers | `sim/lineage.ts`, `founded.ts` |

Conclusion: the game is broader than any single prepper checklist I found. The gaps below are narrow.

## 2. Ranked gap report

Ranking weighs how many independent sources repeat the point, then how little the game covers it. "Core" means most sources agree. Size: S under a week of work, M a feature, L a system.

### Gap 1. A toilet and trash plan when the pipes stop (partial, core, M)

- **Preppers say:** a sanitation plan is a top neglected prep. Sources: [Prepping Across America](https://www.preppingacrossamerica.com/prepping-basics/common-prepping-mistakes/) (weak sanitation in its mistakes list); [Oregon State Extension](https://extension.oregonstate.edu/catalog/pub/em9334), [Utah Be Ready](https://beready.utah.gov/family-preparedness/12-areas-of-preparedness/hygiene-sanitation), [Washington County, OR](https://washingtoncountyor.gov/take5/disaster-sanitation) (sewer recovery is slower than water; typhoid, dysentery and cholera follow bad waste handling; two-bucket toilets, pit latrines, trash kept from flies and rats, handwashing); [TruePrepper waste page](https://www.trueprepper.com/waste-sanitation/). Six pages.
- **Game:** partial. `sim/sanitation.ts` models a privy or manure yard fouling a well and feeds dysentery. `sim/utilities.ts` has septic so toilets flush. Hygiene supplies are a shop good (manual line 1024). I found no trash or garbage system, no "toilet fails when water or septic is out" fallback, and no handwashing or vermin rule.
- **Option for the owner:** should a dead septic or dry tank change how the family handles waste (two-bucket, latrine) and carry a disease risk, the way a bad privy already does? Should trash and flies be a thing at all, or is that too small for the game?
- **Mismatch:** none found.

### Gap 2. A family communication plan and check-ins (partial, core, S to M)

- **Preppers and agencies say:** pick an out-of-area contact, two meeting places (near and far), a backup method in order (PACE: primary, alternate, contingency, emergency), practice it yearly. Sources: [Ready.gov make a plan](https://ready.gov/kids/make-a-plan), [Pennsylvania Ready](https://ready.pa.gov/BePrepared/MakeaPlan/Pages/Family-Emergency-Plan.aspx), [Missouri Ready in 3](https://health.mo.gov/emergencies/readyin3/plan.php), [CISA PACE plan](https://cisa.gov/resources-tools/resources/leveraging-pace-plan-emergency-communications-ecosystem), [Wikipedia on PACE](https://en.wikipedia.org/wiki/PACE_(communication_methodology)), [Prepper Journal](https://theprepperjournal.com/2013/05/10/hardening-prepper-communications-against-emp/?amp). The mistakes roundups also list "no communication plan with family and friends" (stated in the search summary of those lists; I did not pin it to one page).
- **Game:** partial. `sim/radio.ts` brings news in (ham, hand-crank radio). `weekender.ts` has the "stranded on the road" card and a trip home. I found no way for the player to set how the family reaches absent members (a child at school, a worker on a run, a guard on patrol) or what happens when phones die. `sim/pace.ts` is the build pace, not PACE.
- **Option:** is a short "check-in and rally" setting worth adding for absent people when comms fail (handheld radios, a fallback meeting spot), or is radio-for-news enough?
- **Mismatch:** none found.

### Gap 3. Practice runs: test your preps before the event (not covered as a player action, core, M)

- **Preppers say:** run a grid-down or no-water weekend, then do an after-action review and repeat. Sources: [The Grow Network](https://thegrownetwork.com/the-5-minute-prepper-8-practice-with-a-grid-down-weekend), [The Survival Podcast: Ten ways to test your preps](https://www.thesurvivalpodcast.com/10-ways-to-test-preps), [Prepper on the Plains: blackout drills](https://prepperontheplains.blogspot.com/2025/10/home-blackout-drills.html), [My Patriot Supply: 72-hour test](https://www.mypatriotsupply.com/blogs/scout/don-t-just-prep-prove-it-take-the-72-hour-survival-test), [Be Prepared: Go dark for a day](https://www.beprepared.com/blog/18288/go-dark-for-a-day), an [r/preppers mirror thread on 48 hours with no water](https://libreddit.winscloud.net/r/preppers/comments/1monfvq/48_hours_with_no_running_water_in_a_small_flat). Seven pages, the most agreement of any item here.
- **Game:** not covered as a mechanic. The weekender phase and the first-hour "Get operational" checklist teach the same lesson indirectly, and lesson cards (`sim/lessons.ts`) explain failures after they happen. "Lessons and drills" in the Family panel are classes, not rehearsals.
- **Option:** would a voluntary "dry run" (cut the main power or water for a day in the weekender or pre-warning phase and report what failed) fit the teaching approach, or does that duplicate lesson cards?
- **Mismatch:** the game's warning days (1 to 200 per disaster) give time to react; most prepper sources assume little or no notice. Question: is that deliberate for the first hour, and should some disasters give no warning?

### Gap 4. Skills over gear: the shop can buy a kit that the family cannot use (partial, core, M)

- **Preppers say:** gear without skills is the most-cited mistake. Sources: [Be Prepared Top 15](http://www.beprepared.com/blogs/articles/top-15-prepping-mistakes-and-how-to-fix-them), [DIY Prepper](https://www.diyprepper.com/mistakes-preppers-make/), [Homestead How-To](https://homesteadhow-to.com/costly-mistakes-even-experienced-preppers-make/), [Ask a Prepper](https://www.askaprepper.com/50-mistakes-even-the-most-advanced-preppers-make/), [Backdoor Survival](https://www.backdoorsurvival.com/50-mistakes-made-by-preppers/), [The Survival Life](https://thesurvivallife.com/common-prepping-mistakes.html). Six pages.
- **Game:** partial. Skills grow with practice and gate many jobs (medic level, mechanic for the wood-gas unit, the "Nobody here knows how" entry). But `sim/shopQuickBuy.ts` ("Add everything I'm missing", complete kits) lets money buy full coverage in one click.
- **Option:** should a bought thing that nobody can run (a ham rig with no operator, a medical kit with no medic) show as "owned but unusable" in the readiness checklist, so cash alone does not read as "ready"? The game may already do some of this; I did not trace each good.
- **Mismatch (play style):** one-click kit buying rewards the style preppers call the top mistake. Whether to change it is an owner call; it is also a beginner-friendly feature.

### Gap 5. Fitness and carrying capacity (not covered beyond duty suitability, semi-core, M to L)

- **Preppers say:** fitness is neglected, and a bag too heavy to carry is a common flaw. Sources: [Prepping Across America](https://www.preppingacrossamerica.com/prepping-basics/common-prepping-mistakes/), [TheSurvivalMom](https://thesurvivalmom.com/prepper-plan-physical-fitness/), [TruePrepper fitness](https://trueprepper.com/?p=4855), [OffGridWeb](https://www.offgridweb.com/preparation/meet-shtf-fitness-standards), [Red Alerts](https://redalerts.substack.com/p/a-note-on-physical-fitness-for-preppers), an [r/preppers mirror thread](https://pol1.lr.ggtyler.dev/r/preppers/comments/15hl8lq/make_sure_you_can_actually_lift_your_bob). Bag weight advice ranges 24 to 50 lb across sources; I did not verify any number.
- **Game:** `sim/daily.ts` `fitness()` rates who suits a duty from health, age and tiredness (a per-day thing). The bug-out bag is "about 40 lb" (manual line 1115). I found no long-run conditioning stat and no link between bag weight and who can carry it. Not verified by reading `bugout.ts`.
- **Option:** should walking out with 40 lb depend on age and health (kids, elders, the injured), and should regular hard work train the body over seasons? Or is that already implied by health and age?
- **Mismatch:** none.

### Gap 6. Home fire and everyday emergencies (partial, core among agencies, S)

- **Preppers say:** plan for everyday emergencies, not only catastrophes. Source: [Prepping Across America mistakes](https://www.preppingacrossamerica.com/prepping-basics/common-prepping-mistakes/), [Ask a Prepper](https://www.askaprepper.com/50-mistakes-even-the-most-advanced-preppers-make/), [Ready.gov kit](https://www.ready.gov/kit) (first aid, flashlights, radio).
- **Game:** wildfire spacing and firebreaks are modeled (`sim/fireRisk.ts`, `fireResponse.ts`). Manual says everyday accidents, illness and predators are a difficulty knob. Carbon monoxide shows in `sim/needs.ts` and `vitals.ts`. I found no smoke alarm, extinguisher or chimney-fire goods in the manual (searched; zero hits).
- **Option:** is a small set of cheap safety goods (alarms, extinguishers) that change house-fire and CO outcomes worth adding, or is that below the game's level?

### Gap 7. Documents and records go-folder (not covered, niche, S)

- **Say:** copies of IDs, deeds, insurance and medical records in a waterproof place. Source: Ready.gov, Red Cross and county checklists returned by search ([Red Cross checklist](https://redcross.org/content/dam/redcross/local/NCCR/kit_checklist.pdf), [Ready.gov kit](https://www.ready.gov/kit)). I did not confirm the documents line on those pages from the summaries, so treat this as unverified. Prepper sites rarely stress it.
- **Game:** not covered. The Paperwork panel and insurance exist (`sim/paperwork.ts`).
- **Option:** probably skip. A single card ("lost the deed in the fire") would be the cheapest form.

### Gap 8. Heirs who do not know the preps (covered by long game, but unconnected)

- **Say:** heirs sell stored food and gear cheap because they never knew. Source: [Prepping Across America](https://www.preppingacrossamerica.com/prepping-basics/common-prepping-mistakes/) (one anecdote; not widely repeated).
- **Game:** covered in spirit: succession, heirlooms, favors halving at succession (`sim/lineage.ts`, `founded.ts`). Whether the new head "does not know" where things are is not modeled. Niche; skip.

## 3. Covered tenets, for the record

| Tenet | Sources that agree | Game |
|---|---|---|
| Rule of threes (air, shelter, water, food) | [Wikipedia](https://www.wikipedia.com/wiki/Rule_of_threes_(survival)), [TruePrepper](https://www.trueprepper.com/survival-rule-of-3/), [Art of Manliness](https://www.artofmanliness.com/skills/survival/the-rule-of-threes-for-survival/), [NRA Family](https://www.nrafamily.org/content/fieldcraft-friday-the-rule-of-threes/), more | Fully: four pillars and "Get operational" |
| Bug in by default, bug out as the contingency | [The Prepared](https://theprepared.com/prepping-basics/guides/bug-in-vs-bug-out/), [Provident Prepper](https://theprovidentprepper.org/bug-out-or-bug-in-how-to-know-when-to-go-or-stay/), [Survival Frog](https://www.survivalfrog.com/blogs/survival/million-dollar-prepper-question-to-stay-or-go-the-benefits-and-dangers-of-bugging-in-vs-bugging-out), [Fortified Preppers](https://fortifiedpreppers.com/bug-in-vs-bug-out/) | Fully: the game is bug-in with a bug-out option (`bugout.ts`, bag, cache, charter). No source on a get-home bag was returned by search |
| OPSEC and grey man | [Preparedness Advice](https://preparednessadvice.com/?p=14333), [Organic Prepper on Selco](https://www.theorganicprepper.com/selco-explains-how-and-why-to-be-the-gray-man/), [Modern Survival Blog](https://modernsurvivalblog.com/security/what-is-opsec/), [Prepper Journal](https://theprepperjournal.com/2014/05/22/prepping-101-opsec/), [Preppers Will](https://prepperswill.com/how-prepper-opsec-mistakes-turn-you-into-a-target) | Fully: `opsec.ts`, `stealth.ts`; neighbors as the main leak matches the sources |
| Do not go it alone (MAG, community) | [TruePrepper](https://trueprepper.com/find-preppers-area/) plus the mistakes lists | Fully: pact, shared watch, trade, joiners |
| Water is underestimated | the mistakes lists above | Fully, and the game is stricter than most sources |
| Rotate food; store what you eat | [MSU Extension FIFO](https://www.canr.msu.edu/news/keep_food_safe_by_implementing_the_fifo_system), [Be Prepared](https://www.beprepared.com/blogs/articles/how-to-use-food-storage-without-wasting-a-thing), [SurvivalBlog](https://survivalblog.com/?p=23344), 1982 LDS Ensign note ([Church](https://www.churchofjesuschrist.org/study/ensign/1982/07/random-sampler/rotating-your-food-storage)) | Fully: shelf life, rotation, diet variety. Appetite fatigue not named in any source I got |
| Medical: supplies plus training; dental; chronic meds | [SurvivalBlog](https://survivalblog.com/?p=16684), [TruePrepper](https://trueprepper.com/antibiotics-preppers-emergency-supply/), [Organic Prepper](https://www.theorganicprepper.com/prepper-medical-supplies/), [Prepper Journal](https://theprepperjournal.com/2018/07/03/beyond-antibiotics-20-medical-supplies-to-store-for-teotwawki/?amp), [mdcreekmore](https://mdcreekmore.com/preppers-first-aid-and-medical-checklist/) | Fully: medical books, first-aid course, antibiotics, dental. Vet or fish antibiotics are a niche, legally gray prepper practice; the game need not model it |
| Barter goods: consumables, medical, fire, alcohol, coffee | [Super Prepper](https://www.superprepper.com/shtf-bartering-items-to-stockpile), [mdcreekmore](https://mdcreekmore.com/top-10-items-can-barter-shtf/), [Modern Survival Blog](https://modernsurvivalblog.com/preps/valuable-items-for-barter-after-shtf), [Survival Frog](https://www.survivalfrog.com/blogs/survival/trading-when-shtf-survival-bartering-tips-and-top-25-items-to-have) | Fully: `barter.ts`, `tradeGoods.ts`, swap days. Sources split on bartering ammo; the game has an armory and a black market |
| Mental health and morale; boredom; comfort items | [Marines CREST manual](https://www.tecom.marines.mil/Portals/120/Docs/Student%20Materials/CREST%20Manual/RP0401.pdf), [UVU Emergency Management](https://uvu.edu/emergencymanagement/preparedness_quest/build_a_kit/home_kit_didyouknow.html), [National Geographic](https://www.nationalgeographic.com/history/article/how-polar-explorers-survived-months-isolation-without-cracking) | Fully: `mind.ts`, `grief.ts`, cards and board games good |
| Faraday cage, EMP, handheld radios | [Survival Mom](https://thesurvivalmom.com/whats-in-your-faraday-cage-a-common-sense-guide-to-preparing-for-an-emp/), [Modern Survival Blog](https://modernsurvivalblog.com/emp/what-to-store-in-a-faraday-cage-for-emp-protection/), [Organic Prepper](https://www.theorganicprepper.com/?p=16388), [TruePrepper](https://trueprepper.com/prepare-for-emp/), [Prepper Journal](https://theprepperjournal.com/2013/05/10/hardening-prepper-communications-against-emp/?amp) | Fully: EMP and flare disasters with a spares box. Sources disagree on grounding and say cages must be tested with the real radios. Handheld GMRS is a minor mention in the manual |

## 4. Things the game covers that preppers rarely care about

Domes and the arcology, raid cutscenes and a battle timeline, a cult takeover, zombies, invasion, asteroid and "unknown event" disasters (marked pulpy), machine-gun and armory depth, moats and tunnels, dynasty tiers and epilogues, a land ladder and county closings, courtship and traits. These are design choices, not errors.

## 5. Summary of the ask

Top five worth an owner decision, in order: toilet and trash plan; family comms and check-in plan; practice runs; kit-without-skills readiness; fitness and carrying. Everything else is covered or niche. Nothing here conflicts with the stack or the GDS; each item needs an owner yes or no before any design work.
