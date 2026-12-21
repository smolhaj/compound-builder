# Toilet and trash plan (gap 1 of docs/research/prepper_tenets_gap.md)

Owner-approved, Standard difficulty only, and only after the disaster hits (peacetime has town services). Cozy and Hardcore never read or write any of it.

## What it is

A consequence layer, not a chore. Nothing needs doing while the flush works. When the pipes stop (no septic, or yesterday's water report ran short or went to the creek bucket) the family falls back on a toilet plan. When the county trash service stops (the deliveries track below half) trash piles up and needs a plan too. A bad plan builds a *fouling* number over days and shows up as:

- disease: a daily dysentery chance that joins the existing `dysenteryBase` (the same roll as bad water and a fouled well);
- flies and rats: mice-style losses in the pantry sacks, on top of the existing mice rule (traps and a concrete storeroom still help);
- morale: a smell and a sight cue, up to -6 on the target;
- a warning first: a log line and a Most-pressing card when fouling crosses 25 percent, with the fix. No harm below 25 percent, so one missed step costs nothing and the plan has days of slack.

No death spiral: the worst fouling adds about 0.6 percent a day of dysentery (the same size as a fouled hand-dug well), and everything decays as soon as the plan is fixed.

## The two choices (both default to the safe auto pick)

1. **Toilet**: `pit` (the privy, free; seeps toward a well within 100 ft as today) or `compost` (a bucket seat on the privy and a humanure bin: needs cover material, about one 50 lb bale of hay or straw per 50 person-days; seeps a fifth as much toward the well; with no cover it works at half strength). Where the privy stands relative to the well is the existing placement choice.
2. **Trash**: `burn` (a burn barrel: handles 85 percent, it does not work during a wildfire) or `pit` (a trash pit: handles 70 percent, always works). Burning is blocked while a wildfire is on.

## Numbers

- Fouling `f` = toilet load / 30, trash `t` = trash load / 30 (both 0 to 1). Load grows each day by people x (1 - handled), shrinks by 0.4 a day (soil, weather).
- Privy serves 6 people; each person past that uses a bucket and bags, handled 40 percent (buried by the family, no hours charged).
- Flushing: load falls 4 a day and nothing else happens.
- Vermin `v` = min(1, 0.7 t + 0.4 f). Pantry extra loss on mice-prone sacks = MICE_A_DAY x 5 v (halved with traps set).
- Disease chance per day = 0.006 x f. Morale = -6 x max(f, t) (above 10 percent).

## Surfaces

- Save: `GameState.waste?` (optional, lazy), save version bump with a pass-through migration.
- HUD: Utilities, Water page, a folded "Toilets and trash" group: status line, two toggles, one Hint.
- Guidance: one Most-pressing card (`waste_plan`).
- Manual: prose entry. DECISIONS row.
- In-world cue: none beyond the existing privy (a prop is in BACKLOG).
