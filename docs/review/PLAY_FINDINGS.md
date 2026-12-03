# Play review: Compound Builder as it plays now (origin/main 1e9c1c32, 2026-12-03)

Reviewer stance: a new player who has read nothing. Real Chromium via Playwright (software GL, so frame times are CPU-side only), desktop 1280x800 and 1920x1080, the `scripts/playQa*.mjs` harness plus five new review scenarios (`scripts/playQa.rv1..rv5.mjs`, committed here). Wizard, shop, goal button, panels, menu, cameras and gate cards were driven through the real UI (buttons). Placement and time-advance used the QA hooks (`__cb.tool`, `advance()`), so "time passes" is faster than a human would feel. No game code was changed.

Raw logs are not committed; shots are in `docs/review/shots` (30 of about 140 taken; every cited frame was opened and read).

## Segments run (35)

1-10. New-game wizard, ten region/difficulty/lot combos (Appalachia Cozy, Mountain West Standard, Desert Southwest Hardcore, Pacific Northwest Standard poorest lot, Great Plains Standard priciest lot, New England Cozy farmhouse, Ozarks Hardcore steep lot, Texas Hill Country Standard, Upper Midwest Standard, Rust Belt Standard), first frame of each (1280 and 1920).
11. Wizard steps at 1920 (region, land, family).
12. First hour, Appalachia Standard, 1920: tips, goal button, starter compound preview, Place all.
13. First purchase: shop, "Add everything I'm missing", order supplies, hire a crew.
14. First build: what the goal card and the Build tab say while the house waits for its permit.
15. First night (dusk to 02:42, 1920).
16. First 30 days, tracking the "What to do now" card every 3 days.
17. Mountain West "first time" script: starter compound to day 30, gates, evening (existing `playQa.firsttime`).
18. First raid, card (day 572, "Wave 1: an armed crew").
19. First raid, cutscene (scene 1 of 2 "Probing the line").
20. First raid, aftermath report ("They broke through").
21. Mid-game year: Upper Midwest farmhouse lot, goal button every 20 days to day 500.
22-23. Every bottom-bar panel at 1280 and at 1920 (Build, Projects, Supplies, Utilities, Land, Family, Outside, Defense, Years, Board, Log).
24. Field Guide (I) and the top menu.
25-29. Disaster starts: nuclear (Great Plains Hardcore), wildfire (PNW), pandemic (Upper Midwest Cozy), financial (Ozarks), mega quake (Desert Southwest); warning, impact, +20 days.
30. Established line at year 13 and year 21 (clock jumped by state edit: synthetic).
31. Dome build card on a $25M start (Mountain West).
32. Save: top menu, Export save (45 KB file written), reload, Continue.
33. Camera modes: Diorama, Walk, Fly, Tour.
34. Quality tiers Low/Medium/High (render JS time only).
35. `perfProbe.mjs` 12-person, 28-structure compound, Low/Medium/High, day/night, aerial/eye.

## Early-game session, in plain language (Appalachia, Standard, 1920, Surprise mode)

You pick a region and a lot. The listing card for a $39,500 5-acre gorge-side parcel says "Leaves $..." and the footer tells you what is left, so you do see the cost. You press "Buy it and start" and the world loads paused, April 12, 06:00, with $981,315 in the bank. A small card says "Welcome. The clock is paused... follow What to do now". Three tips; "Start" runs the clock.

The left card says "A roof for the family. No roof yet" with one big button, "Lay out a starter compound". That is a good first click. It opens the Build drawer and draws a yellow property outline and ghosts on the map: eight pieces (timber cabin, well, outhouse, solar, battery shed, garden, root cellar, yard fence) for about $130k, with "Place all", "One by one" or "Cancel". After Place all the card changes to "A bed for everyone... Order what the plans need (~$126,405)". One more click orders supplies; the next nudge is "Hire a crew (~$84,000)". Then it gets quiet and a little odd.

The cabin has a 13-day permit review and 1,400 labor hours. Four people have no roof for the whole time, and the card keeps saying "Rent a place to sleep while the house goes up (4 people outside)" with a $119-a-night motel button, "Only 1 day of food put by", and a permit-runner offer. Nothing is wrong, nothing is urgent, and the same three lines sit there for 31 days. At day 31 (May 14) nothing was finished (built 0 of 7), mood had slid from 70 to 61, and the only thing that changed was "This slope needs a retaining wall". A new player will either click everything (fine, $330 of staples solves the food nag) or feel the game has stopped. It never tells you "the house is coming in about N days".

