#!/usr/bin/env python3
"""Tables for docs/review/LONG_GAME_EVAL.md from scripts/reviewSim.test.ts rows (one JSON line per game, years after the first hit).

  python3 scripts/longGameAnalyze.py docs/review/late_game_data/long_standard_y20.jsonl [more.jsonl ...]

Alive at year N = no wipe before day 365*N (a game that ran to within 60 days of its horizon is alive at every year up to it).
Stage reach by year N = firstStageDay[stage] <= 365*N (days after the first hit); Established / Founded use the recorded `established` / `founded`
(years after the hit when counted). SE is binomial sqrt(p(1-p)/n), in percent.
"""
import json, math, sys, glob, statistics as st
from collections import defaultdict

rows = []
for pat in sys.argv[1:]:
    for f in sorted(glob.glob(pat)):
        for l in open(f):
            if l.strip(): rows.append(json.loads(l))
errs = [r for r in rows if r.get('err')]
rows = [r for r in rows if not r.get('err')]

def pct(k, n): return '-' if not n else f'{100*k/n:.0f} ± {100*math.sqrt((k/n)*(1-k/n)/n):.0f}'
def med(xs):
    xs = [x for x in xs if x is not None]; return f'{st.median(xs):.1f}' if xs else '-'
def alive_at(r, y):
    w = r.get('wipeDay')
    if w is not None and w < 365 * y: return False
    if r['daysPlayed'] >= 365 * min(y, r['years']) - 60: return True
    return None if w is None else True
def reach(r, stage, y):
    d = (r.get('firstStageDay') or {}).get(stage)
    return d is not None and d <= 365 * y

g = defaultdict(list)
for r in rows: g[(r['diff'], r['years'])].append(r)
for (diff, yrs), v in sorted(g.items()):
    n = len(v); ys = [y for y in (1, 3, 5, 10, 15, 20) if y <= yrs]
    print(f'\n### {diff}, {yrs} years after the first hit, n = {n} ({len(errs)} errored rows dropped overall)\n')
    print('| measure | ' + ' | '.join(f'y{y}' for y in ys) + ' |'); print('|---|' + '---|' * len(ys))
    a = {}
    for y in ys:
        x = [alive_at(r, y) for r in v]; x = [i for i in x if i is not None]; a[y] = pct(sum(x), len(x))
    print('| alive (adult) | ' + ' | '.join(a[y] for y in ys) + ' |')
    for stage in ('compound', 'hamlet', 'walled_village', 'small_town'):
        print(f'| reached {stage} (of all games) | ' + ' | '.join(pct(sum(reach(r, stage, y) for r in v), n) for y in ys) + ' |')
    print('| Established counted | ' + ' | '.join(pct(sum(1 for r in v if r.get('established') is not None and r['established'] <= y), n) for y in ys) + ' |')
    print('| Founded counted | ' + ' | '.join(pct(sum(1 for r in v if r.get('founded') is not None and r['founded'] <= y), n) for y in ys) + ' |')
    # survivors only at the horizon
    surv = [r for r in v if r.get('wipeDay') is None and r['daysPlayed'] >= 365 * yrs - 60]
    print(f'\nSurvivors at the horizon: {len(surv)} of {n}. Among them: hamlet {sum(1 for r in surv if "hamlet" in (r.get("firstStageDay") or {}))}, walled village {sum(1 for r in surv if "walled_village" in (r.get("firstStageDay") or {}))}, Established {sum(1 for r in surv if r.get("established") is not None)}, Founded {sum(1 for r in surv if r.get("founded") is not None)}.')
    mx = defaultdict(int)
    for r in v: mx[r['maxStage']] += 1
    print('\nMax stage reached (any time): ' + ', '.join(f'{k} {c}' for k, c in sorted(mx.items(), key=lambda x: -x[1])))
    print(f'\nPeak people alive: median {med([r.get("peakPop") for r in v])}, max {max(r.get("peakPop") or 0 for r in v)}; median years from start to the hit {med([r.get("startYearAtHit") for r in v])}.')
    w = [r for r in v if r.get('wipeDay') is not None]
    print(f'\nWiped: {len(w)} of {n}; median wipe day after the hit {med([r["wipeDay"] for r in w])}; wipes by year after the hit: ' + ', '.join(f'y{k+1}: {sum(1 for r in w if k*365 <= r["wipeDay"] < (k+1)*365)}' for k in range(yrs) if any(k*365 <= r["wipeDay"] < (k+1)*365 for r in w)))
    cs = defaultdict(int)
    for r in w:
        for part in (r.get('causes') or '').split(', '):
            nn, _, name = part.partition(' ')
            if nn.isdigit(): cs[name] += int(nn)
    print('\nDeaths in wiped games: ' + ', '.join(f'{c} {k}' for k, c in sorted(cs.items(), key=lambda x: -x[1])))
    # late wipes, rich stalls
    late = [r for r in w if r['wipeDay'] >= 365 * 5]
    print(f'\nLate wipes (after year 5): {len(late)}: ' + '; '.join(f'j{r["j"]} day {r["wipeDay"]} {r["kind"]} stage {r["maxStage"]} causes [{r.get("causes")}]' for r in late))
    # stall for survivors: people, cash, food at last yearly checkpoint
    print('\nSurvivor end state (yearly row at the horizon): ')
    for r in surv:
        y = (r.get('yearly') or [{}])[-1]
        print(f'- j{r["j"]} {r["region"]} {r["kind"]}: stage {y.get("stage")} alive {y.get("alive")} cash ${y.get("cash")} food {y.get("food")}d, max stage {r["maxStage"]}, peak {r["peakPop"]}, Established {r.get("established")}, Founded {r.get("founded")}, offered {r["join"]["offered"]} taken {r["join"]["taken"]}')
    gv = [r.get('cardLog') or {} for r in v]
    print(f'\nGovernance: games with a meeting {sum(1 for c in gv if c.get("govAired",0)>0)}, tension max (max) {max([c.get("govTensionMax",0) for c in gv] or [0])}, departures {sum(max([y.get("left",0) for y in r.get("yearly",[])] or [0]) for r in v)}, split days {sum(c.get("govSplit",0) for c in gv)}')
    bugs = [r for r in v if r.get('bugs')]
    print(f'Games with harness bug flags: {len(bugs)} ' + '; '.join(f'j{r["j"]}: {r["bugs"][:2]}' for r in bugs[:5]))
