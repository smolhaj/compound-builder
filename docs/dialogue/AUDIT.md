# Dialogue audit

Every spoken or narrated string in the raid, cutscene, aftermath, parley, scout, rescue and felt files was read (see coverage). Lines kept as they were are not listed. Swearing was reviewed and, by owner decision (2026-12-08), left as it was; no profanity line is changed. Problem codes: C = cliche or purple narration; A = announces what the picture already shows; P = profanity beyond mild; Q = quip or stock phrase; E = explains the point of the scene; R = repeated phrasing; S = stiff or over-written.

## Coverage

| File | Strings reviewed | Changed |
|---|---|---|
| sim/aftermathScenes.ts | 62 | 2 |
| sim/battle.ts | 308 | 1 |
| sim/breach.ts | 4 | 0 |
| sim/bunkerHide.ts | 48 | 0 |
| sim/defenderTraits.ts | 20 | 1 |
| sim/interrogation.ts | 16 | 0 |
| sim/raidConditions.ts | 1 | 0 |
| sim/raidDialogue.ts | 409 | 10 |
| sim/raidDrama.ts | 8 | 3 |
| sim/raidEnding.ts | 10 | 0 |
| sim/raidFire.ts | 5 | 0 |
| sim/raidLinesDome.ts | 306 | 0 |
| sim/raidLinesInterior.ts | 393 | 0 |
| sim/raidLinesMoments.ts | 141 | 7 |
| sim/raidLinesPeople.ts | 241 | 3 |
| sim/raidOrders.ts | 3 | 0 |
| sim/raiderKinds.ts | 38 | 29 |
| sim/raiderStory.ts | 8 | 0 |
| sim/rescue.ts | 184 | 2 |
| sim/roadPassers.ts | 58 | 0 |
| sim/scoutPlans.ts | 4 | 0 |
| sim/siege.ts | 170 | 63 |
| sim/survivalCards.ts | 6 | 0 |
| ui/felt/FeedCard.tsx | 2 | 0 |
| ui/felt/FeltCard.tsx | 4 | 0 |
| ui/felt/HitMoment.tsx | 14 | 0 |
| ui/felt/NeighborSaleCard.tsx | 4 | 0 |
| ui/felt/SurvivalCard.tsx | 6 | 0 |
| ui/felt/neighborSaleCard.test.tsx | 2 | 0 |

Total changed: 121.

## Changes

