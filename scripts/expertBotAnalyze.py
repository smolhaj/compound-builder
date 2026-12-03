#!/usr/bin/env python3
"""Tables for docs/review/EXPERT_BOT.md from scripts/reviewSim.test.ts output (one JSON line per game).

  python3 scripts/expertBotAnalyze.py out/long_*.jsonl            # markdown tables on stdout
  python3 scripts/expertBotAnalyze.py --json out.json out/*.jsonl  # also dump the numbers

Games are grouped by (diff, style). "Survival at year N" = share of games with at least one adult alive N years after the first hit
(a wipe ends the game; games that errored are dropped). The standard error is binomial, sqrt(p(1-p)/n).
"""
import json, math, sys, glob, statistics as st
from collections import defaultdict

args = sys.argv[1:]
dump = None
if args and args[0] == '--json':
    dump = args[1]; args = args[2:]
rows = []
for pat in args:
    for f in sorted(glob.glob(pat)):
        for l in open(f):
            l = l.strip()
            if l:
                rows.append(json.loads(l))
rows = [r for r in rows if not r.get('err')]

def pct(k, n):
    if not n: return '-'
    p = k / n
    return f'{100*p:.0f} ± {100*math.sqrt(p*(1-p)/n):.0f}'

def med(xs):
    xs = [x for x in xs if x is not None]
    return f'{st.median(xs):.1f}' if xs else '-'

def alive_at(r, y):
    """Alive y years after the first hit. A wipe before day 365*y is dead. A game that never wiped and ran to its horizon (daysPlayed within 60 days of
    365*years: the loop stops one day short of the horizon and the hit is a fractional day, so a full 10-year game ends at 3611 to 3650, not 3650)
    is alive at every year up to its horizon. Only a non-wipe game that stopped well short of the horizon is unknown (None).
    (Before the 2026-12-03 re-evaluation this tested daysPlayed >= 365*y - 2, which dropped 10 to 15 of 40 survivors per cell from the y10 denominator
    and made Standard y10 survival read 13 to 14 percent instead of 33 to 38: docs/review/SIM_REEVAL.md.)"""
    w = r.get('wipeDay')
    if w is not None and w < 365 * y: return False
    if w is None and y <= r.get('years', y) and r['daysPlayed'] >= 365 * r.get('years', y) - 60: return True
    if r['daysPlayed'] < 365 * y - 60 and w is None: return None   # ended early without a wipe (not expected)
    return True

groups = defaultdict(list)
for r in rows: groups[(r['diff'], r['style'])].append(r)
order = {'cozy': 0, 'standard': 1, 'hardcore': 2}
keys = sorted(groups, key=lambda k: (order.get(k[0], 9), k[1]))
out = {}

