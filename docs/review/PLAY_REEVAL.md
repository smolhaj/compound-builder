# Play re-evaluation: Compound Builder after the first-month, UI-polish-2, frost, impact-day and hydro fixes (origin/main 4f3b886b, 2026-12-03)

Same stance as the baseline (`PLAY_FINDINGS.md`): a new player who read nothing, real Chromium through Playwright on software GL, 1280x800 and 1920x1080, the `scripts/playQa.mjs` harness. No game code was changed; only scenario scripts were added (`scripts/playQa.rv6..rv8, rv10..rv14, rv16, rv17`).

Things you should know before trusting any line below:

- **The baseline's 30 frames are not in the repo** (`docs/review/shots` was never committed; `git log --all -- docs/review/shots` is empty). So "compared to the baseline" means compared with its written findings and frame captions, not side by side. Where I say FIXED I looked at a frame from this run, and the frame is in `docs/review/shots2/` unless I say "not committed".
- Seeds are random per run (the family, the lot's cash, kin arrivals and the raid kind change), so numbers differ from the baseline's. Two scenarios came out different from the baseline on purpose-less luck: the Upper Midwest "mid-game year" came out as a 3-person family with no kin cards, and the "first raid" at day 565 to 570 was a county requisition team, not the baseline's armed crew.
- Time was advanced with `advance()` (QA) or the store `tick()` (what the frame loop calls), not by a free-running page loop. Without `?lowrender` the page is too busy on software GL to click at all (scenario `rv15` timed out and was deleted), so a genuinely free-running real-time session was **not** tested.
- Every frame cited was opened and read. Frame numbers below are file prefixes in `docs/review/shots2/`.
- No browser console error, page error, `NaN`, `undefined` or `[object` text was recorded in any of the 15 runs (the harness scans for them).

## Segments run

1. Wizard by hand, 1280 and 1920, Pacific Northwest, the poorest lot ($140k and $339k left; neither is under $50k).
2. Wizard hunt for a lot that leaves under $50k (New England weekend getaway, $23,000 left at 1280; Pacific Northwest weekend getaway, $29,500 left at 1920), steps 2 and 3 shot in the browser.
3. First hour on Appalachia Standard at 1920 (`rv2`): tips, starter compound, shop, projects, first night, 31 days, no crew hired on purpose.
4. First month at 1280 on Appalachia and on Desert Southwest through `playQa.firstmonth` (Place all, order, hire, snooze, Fix the basics, day 3 / 10 / 31).
5. First 45 days at 1280 in 10-second real-time chunks (store `tick`), a different panel open each time, an overlap detector for toast / milestone / banner / welcome tip against the open drawer (`rv13`): 27 checks, 0 hits.
6. Milestone pushed into the store while the Family panel is open, 1280 and 1920 (`rv16`).
7. April 12 ground, aerial and eye level, Desert Southwest at 1280 and 1920, Appalachia at 1920 (`rv8`).
8. Walk camera on a started game at 1920, entered, W, strafe, day 40 (`rv8`).
9. Mid-game year, Upper Midwest farmhouse, goal button to day 500, every bottom-bar panel at 1280 and 1920, menu, Field Guide (`playQa.rv3`).
10. First gate card, cutscene and aftermath, Mountain West 18-month script, at 1920 (`rv11`) and 1280 (`firsttime`).
11. Wildfire and nuclear: warning, impact, survival at 1280; wildfire and nuclear at 1920; shots at the card, at 12:00 and at 23:00 (`rv14`; an earlier pass, `rv9`, used wrong hour maths and was discarded).
12. Dome build card on a $25M start, 1280 and 1920 (`rv12`).
13. Save and reload through `tick()`-driven time, `advance()` time, the menu Save button, the Continue card (`rv10`, `rv17`).
14. Bottom-bar Defense button (`rv13`).

## Baseline defect to status

| # | Baseline defect (PLAY_FINDINGS.md) | Status | Evidence |
|---|---|---|---|
| K1 | Operational chips and the "N of M done" line disagree | **FIXED** in the first phase, **PARTLY** later | 06, 10 and the firstmonth logs: chips `0/5` with "0 of 5 done", `3/5` with "3 of 5 done", every audit passed. But once Shelter/Water/Power/Food are done the card shows chips "Operational 4/5" and a second line "Settle in: 2 of 6 done" (17, 19): two counts again, with different labels. |
| K2 | Start cash wildly lot-dependent, little warning on a poor pick | **FIXED** (warning), range itself unchanged | 01: the listing says "Leaves $23,000 to build with (thin)" in amber, footer "▲ $23,000 left"; 03: step 3 shows a bordered banner "$29,500 left after the land. That is thin for a house, water and the first winter's food." Day-0 cash seen this run: $129,595, $244,035, $324,690, $391,290, $588,885, $695,035, $785,615. |
| K3 | Permit waits, no "ready in N days" | **FIXED** (with jitter) | 10: "Your house is ready about Feb 9 (303 days)" before a crew, and "Jun 22 (66 days)" after supplies and a crew; Projects says "Slow going: Kate and Beth work in town". The date moves (303 days to 70 days within one game day when the order lands; first-month notes show 202 to 48), which is honest but looks jumpy. |
| K4 | The same three nags for 31 days | **PARTLY** | 12: Snooze 7 days and one costed Fix the basics confirm, and the snooze really removes the line (first-month log). But if the player does not press anything the food nag still runs: 11 (day 31, no crew, "Only 1 day of food put by"), 16 (day 27, "Only 2 days of food put by" with $251k in the bank, plus "Water you can count on" and the retaining-wall line). It no longer repeats identical text for a month; it changes wording and is one line you can silence. |
| K5 | "Hire a crew" nudge persists / "Could not hire them: a crew is already on it" | **FIXED** (not provoked) | No `Could not hire them` text in 15 runs, "Hired a crew of 4 for the solar array. Cash left: $257,920" toast in 16; the nudge changed to "Hire a crew (~$54,000)" after supplies landed (11). I did not double-click Hire to try to re-create the baseline message. |
| K6 | "stuck 516 / 549 / 2,949 days" stuck-order nag, red, forever | **PARTLY** | 27 (wildfire impact): "Order 1 metal roofing, $1,768: the Drilled well & pump house has been stuck over 60 days" with an Order button. The absurd day counts are gone and it is actionable. But on a wildfire impact day it is the top red item, above "dig a firebreak". |
| K7 | Black rectangle lower right of 1920 Family frames | **NOT REPRODUCED** again | Family panel at 1920 on a 3-person mid-game (not committed, `rv3/18-p1920-Family`) is clean. The baseline's untested case (a small-family start at 1920) is covered only by this 3-person mid-game family, not a fresh start. |
| 1 | Season/ground mismatch at start (snow in the desert in April) | **FIXED** | 07 and 08: Desert Southwest at 1280 and 1920 is tan ground, saguaro, mesas. 05 and 06: Appalachia is green with brown soil mottling and blossoms, no snow. 30 (Mountain West) is pale cream ground that I cannot tell from frost; plausible for April in the mountains. |
| 2 | Continue after reload restored day 1 | **PARTLY** (cause found, not a bug on its own, but a gap) | `tick()`-driven play to clock 6.70 (Apr 18 ~22:00), reload, Continue: Apr 18 12:12 AM, clock 5.76 (18). So real-time play is autosaved at the day boundary (midnight), up to about one game day behind. `advance()` jumps are never autosaved (a second round of advance(25) plus 12 s of ticks came back at 5.76 again), which is exactly the baseline "day 1" symptom, a QA-only path. The menu "Save" is Export/Import only (02), so there is no "save now" and no "saved" indicator. Not tested with a free-running page loop. |
| 3 | Welcome tip stays over later modals | **FIXED** | `rv16`: opening Family ends the tip for good (the text test is false while the panel is open); 14 shows the milestone appearing only after the panel closed. |
| 4 | Overlapping layers; goal toast covering the panel title and tabs at 1280 | **FIXED** | `rv13` overlay detector: 0 overlaps in 27 checks across Build, Projects, Supplies, Family, Board, Utilities and Years. 16: toast sits bottom left, panel header is clear. The toast stayed 30 game days on screen in my run because I jumped 10 seconds of wall time per step; its timer is real time, so I count that as a harness artifact. |
| 5 | Defense opens Build filtered to Defense | **FIXED** | 16: the bottom-bar Defense is a real drawer: Score (19 "Exposed" of 100, keeps people out 0%, early warning 80%), Staff & reputation, Walls & towers, Ground, Houses, Checks. (My first mid-game run clicked the card's Defense chip, not the bar, and saw the Build drawer again; that is the chip, not the button.) |
| 6 | "1 rounds of ammunition" | **FIXED** (by test, not by frame) | `countPlurals.test.ts` asserts "1 round" and "40 rounds"; frames 23 and 24 show "2 rounds fired" and "6 notes". A single-round aftermath did not occur. |
| 7 | Wildfire impact frame almost black | **STILL THERE** for wildfire, **PARTLY** for nuclear | 25 (Oct 12 06:28) is dim brown with trees, river and the red roof at the right edge, under a decision card. 26 (noon) is maroon-black with trees as dark streaks, the house not findable. 27 (00:00) is near black. No flames or embers anywhere. Nuclear 28 and 29 (noon and 23:00) are grey-green and blue-grey, road, trees and the house are readable. |
| 8 | Stuck-order text in disaster runs | **PARTLY** | See K6. |
| 9 | Wizard 860 px modal on a black field, flat, truncated cards | **STILL THERE** | 03: the 860 px card on black at 1920 is unchanged. Region-card ellipses not re-checked. Difficulty is now the first block of step 3 (FIXED, 03). |
| 10 | Dome card unreachable on a normal start | **STILL THERE** (card itself is good) | 30: clear cost split (family builds $2.24M vs crew $2.61M, work weeks, $22,000 permit, air hours, "County review about 30 days"). Still only sensible on a rich start. |
| 11 | No console errors or NaN | **Still true** | See above. |
| T1 | Top 1: idle, repetitive first month | **PARTLY** | See K3 and K4: ETA exists, snooze exists, Fix the basics exists; the idle stretch remains (day 31 in 11: nothing built, no crew). |
| T5 | Top 5: milestone and welcome overlays stack over panels | **FIXED** | See 3 and 4. |
| T6 | Top 6: possible autosave gap | **PARTLY** | See 2. |
| area 3 | First night is blue emptiness with nothing to do | **STILL THERE** | 13: Apr 14 02:42, a dim teal field with permit outlines, the same nag card, no first-night prompt or lit fire. It reads better than a blue snow scene, though. |
| area 4 | Raid card "needs scrolling", greyed options do not say what to stock | **PARTLY** | 20 (1920): everything fits, the greyed Pay a toll says "Needs 1 med kit (you have 0). They want goods, not cash." (FIXED). 21 (1280): the "They may talk" block is still clipped with "More below" and the Parley options are cut mid-card (STILL THERE at 1280). |
| area 4 | Top three things that would have changed the result, before the fight | **STILL THERE** | The pre-fight card (20, 21) gives odds and "walls 17%", not the tower / cameras / wall list; that list appears only in the aftermath (23, 24). |

## Areas: what I found, updated score (baseline in brackets)

### 1. New-game wizard 4.5 (4)
Difficulty first, the amber thin-cash line on the listing, the footer and a step-3 banner all work (01, 03). The shell is as flat as before (03). A new inconsistency: see N5.

### 2. First hour and first purchase 4 (3.5)
Place all, order, hire, ETA line and Fix the basics make the first day coherent (09, 10, 12). The starter-compound preview is a good moment, though its hover tooltip repeats the button label over the card text (09; the baseline noted this and it is unchanged). Day-one chips are calm "All quiet" on bare starts (06) but a start with a trailer or farmhouse on it shows nearly every chip amber on day 0 (the milestone frame `rv16/02`, not committed) and every start is amber or red by day 31 (11).

### 3. First night 3 (3)
Unchanged (13).

### 4. First raid, cutscene, aftermath 4.5 (4.5)
The cutscene remains the best-looking part (22: named defenders, hedge, smoking chimney, caption, Skip). The report is clear (23, 24). Gate card fits at 1920 but not 1280 (20 vs 21). New problems in N2.

### 5. Mid-game year 3.5 (3.5)
The year played out with 3 people and no events: 500 days, $77k to $57k, no kin, no raid; the Log is filled with grouped repeats ("Fog this morning ... (x35, since day 196)", "Forecast ... (x72, since day 2)", 19). The Years and Board panels are readable (19). Two completion counts on one card (17). Panels did not get covered by milestones (K4 above), which is a real improvement.

### 6. Disasters 3.5 (4)
Nuclear impact is now readable and the cards are well costed (28, 29). Wildfire impact is not (26, 27) and shows no fire at all. The wildfire card flow itself is clear ("Go, or stay and defend": about 9 in 10 / 6 in 10 / 8 in 10, "You do not have 2 drinking water"). Lower than baseline because I now judged the world behind the cards and the day-one wildfire frame (15) shows only dark forest with no house in view.

### 7. Late game: not tested (2.5 carried over, no new evidence)

### 8. Save/load 3 (3)
Continue card is excellent (18: date, cash, who is well, next steps, "Stay paused / Keep going"). The save model is not explained anywhere (autosave at midnight and on actions; Save menu is export only; 02 shows the popover overlapping its neighbors).

### 9. Camera modes 3.5 (4)
Walk is judged for the first time (04): it works, but it starts on a ridge facing away from the camp, the WASD step is short (1.2 s of W moved the view a few feet), the sky is a flat violet gradient at 06:03, the ground is a smeared olive texture, and there is not a building or person in either Walk frame, so scale could not be checked in Walk. Diorama eye level (05, 08) is very good. Fly and Tour not retested.

### 10. Visual quality and scale 4 (4)
Ground fixed (05 to 08). Desert eye (08) is the best new frame: farmhouse, tent, pickup, mesas, saguaro; people read against the door at about the right size. Misses: a large pink blob in the Desert aerial (07, top right of the compound, looks like a flowering shrub at 5x scale), the driveway end at low eye level is a thick dark slab with notched end (05, foreground), wildfire dark (26, 27).

### 11. Performance feel: not re-measured (3.5 carried over)
No `perfProbe` run; no frame-time claim.

### 12. UI readability and discoverability 4 (3.5)
Overlay queue, a real Defense drawer, calm start chips, snooze and one Fix the basics are all visible gains. Remaining: chips turn amber and red within days (11, 16), the hover tooltip covers card text (09), two "done" counts (17), a very long Board Log (19).

## Five new findings (not in the baseline)

- **N1. Duplicate first names inside one arriving party.** "4 of them: Earl, 66; Lorna, 61; Bea, 66; Lorna, 62" (15, McAllisters at the door) and in another run "Earl, 38; Bea, 38; Ada, 11; Bea, 10" (nuclear 1920, card 3, log only). Two Lornas and two Beas in one household reads as a bug.
- **N2. Aftermath: duplicated clause and a camera that looks at nothing.** 23: "The game fence (woven wire) was breached through the game fence (woven wire) by a truck." In both aftermath frames (23, 24) the camera shows empty snow or a pond; the broken house, trailer and fence the card describes are at the right edge behind the card. The pre-fight "walls 0%" card does not say what that means for a family that has none.
- **N3. Save menu: no "save now", and the popover overlaps.** 02: "Save, export, import" opens Export and Import sub-buttons that collide with the "Settings" header and the tooltip ("Export or import a save file") sits on top of the Export button label. Nothing tells the player when the game last saved; combined with midnight-only autosave, a quit mid-day can lose up to a game day (18).
- **N4. Walk starts facing away from the compound and the camp is never in frame** (04). With the milestone card centered over the view on day 40 (frame not committed, `rv8/10-walk-4-day40`), the walk view becomes a poor place to enjoy the game's best-looking part (the farmstead).
- **N5. The wizard's "Leaves $X" is not the start cash.** Pacific Northwest Standard, Full-time: footer "$140,500 left", start cash $129,595 (rv6 log); a second pick: listing "Leaves $339,000", start cash $324,690. About $11k to $14k disappears between step 3 and day 0 with no line explaining it (the start fund lines, closing costs or a starter kit are not shown).

Smaller: the wildfire impact day has no visible fire, embers or glow (26, 27); the Board Log repeats the same weather lines up to 72 times (19); a Desert Southwest pre-built farmhouse start has a river in the frame but "Water you can count on" is the top card, which is fine, but "Exposed 12 ✕ / ▲ 1 day / ▲ 0 days" all light up amber on day 0 there (08).

## What I did not test

- A free-running page loop (real wall-clock play at 1x/2x/3x): the page cannot be driven under software GL without `?lowrender`. The "tick()-driven" results above are what the loop calls, not the loop.
- Import save, corrupted saves, the production build load time, any real GPU frame rate, or any perf number (perfProbe not rerun).
- An armed-crew raid (both raids this run were county requisition teams), parley outcomes, a raid at 1920 with armed raiders, hide or trade outcomes.
- Pandemic, financial and mega-quake starts (only wildfire and nuclear were redone).
- The baseline's Upper Midwest kin-arrival cards and the "milestone in a long run" feel (this seed produced none); the Years panel "Established" and later eras, domes built on a real homestead, Founded, epilogues.
- Fly and Tour cameras, Low/Medium/High tiers, quality step-down, keyboard shortcuts other than Esc, accessibility.
- Hardcore and Cozy first hours (only Standard, plus Hardcore nuclear).
- The Mountain West pale ground: I could not tell frost from a washed-out texture in 30.

## Screenshot captions (`docs/review/shots2`)

01 wizard-lowcash-listing-1280: step 2, a 40-acre New England lot with "Leaves $23,000 to build with (thin)" and the footer amber triangle.
02 save-menu-overlap-1280: the top menu with the Save popover; tooltip over Export, sub-buttons over the Settings header.
03 wizard-step3-cash-banner-1920: step 3 at 1920, difficulty first, banner "$29,500 left after the land", flat card on black.
04 walk-enter-1920: Walk camera entered on a started game; hills, no camp in view.
05 appalachia-start-eye-1920: April 12 eye level, green ground, blossoms; the driveway end is a thick slab.
06 appalachia-start-aerial-1920: aerial, green with brown mottling, no snow; calm chips.
07 desert-start-aerial-1280: Desert Southwest aerial, tan ground, a large pink blob right of the compound.
08 desert-start-eye-1920: Desert Southwest eye, farmhouse, tent, pickup, mesas; amber chips on day 0.
09 starter-compound-preview-1920: starter compound ghosts, cost list, Place all; tooltip over the goal card.
10 projects-eta-1920: Projects panel, permits, "ready about Feb 9 (303 days)", Hire a crew anyway.
11 no-crew-day31-1920: day 31, no crew, one food nag and a retaining-wall line, red chips.
12 fix-basics-confirm-1280: Fix the basics with its costed confirm, day 10.
13 first-night-1920: Apr 14 02:42, dim teal field, permit outlines, same card.
14 milestone-after-panel-closed-1280: a pushed milestone card shown only after the Family panel was closed.
15 wildfire-day1-duplicate-names-1920: neighbors card with "Lorna" twice; dark forest, no house in view.
16 defense-drawer-1280: the real Defense drawer with its six tabs and a bottom-left toast.
17 mid-game-two-counts-1280: day 500, Supplies open; "Operational 4/5" chips and "Settle in: 2 of 6 done".
18 continue-recap-1280: "Where we left off" after a tick-driven stretch; Apr 18 12:12 AM.
19 mid-log-repeats-1920: Board Log tab with "(x35)" and "(x72)" weather lines.
20 gate-card-1920: requisition team card, everything visible, "Needs 1 med kit (you have 0)".
21 gate-card-more-below-1280: same card at 1280, "More below".
22 cutscene-assault-1920: the farmhouse, hedge, named defenders, caption.
23 aftermath-1920: report with the duplicated "game fence" clause and an empty-snow camera.
24 aftermath-1280: report, camera on a pond, damage behind the card.
25 wildfire-0628-card-1280: Oct 12 06:28 neighbors card, readable brown world, house at the right edge.
26 wildfire-noon-1280: Oct 19 12:00, maroon-black world under the firebreak card.
27 wildfire-0000-stuck-nag-1280: Oct 13 00:00 impact card; the red "stuck over 60 days" nag tops the left card.
28 nuclear-noon-1280: nuclear day, grey fallout wash, road and house readable.
29 nuclear-night-1280: same at 23:00, darker but readable.
30 dome-card-1920: Geodesic dome build card, cost split, air hours, county review.

## Status after the text-and-nags fixes (branch claude/text-and-nags; DECISIONS 2026-12-03 "Text and nag fixes")

- K1 two counts: with a later tier leading, the Operational chips drop their fraction (`ui/hud/OpStrip.tsx`, test `opStrip.test.tsx`).
- K4 food nag: one-tap costed order with plenty of cash, folds after 10 days with one Log line, never while red (`sim/nagSnooze.ts` `foodNagDay`, `sim/whatToDo.ts`); the motel card returns on a long wait with the cash for it (`motelWorthOffering`).
- K6 stuck / Projects chip: the chip no longer goes amber for a plain permit wait or goods on the truck (`sim/projectsAlert.ts`). The "stuck over 60 days" text cap and the repair-on-bought-building exemption were already in and are tested.
- N1 duplicate first names: `freshFirst` in `sim/newcomers.ts` (150 seeds x 5 kinds in Vitest).
- N2: breach clause no longer repeated (`sim/raidBreakdown.ts`); aftermath camera frames the place when the left view was empty (`game/impactFrame.ts` `aftermathFrame`).
- N5 wizard cash: `startCash` (`sim/landCash.ts`) is shared by the wizard and `newGame`; the listing and footer say "after $X closing costs".
- Log repeats: runs close after 14 days and carry a day range (`sim/logDigest.ts`).

