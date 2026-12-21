# Depth: security and information

Owner direction (2026-12-07): hard but learnable; skills, logistics, knowledge by failing or asking, and people.

## What exists (do not duplicate)
Guards on shifts and wages (`guards.ts`), stealth give-aways and burn modes (`stealth.ts`), the Fortress reputation, the road watch (`watch.ts`), road warning and post (`roadWarn.ts`, `roadPost.ts`, `roadLead.ts`), scout plans and openers (`scoutPlans.ts`, `raidOpeners.ts`), armed response, insiders, the crew ceiling, waves. Also already present and left alone: a ham rig and a hand-crank radio with real news and false rumors (`radio.ts`), scouting a rumor on foot (`rumors.ts`), a ham double-check (`cyberMath.verifyRumor`), watch duty with fatigue and sleep owed (`daily.ts` `tire`, `watchNow` alert falls with fatigue), and shooting drills that raise readiness and cut freezing (`courses.ts`, `mind.ts`).

## What is missing
1. The radio is only a receiver: no choice to talk, and no cost to being heard.
2. Rumors are checked one at a time and forgotten: nothing teaches the player which source to believe.
3. Scouting needs a rumor; there is no way to go and look at the road on your own.
4. People at work outside the wall are warned only by the watch and dogs; no household signal.

## Four mechanics (all opt-in, so defaults and both difficulty modes are unchanged until the player chooses)
1. **Net discipline** (`radioNet.ts`). Ham set only. Modes: *Listen* (today's behavior), *Check in* (a short call), *Open net* (ask around). Check in: hears +8 points, truth +5; open net: +18 and +10. The air is not private: transmitting adds a give-away ("On the air") to exposure, 0.8 and 3 points, scaled by how far the law has gone (30 percent with the law up, full when gone). Costs an operator hour a day in the readout only. Learned by: the stealth readout shows the line; a voice on the net asks who is on the frequency (a seeded daily chance: about weekly on the open net, every two weeks checking in, scaled down while the law works); the manual explains it.
2. **Source record** (`threatJournal.ts`). Every rumor a scout settles is tallied against where it was heard (ham net, shortwave, over the fence). With three checks a source reads reliable, mixed or unreliable. The Board shows "What we know": confirmed and debunked counts and the record per source. Nothing hidden changes: it is what the player learns by checking.
3. **Road sweep** (`recon.ts`). Send one adult on a day-long walk of the road without a rumor. Their eye (hunter skill) sets whether they read the signs (70 percent plus 4 per point, same as scouting). If someone is due at the gate within three days they find fresh tracks and the watch is up (+6 plus their hunter skill, at most +14, three days). If the road is quiet they say so, and the lesson in the manual is that quiet today is not quiet for the week. Costs the person's day, 18 fatigue, the usual road risk; one sweep at a time, and three days between sweeps (a good hunter would otherwise read every wave for 18 fatigue).
4. **Household signals** (`signals.ts`). Pick a code: bell ($45, strongest, works in the dark), whistles ($4 a person, weak in the dark), flags ($25, silent, useless at night and in fog). People at work outside run in when the crew arrives (the ambush opener) with extra chance 0.30 / 0.20 / 0.16 times how practiced the household is (35 percent untrained up to 100 with shooting drills: readiness). The Fix: run the drill hour.

## Failing gently
Nothing kills silently. A missed sweep says the signs were unclear. A set with no power or no operator stays a receiver. Signals untrained still give about a third of their effect.

## Not done
Watch sleep-debt rotations (fatigue and owed sleep already exist), a map overlay, radio batteries (the set is powered by the grid or generator already).
