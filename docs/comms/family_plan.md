# Family communication and reunion plan (design note)

Source: `docs/research/prepper_tenets_gap.md`, gap 2 (owner approved). Preppers and agencies agree on the same plan: an
out-of-area contact, a near and a far meeting place, and a PACE order (primary, alternate, contingency, emergency) of ways to
reach each other. The game brings news in (`sim/radio.ts`) and has a "Caught in town" card (`sim/weekender.ts`), but nothing
sets how the family reaches its own absent people. This adds one small plan and one readout. Standard difficulty only.

## What the player sets (Family tab, folded card "Family plan")

- **Near rally point** on the property: the gate (default), the house, or the county road mailbox.
- **Far rally point**: the kept town house (if there is one), a neighbor's place (a neighbor at home), or the bug-out cache
  (if buried). Default: the town house, else the friendliest neighbor at home, else none.
- **Contact order (PACE)**: four slots, each one of phone, radio, drop note, runner. Default order is exactly that. Two
  buttons move a slot up or down. Nothing else to configure.
- **Out-of-area contact**: a cousin two states away that everyone calls and who relays word (on or off, default on).
- One button, "Agree on a plan", fills all of it with the defaults. No plan agreed is the normal start; the game never
  forces it.

## How each way of reaching them works (reads existing state only)

| Way | Works when | Time to reunite (days) |
|---|---|---|
| Phone | the phone track holds (0.5; 0.25 with the out-of-area contact, because long-distance relays get through when local lines jam) and there is power to charge (grid track 0.25 or the place is powered) | 0.10 |
| Radio | two handheld radios reach 5 miles (10 with a mast as repeater); a powered ham rig with a licensed operator, plus a handheld, reaches 40 miles | 0.15 |
| Drop note | a near rally point is set. Slow: the note is read when someone comes through. With the neighborhood watch it gets passed along | 0.40 (0.25 with the watch) |
| Runner | an able adult is at the place. By vehicle if one runs, else on foot at 14 miles a day; refused when the walk is longer than not planning | 0.20 + travel |

The first way in the order that works wins. A plan with no far rally point costs +0.2 day (they still have to agree where).
A plan with a rally point but nothing that reaches costs 0.40 day (they head for the rally point by the plan). No plan:
people only try their phones and have nowhere agreed to meet, so 0.5 day with a working phone and 0.8 day without.

## Where it bites

1. **Caught in town** (weekender, `weekender.ts`): at the hit, the plan is read. The dossier says who they could reach
   and how; the days it takes to gather kids from school and workers from their jobs before the drive is added to the way
   home. A live line to someone on the place (or the out-of-area contact) gives word of the roads: breakdown and
   closure odds on the road x0.92. No way to reach anyone and no plan: x1.10 (rougher), and the people on the place worry
   (morale target -4 while the family is out of touch). Nothing is lost for good: the family still comes home.
2. **Out on a scout or a road sweep** (`rumors.ts`, `recon.ts`): when the hit lands or a hostile crew is due at the gate, anyone out who
   can be reached live (phone or radio in range) is called back that day instead of tomorrow.
3. **Readout** (card): who is away, where, and whether they are reachable, out of touch or overdue (the weekender's
   late arrival), plus one line "if it hit now" and one "if the phones were down".

## Ties, not parallel systems

Radio (`radioSet`, mast, handheld `radios` stock), weekender (stranded card, town house, lateness), bug-out (the cache
as a far rally point), the neighborhood watch (notes pass faster), the phone and grid tracks, morale (`needs.ts` target term).

## Save and ownership

`GameState.commsPlan?` (optional; absent means no plan agreed) and optional `Stranded.comms`. Version bump with a
pass-through migration. Cozy and Hardcore never read or write any of it.

## Decisions taken (owner can overrule)

- Standard only, gated by `isStandard`.
- No practice drills and no yearly-rehearsal bonus (prepper advice, but a new mechanic; see the open question).
- The out-of-area contact is a toggle, not a named person; it costs nothing.
- No new card choice on the stranded card: the plan changes its text and numbers, the three stances stay.
- Unset plan costs time and rougher roads only; nothing fails hard.
