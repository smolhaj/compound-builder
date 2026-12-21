# Kin cards and weekly asks (kincards94)

Two open questions from `cozy_years.md`.

## 1. Do kin ask to come in peace years?
Yes, but rarely, by design. `scripts/kinCardsProbe.test.ts` (PROBE=1) uses the real new-game path: `kinPool` relatives left in town and "may ask later" on
(the earlier cozy-years probe passed no `kinAway`, so it could never draw a kin card; that is why it saw none).
The gates, in `sim/kin.ts` `kinDay`: `k.open`, someone still `away`, no card pending, day at least `k.next`, before the hit fewer than `PRE_CAP` (2) asks,
and `requestChance` = 0.0012 a day in peace (plus a tension term only after the warning). After an ask `k.next` waits 30 to 70 days.
Nothing differs by difficulty or lot. Expected first card: about year 2 to 3; 3 of 8 seeds saw none in 5 years. No bug; the rate is a design number.
Owner question (BACKLOG, Sim and balance): raise the peace base on Cozy only (for example 0.004) so an early kin card is likely in year 1?

## 2. Weekly asks "never came"
They are raised every week (day % 7 == 2) but the only place a player sees one is Supplies, Season page, and nothing said so: no log line when raised,
the Supplies bar mark only follows food worries, and the Season chip had no mark. Fix (UI and log text only, no rule or state change):
a log line when the ask is raised, a warn mark on the Supplies bar button (hover card says why), and a warn mark on the Season chip while an ask is open.
