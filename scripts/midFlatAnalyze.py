#!/usr/bin/env python3
"""Reads scripts/midFlat.test.ts rows (one JSON per game) and prints the per-year flatness table.
usage: midFlatAnalyze.py rows.jsonl [more.jsonl ...]   (a year counts only for games with an adult alive for the whole of it)"""
import json, sys, collections
import os
MAXY = int(os.environ.get('MAXY', 10)); ONLY = set(int(x) for x in os.environ['ONLY'].split(',')) if os.environ.get('ONLY') else None
rows = []; seenj = set()
for p in sys.argv[1:]:
    for l in open(p):
        l = l.strip()
        if l.startswith('{') and '"years"' in l:
            r = json.loads(l)
            if (r['style'], r['j']) in seenj or (ONLY is not None and r['j'] not in ONLY): continue   # (a game counted once; ONLY=j,j,.. matches the worlds of two arms)
            seenj.add((r['style'], r['j'])); r['years'] = {k: v for k, v in r['years'].items() if int(k) <= MAXY}
            rows.append(r)
print(f'games {len(rows)}: ' + ', '.join(f'{k} {v}' for k, v in collections.Counter(r["style"] for r in rows).items()))
def full(y):  # a full year survived: the year has its closing checkpoint (alive>0 recorded at day 364)
    return y['alive'] > 0 and y['samples'] >= 40
yrs = collections.defaultdict(list)
for r in rows:
    for k, y in r['years'].items():
        if full(y): yrs[int(k)].append(y)
hdr = 'year  n  cards  peaceCards repeats(%) weekly chain | noButton% stale60% idleMonths% | cash  settle-in peace-proj'
print(hdr)
tot = collections.defaultdict(float); N = 0
tops = collections.Counter(); keys = collections.Counter(); reps = collections.Counter()
def avg(xs): return sum(xs) / len(xs) if xs else 0
for k in sorted(yrs):
    L = yrs[k]; n = len(L)
    cards = avg([y['cards'] for y in L]); pc = avg([y['peaceCards'] for y in L]); rp = avg([y['repeats'] for y in L])
    nb = 100 * sum(y['noButton'] for y in L) / max(1, sum(y['samples'] for y in L))
    st = 100 * sum(y['stale'] for y in L) / max(1, sum(y['samples'] for y in L))
    im = 100 * sum(y['idleMonths'] for y in L) / max(1, sum(y['months'] for y in L))
    print(f'{k:>4} {n:>3} {cards:6.1f} {pc:9.1f} {rp:6.1f} ({100*rp/max(.01,pc):3.0f}) {avg([y["weekly"] for y in L]):6.1f} {avg([y["chain"] for y in L]):5.1f} | {nb:8.1f} {st:8.1f} {im:10.1f} | {avg([y["cash"] for y in L]):8.0f} {avg([y["mid"] for y in L]):6.1f} {avg([y["peace"] for y in L]):6.1f}')
    if 2 <= k <= 10:
        for y in L:
            for a, b in y['tops'].items(): tops[a] += b
            for a, b in y['keys'].items(): keys[a] += b
            for a, b in y['repKeys'].items(): reps[a] += b
mid = [y for k in range(2, 11) for y in yrs[k]]
if mid:
    pc = sum(y['peaceCards'] for y in mid); rp = sum(y['repeats'] for y in mid)
    print(f'\nyears 2-10 ({len(mid)} game-years): {avg([y["cards"] for y in mid]):.1f} cards/yr, {avg([y["peaceCards"] for y in mid]):.1f} non-threat, repeat share {100*rp/max(1,pc):.0f}%, '
          f'no-button days {100*sum(y["noButton"] for y in mid)/max(1,sum(y["samples"] for y in mid)):.1f}%, stale top row {100*sum(y["stale"] for y in mid)/max(1,sum(y["samples"] for y in mid)):.1f}%, '
          f'idle-cash months {100*sum(y["idleMonths"] for y in mid)/max(1,sum(y["months"] for y in mid)):.1f}%, game-years with 0 non-threat cards {100*sum(1 for y in mid if y["peaceCards"]==0)/len(mid):.0f}%')
    print('distinct non-threat card ids per game-year: %.1f' % avg([len([k for k in y['keys'] if not k.startswith('gate:wave')]) for y in mid]))
print('\ntop row (share of sampled days, years 2-10):'); T = sum(tops.values()) or 1
for a, b in tops.most_common(12): print(f'  {100*b/T:5.1f}%  {a}')
print('\nmost common cards, years 2-10 (count / of which repeats within 365 days):')
for a, b in keys.most_common(16): print(f'  {b:5d} / {reps[a]:4d}  {a}')