The first night frame (02:42) is a very blue snow scene with white pegs where the buildings will go; readable, pretty, and nothing happens in it.

In the Mountain West script run the same opening plays better, because the crew is hired and the house goes up: by day 30 power is on (4.8 kW) and the card says "Only 1 day of food put by". The first raid card arrives at day 572 (the 18-month peace setting I chose): a night-time card with odds ("you hold about 3 in 10, someone of yours killed or taken about 8 in 10", "walls 17%") and Hide / Parley / Defend / Trade. The cutscene is the best-looking part of the game: a dusk hillside, named defenders, captions ("Two lean shapes at the edge of the field. No lights."), Skip scene / Skip all. The aftermath card ("They broke through... Killed Sara, Joan, Owen ... 5 killed") lists causes with FAILED tags (no tower, dogs could not stop the crew, no cameras). A first-time player who followed only the goal button lost half the family in the first fight, which feels harsh but the card explains why.

## Mid-game session, in plain language (Upper Midwest farmhouse, Standard)

You start in an old farmhouse with $295k. The goal button builds the starter compound; by day 60 everything is built and money is $201k. Then you wait. Two "kin" arrival cards (day 160, day 270) offer to take people in; accepting brings cash ($209k to $350k, $357k to $442k) and mouths. By day 500: seven people over three generations, a hedge-fenced yard, solar, a garden, $468k, mood 77, "Vulnerable 39". The card says "The pantry runs short in about 30 days: Top up the pantry ($5,050)" and "A bed for everyone: Stake a modular home". The place looks great from above (hedge square, solar, farmhouse with smoke). Panels are dense but organized: the Board "Status" tab is excellent (days with no resupply per resource, "Waiting on you", defense gaps). The Family tab lists seven people with need bars, "Dinner together tonight, 500 days running", rest-day / campfire / service buttons, courtship line. The Years tab shows "Established: year 1 of 12. 11 more years, 180 more fed days in a row". Milestone cards ("The first child born on the place") pop up as a centered paper card and sit on top of whatever panel you opened until you press OK; at 1280 a goal toast also covers the panel header and its tab row. In 500 days there were no raids, no weekly-ask or trade interruptions that I could see by the log; the Log shows "The loose hardware was left another week" style chores and a "well pump has failed" repair paid automatically.

## Confirmation of the known oddities

- Operational chips vs summary line disagree: CONFIRMED, repeatedly. Frames: chips "1/5" with "Get operational: 0 of 4 done" (ft day 0); chips "3/5" with "1 of 3 done" (New England, Ozarks, Upper Midwest); chips "0/5" with "0 of 6 done"; chips "2/5" with "3 of 5 done" (mid-game). The summary appears to count a different set (it changes denominator 3, 4, 5, 6 and label "Get operational / Make the place defensible / The long blackout: the first week") than the five chips. Both are on screen at once.
- Standard start cash varies: CONFIRMED and wider than $300-480k. Standard starts seen: $37,135 (80 acres picked as poorest), $217k, $261k, $295k, $314k, $454k, $538k, $672k, $981k. Most of it is the lot and the random family/lifestyle, but a player who picks a big parcel can start with $37k and no clear warning beyond "Leaves $..." (footer text).
- Permit waits of 21 days: CONFIRMED for a cottage in Mountain West ("The cottage permit has 21 days left: pay to rush it", $4,000 to rush, 11 days); timber cabin 13 days. Build cards show "13-day review". Well explained, but it makes the first month feel idle.
- Persistent nags: CONFIRMED. "4 people outside" with a motel button and "Only 1 day of food put by" stayed from day 1 to day 31 (day 4, 7, 10, ... 31 all identical). The pantry nag then reappears every season ("runs short in about 30 days"). A stuck order nag ("Old farmhouse (roof repair) has been stuck 516 / 549 / 2,949 days") also persists forever and is red.
- "Hire a crew" nudge persists after "a crew is already on it": PARTLY CONFIRMED. After clicking Hire a crew the nudge still read "Hire a crew (~$84,000)" and the cash did not change that frame; a yellow line "Could not hire them: a crew is already on it." sat in the card in the Mountain West run (frame 10). In the Appalachia run the nudge disappeared by the next time step. So: the message is shown as an error when the crew exists, and the nudge lags by a few game hours.
- Black empty rectangle at lower right of 1920 Family frames: NOT REPRODUCED. 1920 Family panel (mid-game), 1920 wizard family step and 1920 start frames are clean. Not tested: the Family panel on a small-family start at 1920.

