# Hard moral dilemmas

Owner brief (2026-12-08): 8 to 10 rare decision cards with real trade-offs and no right answer. `src/sim/dilemmas.ts` holds the cards, `dilemmaReact.ts` the family's reactions, `ui/felt/DilemmaCard.tsx` the card. The lighter seasonal and neighbor events belong to `seasonalEncounters.ts` and the events branch; nothing here touches them.

## When a card fires
- Standard difficulty only. Cozy and Hardcore never create the state bag, never draw, never log: they replay identical to main (test).
- After the collapse has hit and at least 40 days on, never during a raid (a gate card, an incoming raid, an aftermath, a battle cutscene, any other felt card, a nobody-home gate).
- At most 2 a year (calendar year of the clock), at least 60 days apart, a daily chance of 1/30 once a card is ripe. The same card does not return within 300 days.
- Each card has its own stakes test (`ripe`): the medicine card needs a household with a child and a family that holds one or two courses; the pantry card needs the pantry thin; and so on.
- Own seeded generator (`mulberry32(seed * k + day)`); the sim stream is untouched.
- Saved in `disaster.fx.dilemma` (the bag the survival cards use), so no save bump. Optional and JSON-safe.
- A card nobody answers closes after 3 days as its first ("do nothing") option and that option's consequences apply, once. The UI holds the clock, so a person at the screen is never timed out.

## The ten cards
| id | Situation | Options |
|---|---|---|
| `medicine` | A neighbor's child has a fever that is not breaking. You hold the last course. | Give the course / send dressings and your medic, keep the course / keep it |
| `winter_gate` | A family of four at the gate in a hard winter, at dusk. | Shelter them a week / a sack and the road / turn them away |
| `raider_trade` | A crew that hit the county offers fuel and medicine at a price, no trouble. | Trade / refuse / run them off |
| `census` | A county man with a clipboard counting stores. | Declare it / hide it / hide it and warn the neighbors |
| `orphan` | A child alone at the gate, pantry under a month. | Take her in / carry her to a neighbor with food / water, bread, the road |
| `wounded_raider` | A man found in the culvert with a bad leg, one of a crew. | Treat him / water and the road / leave him |
| `guard_thief` | One of yours (a guard or a taken-in adult) is caught with a case of canned food. | Keep him on short pay / send him off / hand him to the neighbors |
| `stranger_offer` | A stranger with a covered truck wants a barn for three days and pays well. | Take the money / look inside first / no |
| `hungry_boy` | A neighbor's boy caught in the pantry, hungry. | Feed him and say nothing / tell his father / hold him until the father comes |
| `fever_family` | A neighbor household with a fever asks for the barn. | Barn and isolation / leave food at the fence / no |

Every option has a plain cost (stock, money), a hint, and an honest odds line where a seeded roll decides (the card shows "about N in ten").

## Consequences (each applied once)
- Neighbor disposition and ledger (`recordFavor`), the household history (`lifeOf(...).history`).
- Gate humanity and respect (`gate.humanity`, `gate.respect`): the numbers `reputation.ts` and the report card already read.
- Chronicle line (`chronicle`, kind `bond` or `threat`) for the ones that matter.
- Later: `returns` in the state bag is a list of due days. A spared raider comes back as a kind (word of a crew, a gift) or as a grudge (`gate.comeBack`). A turned-away family may be found dead on the road, or may come back in spring. A stranger's truck may bring a crew. A guard sent off may be a plant later.
- Bonds: when two people disagree sharply about the same choice, `bondsRift` can fire for the pair that cares most (devout vs hardened, deterministic).

## The family reacts by trait
Pure and seeded by person id (no draws). For each adult at home: devout (`faithOf`), hardened (`backgroundOf` military or police, or a household whose humanity fell under 30), tender (`traitsFor` has `tender`). An option has a lean: mercy, hard, or crooked. A devout person is eased by mercy and carries a hard choice (stress, low mood); a hardened one is eased by a hard choice and short with mercy that cost the pantry; a tender one carries any death. Nobody else moves. A line from the most affected person goes to the log and the card result, written plain (docs/dialogue/STYLE.md; the one swear is a hardened adult's).

## Not in scope
- No new art, no new scenes. No change to raid math, only `gate.comeBack` and `gate.next` as existing systems already use them.
- Cozy and Hardcore are unchanged.
