#!/usr/bin/env python3
"""Where long bot games stall (companion to longGameAnalyze.py): game-years by stage, raids by stage, arrivals funnel, people and cash by year, top peak games.

  python3 scripts/longGameStall.py docs/review/late_game_data/long_standard_y20.jsonl
"""
import json, sys, glob, statistics as st
from collections import defaultdict

rows = []
for pat in sys.argv[1:]:
    for f in sorted(glob.glob(pat)):
        for l in open(f):
            if l.strip(): rows.append(json.loads(l))
rows = [r for r in rows if not r.get('err')]
g = defaultdict(list)
for r in rows: g[(r['diff'], r['years'])].append(r)
for (diff, yrs), v in sorted(g.items()):
    print(f'\n## {diff}, {yrs} years, n = {len(v)}\n')
    tot = defaultdict(int)
    for r in v:
        for k, c in r['stageDays'].items(): tot[k] += c
    print('Game-years by stage after the hit: ' + ', '.join(f'{k} {c/365:.0f}' for k, c in tot.items()))
    by = defaultdict(list)
    for r in v:
        for w in r['wallAtRaid']: by[w['stage']].append(w)
    print('\n| stage | raids | mean crew | mean home dead | overrun+breached % |\n|---|---|---|---|---|')
    for s, ws in by.items():
        bad = sum(1 for w in ws if w['result'] in ('overrun', 'breached'))
        print(f'| {s} | {len(ws)} | {st.mean(w["size"] for w in ws):.1f} | {st.mean(w["dead"] for w in ws):.2f} | {100*bad/len(ws):.0f} |')
    print(f'\nArrivals offered {sum(r["join"]["offered"] for r in v)} ({sum(r["join"]["offeredHeads"] for r in v)} people), taken {sum(r["join"]["taken"] for r in v)} ({sum(r["join"]["takenHeads"] for r in v)} people); parties offered {sum(r["join"]["parties"] for r in v)}, taken {sum(r["join"]["partiesTaken"] for r in v)}')
    print('\n| year | games alive | people median | people max | cash median |\n|---|---|---|---|---|')
    for y in (1, 3, 5, 10, 15, 20):
        xs = [d['alive'] for r in v for d in r.get('yearly', []) if d['y'] == y]; cs = [d['cash'] for r in v for d in r.get('yearly', []) if d['y'] == y]
        if xs: print(f'| {y} | {len(xs)} | {st.median(xs)} | {max(xs)} | ${st.median(cs):,.0f} |')
    print('\nTop peak-people games:')
    for r in sorted(v, key=lambda r: -r['peakPop'])[:8]:
        yy = {d['y']: d for d in r.get('yearly', [])}
        print(f'- j{r["j"]} {r["region"]} {r["kind"]}: peak {r["peakPop"]}, max stage {r["maxStage"]}, hamlet at year {r["firstStageYear"].get("hamlet")} from start, stage-days {r["stageDays"]}, wipe day {r["wipeDay"]}, people y5/y10/y15 {yy.get(5,{}).get("alive")}/{yy.get(10,{}).get("alive")}/{yy.get(15,{}).get("alive")}, cash y5/y10 {yy.get(5,{}).get("cash")}/{yy.get(10,{}).get("cash")}')