## Other defects found

1. Wrong season visuals at start. Several April 12 starts show snow-covered ground with leafed trees and pink blossoms: Appalachia, Ozarks, New England, and the Desert Southwest start which looks like a pale snowfield with desert shrubs (frame 07). Texas Hill Country (dry grass) looked right. Day 31 in Appalachia is full green, so the ground-snow is a start-of-run texture/season mismatch.
2. Continue after reload restored day 1 (cash $37,485) when I had advanced 40 days by `advance(40)` and waited 2.5 s. The "Where we left off" card shows Apr 12, Year 1. Possibly autosave only fires on the real game loop, not on a scripted advance; UNCONFIRMED as a player-visible bug. Export save wrote a 45 KB file; import was not tested.
3. First-day welcome tip ("Tip 1 of 3") stays on screen over later modals if never dismissed (it overlapped a Milestone card at day 550). Only a scripted-player artifact, but the card does not time out.
4. Overlapping layers: centered Milestone card plus welcome tip plus panel; goal toast covering the panel title and tab row at 1280 (frame 17).
5. "Defense" in the bottom bar opens the Build drawer filtered to Defense with the title "Build", not a defense page (frame 21). The Defense hub (Board, tabs) is elsewhere; discoverability is odd.
6. Grammar: "1 rounds of ammunition" (raid aftermath).
7. Wildfire impact frame is almost entirely black/dark red from above; the house is a few pixels. Readable text, unreadable world (frame 28).
8. Stuck-order text: "the Old farmhouse (roof repair) has been stuck 2,949 days" is a stuck project the player never created; in disaster runs the Order button says "Cannot order that now (nobody is delivering)".
9. Wizard (1920): the modal is 860 px wide on a plain black field; no world preview behind it, lots of empty space; region cards truncate descriptions with ellipses. Fine, but flat.
10. The Dome build card is clear (cost, work weeks, permit, air hours) but a $2.6M geodesic dome next to a $37k start would never be reachable by a normal player; was shown on a rich start only.
11. No error in the browser console or NaN text was recorded by the harness across all runs except where listed above (the harness scans for NaN, undefined, [object]).

## Performance feel (software GL, CPU-side; no real GPU)

`perfProbe.mjs`, 12 people, 28 structures, 4 dogs, 7 vehicles, 1280x800, 10 frames:

| tier / view | frame ms (p95) | draw calls | triangles | heap |
|---|---|---|---|---|
| low day aerial / eye | 18.2 (46.2) / 12.8 (20.2) | 549 / 322 | 659k / 724k | 126 MB |
| low night aerial / eye | 20.4 (31.0) / 13.7 (18.4) | 583 / 328 | 789k / 724k | 132 MB |
| medium day aerial / eye | 17.8 (26.9) / 16.3 (27.7) | 575 / 323 | 797k / 732k | 132 MB |
| medium night aerial / eye | 16.7 (21.9) / 11.1 (19.1) | 582 / 326 | 796k / 730k | 134 MB |
| high day aerial / eye | 28.4 (58.4) / 489 (p95 4,731) | 848 / 485 | 1.49M / 1.02M | 162 MB |
| high night aerial / eye | 17.7 (30.5) / 12.2 (20.9) | 577 / 325 | 796k / 730k | 144 MB |

Read: Low and Medium are close; High day aerial is about 1.6x. The one 4.7 s hitch (high/day/eye, 16 new programs compiled) is a first-use shader compile; it would be a visible freeze on a real GPU too. The aerial draw-call counts (549 to 848) are above the 430 showcase budget, but this is a built-out compound, not the showcase scene. One `renderNow()` takes 0.7 s on all three tiers under software GL (not meaningful for GPU feel). Load time: wizard to first playable frame was 4 to 12 s in dev mode; the production `loadProbe` was NOT run.

## Area reviews (what works, what is confusing, improvements, score)

### 1. New-game wizard (4/5)
Works: three clear steps, region cards with price range and winters, the lot listings show cost and what is left, "Where the money came from", a sandbox / Free build / God Mode ladder, a visible Standard description ("The intended game").
Confusing: Difficulty is at the very bottom of step 3 under a long scroll; the Disaster select appears only after choosing Scenario; start cash is wildly lot-dependent (see above); no preview of the world.
Improve: show "cash after land" as a coloured warning below a threshold ($50k), and put Difficulty above the family cards.