| id | before | problem | after |
|---|---|---|---|
| raidDialogue.ts:41 | Damn dogs. Slow down. | Q | Dog's up. Hold here. |
| raidDialogue.ts:73 | That got their attention. | Q | It's catching. Keep it fed. |
| raidDialogue.ts:73 | Make it bigger. | A | Pile more on. Wet wood, anything. |
| raidDialogue.ts:88 | You'll see. Someone comes next. | Q | Somebody else will come. |
| raidDialogue.ts:104 | Fire! Behind the barn! | A | Back of the barn is burning. Buckets! |
| raidDialogue.ts:104 | Stay on your posts. That's what they want. | E | Stay on your posts. Nobody leaves the wall. |
| raidDialogue.ts:104 | Watch the other side. It's a distraction. | E | Don't go to it. Watch the other side. |
| raidDialogue.ts:104 | Eyes on the fence, not the flames. | Q | Eyes on the fence. |
| raidDialogue.ts:119 | A long life. And it ends in this yard. | Q | {n} was too old for this. |
| raidDialogue.ts:120 | {n} stayed. We won't forget it. | Q | {n} didn't leave the gate. |
| raidLinesMoments.ts:18 | Flare! They sent up a flare! | A | Flare. Heads down. |
| raidLinesMoments.ts:18 | Bright as day out there. Don't move. | A | They can see the whole yard. Stay put. |
| raidLinesMoments.ts:19 | Noise at the fence. Is that a distraction? | E | Noise at the fence. Is anyone out there? |
| raidLinesMoments.ts:19 | Too loud. It's a decoy. | E | Too loud. That's noise, not a push. |
| raidLinesMoments.ts:19 | Don't run to the noise. Watch the other side. | E | Stay put. Watch the other side. |
| raidLinesMoments.ts:26 | Keep them looking at us. Keep shooting. | E | Keep shooting. |
| raidLinesMoments.ts:26 | Shoot at the barn. Let them think it's the push. | E | Shoot at the barn. Keep them looking this way. |
| raidLinesPeople.ts:113 | The barn's on fire! | A | The barn is going up! |
| raidLinesPeople.ts:113 | Fire! Something's on fire! | A | Smoke. Over by the barn. |
| raidLinesPeople.ts:113 | They set the barn on fire! | A | They lit the barn! |
| raiderKinds.ts:139 | Two lean shapes at the edge of the field. No lights. They are counting windows and dogs. | C | Two men in the ditch at the edge of the field. No lights. One has binoculars. |
| raiderKinds.ts:139 | Nothing moves but the grass, and then two men are lying in the ditch, very still. | C | Two men lie in the ditch along the far fence, close enough to count the windows. |
| raiderKinds.ts:139 | Two men on foot, close to the ground, working along the ditch and not talking. | C | Two men on foot work along the ditch. Neither talks. |
| raiderKinds.ts:140 | The scouts test the wire in the dark, listening for who answers. | C | The scouts touch the wire and wait to see who comes out. |
| raiderKinds.ts:140 | A quiet pair along the fence. They are not here to fight; they are here to learn. | E | Two men along the fence. Neither has fired. |
| raiderKinds.ts:140 | Two men crawl the ditch, noting where the watch is thin. | S | Two men crawl the ditch, looking for the thin spot in the watch. |
| raiderKinds.ts:141 | The scouts slide back into the dark with a count of heads and guns. | C | The scouts leave along the ditch. They saw the gate, the tower and the barn. |
| raiderKinds.ts:141 | They are gone as quietly as they came. They know more about the place than they did. | C | The ditch is empty. They have seen where the watch stands. |
| raiderKinds.ts:144 | A mob with torches and flashlights, shouting, banging on the truck. They want everyone to hear them. | E | A crowd with torches and flashlights, shouting and banging on a truck door. |
| raiderKinds.ts:144 | Torches bob down the county road. The shouting reaches the house before the light does. | C | Torches on the county road. The shouting gets to the house first. |
| raiderKinds.ts:144 | A crowd spills out of three trucks, shouting, jostling, waving whatever they have. | A | A crowd climbs out of the trucks, shouting and waving what they carry. |
| raiderKinds.ts:144 | Loud voices on the drive. Nobody is in charge, and everybody is angry. | E | Loud voices on the drive. Nobody seems to be giving orders. |
| raiderKinds.ts:145 | The crowd surges at the fence all at once, shouting, with no plan but numbers. | C | The crowd rushes the fence together, shouting. |
| raiderKinds.ts:145 | They come in a rush, torches high, and the noise is worse than the shooting. | C | They come in a rush with torches up. Most of the noise is shouting. |
| raiderKinds.ts:146 | The crowd breaks up in the dark, men shouting at each other about who ran first. | C | The crowd breaks up on the road. Men shout at each other about who ran first. |
| raiderKinds.ts:149 | No lights, no shouting. They spread along the fence in twos, the same coats, the same hand signals. | C | They come along the fence in pairs, in matching coats. No lights, and nobody speaks. |
| raiderKinds.ts:149 | They have done this before. Each man stops at a place he has already been shown. | E | Each man stops at a set spot along the fence. |
| raiderKinds.ts:150 | The crew works the line from two sides at once, covering each other, not wasting a round. | C | The crew fires from two sides, one pair moving while the other shoots. |
| raiderKinds.ts:150 | A squad moves along the fence in a long arc, trying to get round behind the house. | S | A squad swings wide along the fence toward the back of the house. |
| raiderKinds.ts:151 | They withdraw by pairs, covering each other, and the road goes quiet. They will be back with a plan. | C | They pull back to the road in pairs, one covering the other. |
| raiderKinds.ts:151 | The crew pulls back in good order. Nobody ran. | C | The crew falls back along the fence line at a walk. |
| raiderKinds.ts:154 | A few lanterns on the road, and the sound of children. They are walking slowly, with their hands out. | S | Lanterns on the road and children's voices. The adults walk slowly, hands out. |
| raiderKinds.ts:154 | Men and women with packs, children trailing behind. Nobody is carrying a rifle where you can see it. | S | Men and women with packs, children behind them. No rifles in sight. |
| raiderKinds.ts:154 | A family on foot at the end of the drive, thin and filthy, standing in the road. | C | A family on foot at the end of the drive. They look underfed. |
| raiderKinds.ts:155 | They hold up their hands and call for water, for anything. The children stay behind the cart. | S | They hold up their hands and ask for water. The children stay behind the cart. |
| raiderKinds.ts:155 | Somebody is begging at the gate. The kids are crying. | S | A man at the gate asks for food. A child is crying. |
| raiderKinds.ts:156 | They turn and go back down the road, a long line of backs. | C | They turn and walk back down the road. |
| raiderKinds.ts:156 | The lanterns shrink down the county road. Nobody at the house says anything for a while. | C | The lanterns go back down the county road. Nobody at the house moves for a few minutes. |
| raiderKinds.ts:161 | Doors slam, the truck lurches off down the road. The engine noise carries a long way. | S | Doors slam and the truck pulls out onto the road. |
| aftermathScenes.ts:60 | {c} stares at nothing. | C | {c} has not moved from the spot. |
| aftermathScenes.ts:92 | He thinks about it a long moment. | C | He takes his time. |
| defenderTraits.ts:103 | Well. I had a good run. | Q | Well. That's that. |
| siege.ts:202 | Fires in the dark | C | Night fires |
| siege.ts:372 | A low moaning from the road, and the dog will not stop. Something is dragging itself up the drive. | S | A low moan from the road, and the dog will not stop. Something is dragging itself up the drive. |
| siege.ts:372 | Shapes on the county road in the dark, too many, too slow. The sound carries. | C | Figures on the county road, a lot of them, walking slowly. You can hear them from the porch. |
| siege.ts:373 | A shuffling crowd on the county road, drawn up the drive by the noise. | S | A crowd shuffles along the county road toward the noise of the house. |
| siege.ts:373 | Dozens of them, in the heat shimmer, coming up the road. | C | Dozens of them, coming up the road in the heat. |
| siege.ts:375 | The dog is going crazy downstairs, and then a crash of glass. | S | The dog barks downstairs, and then glass breaks. |
| siege.ts:375 | A floorboard, downstairs. Somebody is in the kitchen, trying not to be heard. | S | A floorboard creaks downstairs. Someone is in the kitchen. |
| siege.ts:376 | Footsteps in the hall, a drawer pulled out. The lights are off and the bedroom door is shut. | S | Footsteps in the hall, then a drawer pulled out. The bedroom door is shut. |
| siege.ts:380 | The dog is at the window, hackles up. Headlights, off the county road and slowing at the mailbox. | S | The dog is at the window, hackles up. Headlights turn off the county road and slow at the mailbox. |
| siege.ts:380 | Headlights sweep the ceiling. An engine idling at the end of the drive. | S | Headlights cross the ceiling. An engine idles at the end of the drive. |
| siege.ts:381 | A single truck, lights off, rolling up the gravel with the window down. | S | One truck, lights off, rolls up the gravel with the window down. |
| siege.ts:381 | A line of headlights at the end of the road, and engines. More than one truck. | S | Headlights at the end of the road. More than one truck. |
| siege.ts:381 | Two vehicles at the end of the drive. Doors, low voices. | S | Two vehicles at the end of the drive. Doors shut, men talking low. |
| siege.ts:382 | Barking at the dark end of the drive, then a shout from the road: "Hey! Anybody home?" | C | The dog barks at the end of the drive, then a man shouts from the road: "Hey! Anybody home?" |
| siege.ts:382 | A shout from the road in the dark: "Hey! We know somebody's in there!" | C | A man shouts from the road: "Hey! We know somebody's in there!" |
| siege.ts:387 | A pickup turns in at the mailbox and rolls up the drive, slowly, men watching the house. | S | A pickup turns in at the mailbox and rolls up the drive. The men in it are watching the house. |
| siege.ts:387 | Trucks at the mailbox. Men getting out, spreading along the fence line. | S | Trucks at the mailbox. Men get out and spread along the fence. |
| siege.ts:388 | The dog is barking at something by the gate. Dust on the county road, and a truck coming up the drive. | S | The dog is barking at the gate. A truck is coming up the drive, trailing dust. |
| siege.ts:388 | Dust on the county road, and a vehicle turning into the drive. | S | A vehicle turns into the drive, trailing dust. |
| siege.ts:389 | Somebody at the gate shouting for whoever lives here to come out where he can see them. | S | A man at the gate shouts for whoever lives here to come out where he can see them. |
| siege.ts:407 | Boots in the hall. A flashlight beam swings across the ceiling. | S | Boots in the hall. A flashlight beam crosses the ceiling. |
| siege.ts:407 | Somebody is shouting downstairs, and nobody is answering. | S | A man is shouting downstairs. Nobody answers him. |
| siege.ts:409 | They call up to the house, rifles low, waiting to see who answers. | S | They call to the house with their rifles low and wait for an answer. |
| siege.ts:409 | Words at the gate, carried on the wind. Nobody lowers a weapon. | C | Voices at the gate. Nobody lowers a weapon. |
| siege.ts:411 | Two shapes against the fence, testing the line. A flashlight crosses the wire and goes out. | C | Two men at the fence, testing the line. A flashlight crosses the wire and goes out. |
| siege.ts:411 | Something moves at the edge of the light, and the watch holds still. | C | Something moves at the edge of the light. The watch stops talking. |
| siege.ts:412 | Two men work along the fence, looking for the weak spot and watching who answers. | E | Two men work along the fence, looking for the weak spot. |
| siege.ts:412 | A pair of scouts at the ditch, close enough to count the people on the place. | S | Two scouts in the ditch, close enough to count the people on the place. |
| siege.ts:414 | Shots out of the dark, none of them aimed. The family stays low and keeps count. | C | Shots from the treeline, none of them aimed. The family stays low. |
| siege.ts:414 | A voice from the treeline, and a muzzle flash that is gone before anyone can answer. | S | A shout from the treeline, then one muzzle flash. Nobody gets a shot off. |
| siege.ts:415 | Single shots from the treeline, meant to keep everyone pinned down. | E | Single shots from the treeline, one every few seconds. |
| siege.ts:415 | Fire from the ditch, then silence. They are waiting for someone to show himself. | E | Fire from the ditch, then nothing for a minute. |
| siege.ts:416 | Fire in the ditch, and smoke across the drive. The watch cannot tell where they went. | S | A fire in the ditch, smoke across the drive. The watch cannot see the road. |
| siege.ts:416 | Flames behind the barn. Somebody wants every eye on the wrong side of the place. | E | Flames behind the barn, on the side away from the road. |
| siege.ts:418 | The crew comes out of the dark at the fence, all at once. | C | The crew reaches the fence all at once. |
| siege.ts:418 | Muzzle flashes along the treeline. The whole line opens up. | S | Muzzle flashes along the whole treeline. |
| siege.ts:419 | The crew rushes the fence, shooting as they come. | S | The crew rushes the fence, firing as they come. |
| siege.ts:419 | Men break from the treeline and run for the wall, with rifles up. | S | Men break from the treeline and run for the wall. |
| siege.ts:422 | A step on the stairs. A beam of light under the door. | S | A step on the stairs. A line of light under the door. |
| siege.ts:422 | Glass crunches in the kitchen. Then silence. Then a drawer. | C | Glass crunches in the kitchen. Then a drawer opens. |
| siege.ts:422 | Quiet. Then the first thing you hear is your own heart. | C | The house is quiet. Somebody checks the doors. |
| siege.ts:425 | They are inside the wire. The crew takes what it came for, and the family can only watch. | C | The crew is inside the wire and taking what it can carry. The family watches from the house. |
| siege.ts:425 | The line is gone. Men go through the house and the sheds with their rifles up. | S | The line is gone. Men go through the house and the sheds. |
| siege.ts:426 | The crew is running for the road. Nobody on the wall relaxes. | C | The crew is running for the road. The wall stays manned. |
| siege.ts:426 | Boots on gravel, going away. Somebody counts what is left. | S | Boots on gravel, going away. Somebody counts who is hurt. |
| siege.ts:430 | They stand at the gate and look at the house. | S | They stand at the gate, looking at the house. |
| siege.ts:430 | Boots on the gravel. Someone walks the fence line and tries the latch. | S | Someone walks the fence line and tries the latch. |
| siege.ts:432 | Two shapes at the edge of the field, low, testing the line. | C | Two men at the edge of the field, crouched, looking at the line. |
| siege.ts:432 | Something moves along the far fence and goes still. | C | Something moves along the far fence and stops. |
| siege.ts:433 | A man walks the road ditch with binoculars, slowly. | S | A man walks the road ditch with binoculars. |
| siege.ts:433 | They send a pair to look at the fence and see who answers. | E | Two of them go to look at the fence. |
| siege.ts:434 | Single shots out of the dark, none of them aimed. Nobody sleeps. | C | Single shots from the treeline, none of them aimed. |
| siege.ts:434 | A voice from the treeline, calling out names, daring someone to come out. | S | A voice from the treeline calls names and tells someone to come out. |
| siege.ts:435 | Orange light behind the barn. They are burning something to make the watch look the wrong way. | E | Orange light behind the barn. Something is burning on the side away from the road. |
| siege.ts:435 | A fire in the ditch, then another. Smoke lies across the drive. | S | A fire in the ditch, then a second one. Smoke drifts across the drive. |
| siege.ts:437 | They stop talking. Engines cut, one by one. The dark gets very quiet. | C | Engines cut off, one after another. The men stop talking. |
| siege.ts:437 | The dogs of the whole valley have gone silent. Then movement along the treeline. | C | Every dog down the valley has stopped barking. Then something moves along the treeline. |
| siege.ts:438 | They have stopped talking. Men fan out along the fence, rifles up. | S | The men stop talking and fan out along the fence. |
| siege.ts:438 | A whistle from the road, and the crew moves all at once. | S | One whistle from the road, and the crew moves. |
| siege.ts:442 | The shooting stops. Ringing ears, powder smoke, someone counting heads. | C | The shooting stops. Somebody counts heads. |
| siege.ts:442 | Quiet, and then somebody starts to cry. Nobody moves from their post yet. | C | Somebody starts to cry. Nobody leaves their post yet. |
| siege.ts:443 | They draw back out of sight. Nobody on the wall relaxes. | C | They draw back out of sight. The wall stays manned. |
| siege.ts:443 | The shooting stops. The watch changes. Someone counts what is left of the ammunition. | S | The shooting stops. Someone counts what is left of the ammunition. |
| battle.ts:296 | A mine went off in the night: a deer, by the look of it. Venison, at least. | Q | A mine went off in the night. It was a deer. |
| rescue.ts:861 | ${names} cut through the back of a stock trailer while the camp slept and carried ${child.first} out into the dark. Nobody woke. They're bringing ${him} home. | C | ${names} cut through the back of a stock trailer while the camp slept and carried ${child.first} out. Nobody woke. They're bringing ${him} home. |
| rescue.ts:885 | They couldn't get to ${child.first}. They pulled back into the dark with what they could carry. | C | They couldn't get to ${child.first}. They pulled back with what they could carry. |
| raidDrama.ts:166 | ${victim.name}, ${victim.age}, does not get up. Nobody can say a word. | C | ${victim.name}, ${victim.age}, does not get up. Nobody speaks. |
| raidDrama.ts:166 | ${victim.name} was the eldest on the place. The yard is very quiet. | C | ${victim.name} was the eldest on the place. The yard is quiet. |
| raidDrama.ts:166 | ${victim.name} does not get up. The shooting is over, and the yard is very quiet. | C | ${victim.name} does not get up. The shooting is over, and the yard is quiet. |

| id | change |
|---|---|
| siege.ts `sceneCaption`, raiderKinds.ts `styleCaption` | The pick is a seeded base shared by every scene of one raid, walked along the pool by the scene's index, so two scenes of one raid never show the same caption (the "No lights, no shouting..." line in scenes 2 and 4). Every crew-style and scene-kind pool has at least three lines. |
| raiderKinds.ts | Two captions stated facts the picture could contradict (lanterns by day, lights off by day); reworded to hold at any hour. |
