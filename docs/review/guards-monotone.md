# Guards lowered the hold rate: a bug, and the fix

Follow-up to finding 6 of the long-run balance review (2026-12-23): three contract guards took the hold rate against the late Hardcore militia from 20 to 7 percent, with the same direction on Cozy.

**It was a real bug in the battle, not a bot artifact.** The raid matrix has no bot in it: it plans fights on a fixed lot. Wages, morale, cash and crew scaling play no part (the crew is the same size in both columns).

## Cause

In `sim/battle.ts`, a raider's hand grenade had a 40 percent chance to wreck the post of the man it was thrown at. When that post was a *wall* post, the blast set `wallDown`: the whole wall counted as open, a container or stone wall included. Then:

- the crew skipped the climb (at least 10 s in the open, more for a tougher wall),
- "they can't get over the wall" (the crew gives up after 40 s at it) could no longer happen, and that is how a small family holds most of its fights against a big crew,
- wall cover no longer blocked shots.

A crew only throws at someone within 100 ft. Two adults stand on the tower and in the house, out of reach. The first guard stands on the wall, so he drew the grenade that knocked it down. Undefended, the same wall stood.

Measured before the fix, Standard militia of 14, 200 fights: blasts per fight 1.4 with no guard and 2.7 with one; blasts marked as wrecking the wall 0.35 and 0.93; mean breach at 56 s and 47 s; fights won because the crew gave up on the wall 17 and 4 percent.

## Fix

A hand grenade still hurts the people near it and ruins the position. It no longer opens the wall. A wall is opened by a truck, a satchel charge (both rolled against the wall's kind, `sim/breachMeans.ts`) or a rocket, all unchanged. No number was tuned and no state field changed.

Also tried, and not used: making a rocket's hole a gap to be fought through (no difference), a rocket that never opens a wall (raises the unguarded lot too, so it would be a balance change), and raiders not repositioning or family not dragging downed guards in (no difference).

## Hold rate before and after

`RAID_BALANCE=100 RAID_LAYERS=1`, percent held, order "hold", standard error up to 5 points. Crews are the Standard head count.

| site | crew | Cozy | Standard | Hardcore |
|---|---|---|---|---|
| base (container wall, tower) | late militia 14 | 47 → 54 | 15 → 20 | 20 → 22 |
| base + 3 guards | late militia 14 | 39 → 76 | 22 → 43 | 7 → 16 |
| all layers | late militia 14 | 94 → 99 | 83 → 98 | 64 → 83 |
| base | late savage 18 | 17 → 21 | 10 → 14 | 8 → 11 |
| base + 3 guards | late savage 18 | 9 → 39 | 6 → 12 | 1 → 6 |
| all layers | late savage 18 | 80 → 95 | 46 → 84 | 23 → 41 |
| base + 3 guards | gang of 8 | 99 → 100 | 90 → 96 | 71 → 73 |

Over all 198 cells: 94 unchanged, mean +2.6 points (Cozy +2.7, Standard +2.8, Hardcore +2.3), lowest -1, highest +38. The gains are on lots where someone stands on a wall within reach of a crew that has grenades, so a family with no tower gains a little too.

**On Hardcore, guards still do not measurably help against the largest crews; they no longer hurt.** After the fix, 1,600 fights a cell (standard error about 0.9 points):

| guards | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| militia (18 men) | 14 | 15 | 16 | 16 |
| savage (23 men) | 9 | 7 | 8 | 8 |
| family killed per fight, militia | 1.93 | 1.92 | 1.89 | 1.82 |

The 22 and 16 in the matrix above are the same comparison at 100 fights, inside the noise. Two of three guards are off shift and reach a post 20 s late, and the crew is over 18 strong.

The live-game rates in the balance review (survival, raids held) were measured before this fix and have not been run again.

## Domes and the fortress

The same bug sat in the dome shells. Three guards took a geodesic dome (Standard, militia of 18, 240 fights) from 70 to 55 percent held; now it is 80 and 80. Glass: 85 to 78, now 92 and 91. The arcology was always 100. A dome's shell is now opened by a truck, a satchel or a rocket only.

**One balance figure moved past a test bound and is worth an owner look.** The "overwhelming" crew (18, savage militia, no late-wave kit) used to be kept out of a Standard fortress 57 percent of the time and now 70 (400 fights); a stone wall alone went from 31 to 44. Part of that crew's strength was the bug. `defenseTiers.test.ts` had a ceiling of 65 on 24 seeds; it is now 78 on 160 seeds. If about half is still wanted, the crew that does it is about 24 to 27 (20: 69, 22: 66, 24: 53, 27: 55 percent kept). Ordinary Standard crews against a fortress: 98 to 100 (militia of 8) and 96 to 99 (savage 10).

## Tests

`sim/monotone.test.ts`: one and three contract guards join the list of defensive elements (guards were never on it), and a walled lot against a grenade-carrying militia is fought with none, one and three guards on each difficulty. On the old code all three difficulties fail on the hold rate with one guard (28, 7 and 7 percent against 37, 14 and 10 allowed), and on the rule that every wall-wrecking blast has a rocket or a charge behind it.

Two existing tests changed: the fortress ceiling above, and the dome panel-repair test in `dome/siege.test.ts`, which relied on a grenade opening a glass shell and now gives the crew a rocket.