### 2. First hour and first purchase (3.5/5)
Works: the "What to do now" card with one big button is a strong onboarding device; the starter compound preview with cost first and Place all / One by one is excellent; the shop "Add everything I'm missing" is friendly.
Confusing: the three static nags for a month; the Operational chips vs summary mismatch; permit waits with no "ready in N days" estimate; "4 people outside" with no automatic motel booking; a $981k start still says "1 day of food".
Improve: one summary line "Your house is ready about May 20"; make nags dismissible or snooze for 7 days; one "Fix the basics" button that buys staples, books the motel and hires the crew.

### 3. First night (3/5)
Works: the lighting and snow look is moody. Confusing: nothing to do or see at night yet except blue emptiness; no first-night prompt ("light a fire?"). Improve: a short night tip or a lit window / campfire for the first evening.

### 4. First raid, cutscene, aftermath (4.5/5)
Works: odds in plain words, a nine-line breakdown of why you lost, readable cutscene captions, Skip. Confusing: the gate card needs scrolling ("More below") before the Parley options are fully visible; Pay-a-toll and A-meal-and-the-road are greyed because you lack goods, but the card does not say what to stock; "1 rounds". Improve: show the top three things that would have changed the result before the fight (tower, cameras, wall).

### 5. Mid-game year (3.5/5)
Works: Board "Status" with days-of-supply per resource and "Waiting on you" is superb; Family tab is rich; Years tab gives clear Established progress; kin arrivals are good decision cards. Confusing: the quiet middle: 500 days with no raid in a Surprise run means long stretches of nothing; milestone modals interrupt panels; the Defense bar button duplicates Build. Improve: surface weekly asks and neighbors in the Outside tab icon more, and fold milestone cards into the log.

### 6. Disasters (4/5)
Works: warning-phase cards for each (kin, shelter), the nuclear impact card with costed choices and a "You do not have 18 canned food" reason; the pre-impact What to do now ("Get inside a hardened room", "Pull cash into the safe before the banks stop opening") is specific and right. Confusing: the wildfire impact view is black; the "pandemic" Cozy warning shows "Decide: seal or stay open" cleanly but the neighbors-at-the-door card appears at impact when you have no food. Improve: an impact-day camera preset per disaster.

### 7. Late game (not enough tested; 2.5/5 for what I could see)
I could only reach Established by jumping the clock, which leaves the world inconsistent (a 13-year-old game with an unbuilt farmhouse and a "stuck 2,949 days" order). The Years panel line reads well. Founded, generations turnover, domes in a real game and era epilogues were not tested.

### 8. Save/load (3/5, partly untested)
Works: Save lives in the top menu popover; Export save produced a file; Continue shows a good "Where we left off" summary card (date, cash, family, in progress, next steps, coming up). Confusing: a scripted day-40 state was not what Continue restored (see defect 2). Import was not tested.

### 9. Camera modes (4/5)
Works: Diorama, Walk, Fly, Tour are labeled with tooltips; Tour hides panels, shows a caption and "H shows the panels / Esc to leave"; the tour frame (farmhouse and barn under snow, trees, mountains in dusk) is the best-looking still of the game, and the Fly frame reads clearly. Walk mode could not be judged because the Continue card covered it.

### 10. Visual quality and scale (4/5)
Works: trees with wind, hedge fences, procedural farmhouse, readable people at eye level in the raid shots. Doesn't: the season/ground mismatch at start, near-black wildfire impact, aerial default zoom makes the compound tiny on big lots (the first frame of every start is a few buildings among fields).

### 11. Performance feel (3.5/5, software GL only)
See the table; the one big hitch is a shader compile on High; Low vs Medium is nearly equal in CPU cost.

### 12. UI readability and discoverability (3.5/5)
Works: seven top chips, grouped bottom bar with letter hotkeys, hover tooltips, consistent drawers, a Field Guide that opens with a good "Your first hour" section tab, 12 px minimum text. Confusing: the ^ chip icons (warning triangle vs cross) mean three different things on the same bar; chips show "▲" before every value, so almost every chip looks like a warning at the start (Exposed, 1 day, 0 days, None, 6, Mood). Dense text in cards (raid card, Supply tab). Improve: use colour only for the real emergencies; collapse warnings the player cannot act on.

## Top findings (ordered)
1. The first month is idle and repetitive: the same three nags for 31 days, a house that takes more than a month, no ETA text. Add "ready around X" and a one-click "Fix the basics".
2. Operational chips and the "Get operational: N of M done" line disagree in nearly every frame.
3. Start-of-run season/ground mismatch (snow in the desert in April).
4. Start cash is wildly lot-dependent ($37k to $981k on Standard), with little warning on poor picks.
5. Milestone and welcome overlays stack over panels; the goal toast can cover the panel header at 1280.
6. Possible autosave gap after a scripted `advance(40)` (needs a manual check).
7. The raid cutscene and aftermath, the Board status page and the Tour camera are the strongest parts.

