#!/usr/bin/env python3
"""Before / after tables for docs/review/HAMLET_HAZARD.md from two sets of scripts/reviewSim.test.ts rows (same game indices).

  python3 scripts/hamletHazardCompare.py before.jsonl[.gz] after.jsonl[.gz]

Alive at year N = no wipe before day 365*N after the first hit. Paired = the same game index, so a row says how many of the 30 worlds
went from dead to alive or the other way (outcomes diverge after the first changed draw, so the paired counts are descriptive, not a test).
"""
import json, sys, gzip, math, collections

def load(p):
    op = gzip.open if p.endswith('.gz') else open
    return {r['j']: r for r in (json.loads(l) for l in op(p, 'rt') if l.strip())}

b, a = load(sys.argv[1]), load(sys.argv[2])
js = sorted(set(b) & set(a))

def alive(r, y):
    w = r.get('wipeDay')
    return not (w is not None and w < 365 * y)

def se(k, n): p = k / n; return 100 * math.sqrt(p * (1 - p) / n)

print(f'n = {len(js)} games (same indices)\n')
print('| measure | ' + ' | '.join(f'y{y}' for y in (1, 3, 5, 10, 15, 20)) + ' |')
print('|---|' + '---|' * 6)
for name, rs in (('before', b), ('after', a)):
    cells = []
    for y in (1, 3, 5, 10, 15, 20):
        k = sum(alive(rs[j], y) for j in js); cells.append(f'{100*k/len(js):.0f} ± {se(k, len(js)):.0f} ({k})')
    print(f'| alive, {name} | ' + ' | '.join(cells) + ' |')
for y in (3, 10, 20):
    up = sum(1 for j in js if alive(a[j], y) and not alive(b[j], y)); dn = sum(1 for j in js if alive(b[j], y) and not alive(a[j], y))
    print(f'\npaired at y{y}: {up} dead to alive, {dn} alive to dead')

def reach(rs, st): return sum(1 for j in js if rs[j].get('maxStage') in ([st] if st == 'hamlet' else [st, 'hamlet']))
print('\n| measure | before | after |\n|---|---|---|')
print(f"| reached Compound or higher | {reach(b,'compound')} | {reach(a,'compound')} |")
print(f"| reached Hamlet | {reach(b,'hamlet')} | {reach(a,'hamlet')} |")
print(f"| Established counted | {sum(1 for j in js if b[j].get('established') is not None)} | {sum(1 for j in js if a[j].get('established') is not None)} |")
print(f"| Founded counted | {sum(1 for j in js if b[j].get('founded') is not None)} | {sum(1 for j in js if a[j].get('founded') is not None)} |")
print(f"| wiped by the horizon | {sum(1 for j in js if b[j].get('wipeDay') is not None)} | {sum(1 for j in js if a[j].get('wipeDay') is not None)} |")
print(f"| raids at the gate | {sum(b[j]['raids'] for j in js)} | {sum(a[j]['raids'] for j in js)} |")
print(f"| home dead at the gate (battle death events) | {sum(b[j]['gateDeaths'] for j in js)} | {sum(a[j]['gateDeaths'] for j in js)} |")
def causes(rs):
    c = collections.Counter()
    for j in js:
        if rs[j].get('wipeDay') is None: continue
        for part in (rs[j].get('causes') or '').split(', '):
            if part.strip():
                n, _, k = part.partition(' ')
                if n.isdigit(): c[k] += int(n)
    return c
cb, ca = causes(b), causes(a)
print('\nDeaths in wiped games:'); print('  before:', ', '.join(f'{v} {k}' for k, v in cb.most_common())); print('  after: ', ', '.join(f'{v} {k}' for k, v in ca.most_common()))
