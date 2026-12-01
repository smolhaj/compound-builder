# Long-game playtest baseline (scripted; refreshed 2026-12-01)

Bots play on through the eras with `PLAYTEST=long SETTLE=always ANSWER_ASKS=1 LONG_YEARS=30 DIFF=<d> SEEDS=<n>` (one seed per run, 3 to 4 in parallel; a run is about 100 to 570 s). Seeds are in region order (41, 42 mountain west; 43, 44 Appalachia; 45, 46 desert; 47, 48 north woods; 49 plains), homestead then prepper. Seeds 47 and the rest of the set did not finish inside the time cap. "Fed days (best streak; old day-by-day streak)" shows the self-fed streak with the year-long test next to what the old day-by-day test would have given in the same run.

## Cozy

| Seed | Region | Strategy | Eras | Living | Lost to | Ended | Born here | Generations | Dynasty | Milestones | Peace projects | Settle-in | Fed days (best streak; old day-by-day streak) | Founded | Bugs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 41 | mountain_west | homestead | Cyberattack on infrastructure A (partial), Oil and fuel shock A (partial), Supervolcano / ash winter C (partial), Pandemic C (full), Grid-down C (partial) | 4/6 | 2 taken | - | 0 | 2 | 832 | 5 | 0 | 3/6 (open day -1; missing second_water,ring,lookout) | 3040/10950 (best streak 225; day-by-day test: 66) | - | n/a |  |
| 42 | mountain_west | prepper | Grid-down B (partial) | 2/7 | 5 taken | - | 2 | 2 | 466 | 7 | 0 | 2/6 (open day -1; missing second_water,ring,guard,lookout) | 1231/10950 (best streak 92; day-by-day test: 67) | - | n/a |  |
| 43 | appalachia | homestead | Pandemic B (full), Dam failure and great flood B (partial) · wiped | 0/5 | 5 hunger | 2040 (peace) | 0 | 0 | 508 | 5 | 3 | 6/6 (open day 1040; missing -) | 2724/4865 (best streak 1063; day-by-day test: 65) | - | n/a |  |
| 44 | appalachia | prepper | Financial collapse B (full), Cyberattack on infrastructure B (full) · wiped | 0/6 | 6 hunger | 2056 (survival) | 0 | 0 | 458 | 4 | 0 | 3/6 (open day -1; missing second_water,ring,lookout) | 1237/10675 (best streak 100; day-by-day test: 66) | - | n/a |  |
| 45 | desert | homestead | Drought B (partial), Wildfire A (full), The unknown event A (never), Invasion C (never) · wiped | 0/5 | 4 hunger, 1 wounds | 2046 (peace) | 0 | 0 | 847 | 6 | 2 | 6/6 (open day 1310; missing -) | 3157/7084 (best streak 321; day-by-day test: 66) | - | n/a |  |
| 46 | desert | prepper | Wildfire A (full), Invasion A (never), End of the rule of law A (full) · wiped | 0/4 | 4 hunger | 2047 (survival) | 0 | 0 | 1130 | 7 | 4 | 6/6 (open day 1390; missing -) | 6187/7447 (best streak 3604; day-by-day test: 66) | - | 0 / 0 / 0 |  |
| 48 | north_woods | prepper | Grid-down B (partial), Cyberattack on infrastructure D (partial), Solar flare (Carrington event) C (full), Pandemic C (never) · wiped | 0/12 | 9 hunger, 3 taken | 2054 (survival) | 3 | 0 | 969 | 7 | 0 | 5/6 (open day -1; missing ring) | 5778/9840 (best streak 334; day-by-day test: 67) | - | 0 / 0 / 0 |  |
| 49 | plains | homestead | Pandemic A (full), Solar flare (Carrington event) A (full), Oil and fuel shock A (never), Wildfire A (never) · wiped | 0/4 | 4 hunger | 2051 (survival) | 0 | 0 | 1164 | 7 | 0 | 5/6 (open day -1; missing ring) | 6016/9028 (best streak 2504; day-by-day test: 65) | - | 0 / 0 / 0 |  |

## Standard

| Seed | Region | Strategy | Eras | Living | Lost to | Ended | Born here | Generations | Dynasty | Milestones | Peace projects | Settle-in | Fed days (best streak; old day-by-day streak) | Founded | Bugs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 43 | appalachia | homestead | - · wiped | 0/2 | 2 hunger | 2029 (survival) | 0 | 0 | 31 | 2 | 0 | 4/6 (open day -1; missing year_food,ring) | 69/799 (best streak 65; day-by-day test: 65) | - | 0 / 0 / 0 |  |
| 45 | desert | homestead | - · wiped | 0/2 | 2 killed in a fight | 2029 (survival) | 0 | 0 | 32 | 2 | 0 | 4/6 (open day -1; missing year_food,lookout) | 31/868 (best streak 31; day-by-day test: 31) | - | 0 / 0 / 0 |  |
| 46 | desert | prepper | Wildfire A (full) · wiped | 0/6 | 4 killed in a fight, 1 wounds, 1 hunger | 2034 (survival) | 0 | 0 | 388 | 4 | 3 | 6/6 (open day 980; missing -) | 2042/2741 (best streak 1485; day-by-day test: 66) | - | 0 / 0 / 0 |  |
| 49 | plains | homestead | Pandemic A (full), Solar flare (Carrington event) A (full), Livestock plague A (never) · wiped | 0/9 | 7 killed in a fight, 1 old age, 1 taken | 2047 (survival) | 0 | 0 | 987 | 6 | 0 | 5/6 (open day -1; missing ring) | 4905/7243 (best streak 678; day-by-day test: 67) | - | 0 / 0 / 0 |  |

## Hardcore

| Seed | Region | Strategy | Eras | Living | Lost to | Ended | Born here | Generations | Dynasty | Milestones | Peace projects | Settle-in | Fed days (best streak; old day-by-day streak) | Founded | Bugs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 42 | mountain_west | prepper | - · wiped | 0/4 | 4 hunger | 2028 (survival) | 0 | 0 | 17 | 1 | 0 | 0/6 (open day -1; missing year_food,second_water,ring,guard,cellar,lookout) | 1/607 (best streak 1; day-by-day test: 1) | - | 0 / 0 / 0 |  |
| 44 | appalachia | prepper | - · wiped | 0/2 | 1 other, 1 hunger | 2029 (survival) | 0 | 0 | 21 | 1 | 0 | 3/6 (open day -1; missing second_water,ring,lookout) | 171/869 (best streak 85; day-by-day test: 65) | - | 0 / 0 / 0 |  |
| 46 | desert | prepper | Wildfire A (full) · wiped | 0/5 | 3 other, 2 killed in a fight | 2034 (survival) | 0 | 0 | 369 | 4 | 3 | 6/6 (open day 1190; missing -) | 1620/2611 (best streak 1359; day-by-day test: 65) | - | 0 / 0 / 0 |  |
| 49 | plains | homestead | - · wiped | 0/5 | 4 killed in a fight, 1 taken | 2029 (survival) | 0 | 0 | 18 | 1 | 0 | 4/6 (open day -1; missing second_water,ring) | 213/657 (best streak 155; day-by-day test: 65) | - | 0 / 0 / 0 |  |