## What I did NOT test
- A full real-time play (1x/2x/3x clock) beyond a 6-second probe; time was advanced with the store (`advance`) in chunks.
- Placement by hand with the mouse, dragging fences or walls, editing a plan piece by piece ("One by one"); placement used the same tool via QA hooks, and the Place all button.
- Trade, weekly asks, neighbors panel contents, governance and factions, bedrooms and zoning. I only saw the panel tabs and Board lines; none of the interactions were exercised, so there is no verdict on them.
- Founded (20 years), a real late game, real domes built on a real homestead, heirlooms and epilogues; the Established view was reached by a state edit.
- Walk mode (blocked by the Continue card), Import save, JSON save versions, corrupted saves.
- Hardcore and Cozy first hours played out in full (only start frames were captured); the Free build and God Mode modes beyond a rich-start dome card.
- A raid at 1920, or the other raid kinds (parley, hide, trade outcomes).
- The production build load time (`loadProbe`), and any real GPU frame rate; all frame numbers are software GL CPU-side.
- Audio, keyboard shortcuts other than I, H and Esc, and accessibility (colour-blind palette).
- The black rectangle at the lower right of 1920 Family frames could not be reproduced.

## Screenshot captions (`docs/review/shots`)

All frames opened and read. "Synthetic" means a state edit was used.

01 region-step: wizard step 1, region cards with price range and winter; descriptions truncated with ellipses.
02 wizard-land: step 2, lifestyle cards, rich-start options, land filters.
03 wizard-family: step 3, scenario modes, disaster select, difficulty at the bottom.
04 wizard-family-1920: same step at 1920, centered 860 px modal on black, no black rectangle.
05 start-standard-37k-1920: Standard start with $37,135 after picking an 80-acre lot; chips all show warning triangles.
06 start-ozarks-hardcore-1920: April 12 snow ground with leafed and blooming trees; chips "3/5" versus "1 of 3 done".
07 start-desert-hardcore: Desert Southwest April start that looks like a snowfield with shrubs.
08 start-newengland-cozy: Cozy farmhouse start, chips "3/5" versus "1 of 3 done".
09 ft-day0-start: Mountain West day 0, the goal card, tiny compound in a big landscape.
10 ft-day0-projects-nags: after placing and ordering: "Operational 1/5" with "0 of 4 done", permit rush, "Could not hire them: a crew is already on it".
11 starter-compound-preview-1920: starter compound ghosts and costs with Place all; a hover tooltip overlaps the goal card.
12 first-night-1920: first night, blue snow and permit pegs.
13 day31-nothing-built-1920: day 31, green landscape, house still under construction, same nags.
14 raid-gate-card: night gate card with odds, parley options greyed, "More below".
15 raid-cutscene: "Probing the line", named defenders, caption, Skip buttons.
16 raid-aftermath-report: "They broke through", casualty table and FAILED causes ("1 rounds of ammunition").
17 mid-day500-toast-over-panel: day 500 farm with hedge yard; goal toast covers the Supplies header and tabs.
18 mid-years-milestone-modal: Years tab with Established progress; milestone card centered over the world.
19 mid-board-status: Board status page with days of supply per resource.
20 mid-family-1920: Family panel with seven people, need bars and evening actions; no black rectangle.
21 mid-defense-opens-build-1920: the bottom-bar Defense button opens "Build" filtered to Defense.
22 field-guide-1920: Field Guide (I) welcome page.
23 neighbors-card-at-impact: "The Ortizes ask for shelter" decision card at impact with costed choices.
24 continue-where-we-left-off: Continue card showing Apr 12 Year 1 after a scripted 40-day advance (possible autosave gap).
25 camera-fly: Fly camera over a mixed forest, with usage hint.
26 camera-tour: Tour camera, farmhouse and barn, caption "Old farmhouse - The homestead".
27 nuclear-impact-card: "How long to stay sealed" with costs and a reason when you cannot afford one.
28 wildfire-impact-dark: wildfire impact day, world almost black, welcome tip and milestone card stacked.
29 dome-build-card: Geodesic dome build card on a $25M start (cost, crew weeks, permit, air hours).
30 late-years-synthetic: year-13 Years panel after a clock jump (Established year 12 of 12); stuck order text "2,949 days".