print('| difficulty | style | n | y1 | y3 | y5 | y10 | Established % | Founded % | Hamlet % (median yr from start) | Walled village % | peak pop (median) | raids / game | wave stance: defend / parley / hide % |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for k in keys:
    g = groups[k]; n = len(g); cell = {'n': n}
    surv = {}
    for y in (1, 3, 5, 10):
        v = [alive_at(r, y) for r in g]; v = [x for x in v if x is not None]
        surv[y] = pct(sum(v), len(v)); cell[f'y{y}'] = (sum(v), len(v))
    est = sum(1 for r in g if r.get('established') is not None); fnd = sum(1 for r in g if r.get('founded') is not None)
    ham = [r['firstStageYear'].get('hamlet') for r in g if 'hamlet' in (r.get('firstStageYear') or {})]
    wv = [r['firstStageYear'].get('walled_village') for r in g if 'walled_village' in (r.get('firstStageYear') or {})]
    sc = defaultdict(int)
    for r in g:
        for a, b in (r.get('stanceCount') or {}).items():
            if a.startswith('wave:'): sc[a[5:]] += b
    tot = sum(sc.values()) or 1
    stance = ' / '.join(f"{100*sc[x]/tot:.0f}" for x in ('defend', 'parley', 'hide'))
    print(f"| {k[0]} | {k[1]} | {n} | {surv[1]} | {surv[3]} | {surv[5]} | {surv[10]} | {pct(est, n)} | {pct(fnd, n)} | {pct(len(ham), n)} ({med(ham)}) | {pct(len(wv), n)} | {med([r.get('peakPop') for r in g])} | {st.mean([r['raids'] for r in g]):.1f} | {stance} (n={tot}) |")
    cell.update(est=est, fnd=fnd, hamlet=len(ham), walled=len(wv), hamlet_year_median=med(ham)); out[f'{k[0]}/{k[1]}'] = cell

print()
print('Governance (games that reached hamlet size are where it can run):')
print()
print('| difficulty | style | n | games with a meeting aired | meetings (total) | talks | forms set | tension max (median) | split days (total) | departures (total) | restless max (any) |')
print('|---|---|---|---|---|---|---|---|---|---|---|')
for k in keys:
    g = groups[k]
    cl = [r.get('cardLog') or {} for r in g]
    dep = sum(max([y.get('left', 0) for y in r.get('yearly', [])] or [0]) for r in g)
    print(f"| {k[0]} | {k[1]} | {len(g)} | {sum(1 for c in cl if c.get('govAired', 0) > 0)} | {sum(c.get('govAired', 0) for c in cl)} | {sum(c.get('govTalks', 0) for c in cl)} | {sum(c.get('govForms', 0) for c in cl)} | {med([c.get('govTensionMax') for c in cl])} | {sum(c.get('govSplit', 0) for c in cl)} | {dep} | {max([c.get('govRestlessMax', 0) for c in cl] or [0])} |")

print()
print('Raids by stage (all games in the group; "dead" = home people killed in the played fight; overrun/breached/fled/repelled are the battle results):')
print()
print('| difficulty | style | stage | raids | mean crew | mean home dead | overrun+breached % | fled+repelled % |')
print('|---|---|---|---|---|---|---|---|')
for k in keys:
    by = defaultdict(list)
    for r in groups[k]:
        for w in r.get('wallAtRaid', []): by[w['stage']].append(w)
    for stg in ('homestead', 'compound', 'hamlet', 'walled_village', 'small_town'):
        v = by.get(stg)
        if not v: continue
        bad = sum(1 for w in v if w['result'] in ('overrun', 'breached')); good = sum(1 for w in v if w['result'] in ('fled', 'repelled'))
        print(f"| {k[0]} | {k[1]} | {stg} | {len(v)} | {st.mean([w['size'] for w in v]):.1f} | {st.mean([w['dead'] for w in v]):.2f} | {100*bad/len(v):.0f} | {100*good/len(v):.0f} |")

print()
print('Established / hit timing (years counted from game start; the Established test is years on the place >= 12, fed 180 days, 3 at the table):')
print()
print('| difficulty | style | n | median years from start to the hit | games hit after year 12 | Established reached | of those: counted in the 1st year after the hit | median years after the hit when counted |')
print('|---|---|---|---|---|---|---|---|')
for k in keys:
    g = groups[k]; hit = [r.get('startYearAtHit') for r in g if r.get('startYearAtHit') is not None]
    late = sum(1 for h in hit if h >= 12)
    e = [r for r in g if r.get('established') is not None]
    quick = sum(1 for r in e if r['established'] <= 1.0)
    print(f"| {k[0]} | {k[1]} | {len(g)} | {med(hit)} | {late} | {len(e)} | {quick} | {med([r['established'] for r in e])} |")

print()
print('Cause of end (wipes), first-year hunger and raid deaths:')
print()
print('| difficulty | style | n | wiped | median wipe day | causes (sum over wiped games) |')
print('|---|---|---|---|---|---|')
for k in keys:
    g = groups[k]; w = [r for r in g if r.get('wipeDay') is not None]
    cs = defaultdict(int)
    for r in w:
        for part in (r.get('causes') or '').split(', '):
            if part:
                n, _, name = part.partition(' ')
                try: cs[name] += int(n)
                except ValueError: pass
    print(f"| {k[0]} | {k[1]} | {len(g)} | {len(w)} | {med([r['wipeDay'] for r in w])} | {', '.join(f'{v} {a}' for a, v in sorted(cs.items(), key=lambda x: -x[1]))} |")

if dump: json.dump(out, open(dump, 'w'), indent=1)
