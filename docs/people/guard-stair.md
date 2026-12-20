# Guards climb the wall-top stair (design note)

Presentation and routing only. No sim rule, number or balance changes; no save field.

Before: a household guard on the 'wall' watch walked the ground to the wall line and eased up onto the deck on arrival, through the wall. Now:

- `game/perimeter/walkwayLayout.ts` lays the deck out as walkable nodes from the same numbers the geometry uses (`deckShape`, `bayCount`, `deckInSign`): the deck's bay chords, gate and garage gaps (no deck there), a stair foot and top for every stair that is drawn (a stair left out for a dome, or drawn at a corner where its foot is on the next wall, is not offered).
- `game/people/deckRoute.ts` plans the route as ordinary waypoints with deck heights: ground route to the foot, a ramp up the treads, along the deck bays, and the same down. Another piece of deck is reached down one stair, along the ground and up another.
- `FamilyRenderer` follows it with the existing `stepToward`; a goal change waits until the stair legs are walked; a time jump puts the guard on the deck.
- A deck piece with no stair is never a post. If no stair reaches the deck the guard stands on the ground just inside the wall (the old eased pop onto the deck is gone).
- Two guards pass on the deck by a 0.03 u sideways offset by person parity (deck 0.2 u wide). The guard now looks out over the line (it faced inward before).
