#!/usr/bin/env python3
"""Aggregates the 2026-12-03 sim re-evaluation (docs/review/SIM_REEVAL.md): soak, one-year balance vs baseline, fixed-harness long games, and the
y5 to y10 re-derivation for the expert-bot data.

  python3 -I scripts/simReevalAnalyze.py DIR OUT.json
DIR holds bal_*.jsonl (balance.test.ts, BALANCE_IDS = the baseline's competent-bot indices), long_*.jsonl (reviewSim.test.ts),
soak_*.jsonl (soak.test.ts). The baseline is docs/review/raw_balance.jsonl.gz; the expert-bot raw data is docs/review/expert_bot_data/.
Standard errors are binomial sqrt(p(1-p)/n); a difference of two independent cells has SE sqrt(se1^2+se2^2); the paired difference (same game index
in both runs) uses the discordant counts.
"""
import json, glob, gzip, sys, math, os, collections, statistics as st

d, out = sys.argv[1], sys.argv[2]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
def load(p):
    r = []
    for f in sorted(glob.glob(p)):
        for l in open(f):
            if l.strip(): r.append(json.loads(l))
    return r
def loadgz(p):
    return [json.loads(l) for l in gzip.open(p, 'rt') if l.strip()]
def se(p, n): return math.sqrt(p * (1 - p) / n) if n else 0.0
def pct(x, n): return round(100 * x / n, 1) if n else None
def med(a):
    a = [x for x in a if x is not None]
    return round(st.median(a), 1) if a else None
COMP = ('average', 'careful', 'walled')
res = {}

# ---------------- 1. one-year balance, same indices as the baseline
new = load(f'{d}/bal_*.jsonl')
base_all = loadgz(os.path.join(ROOT, 'docs/review/raw_balance.jsonl.gz'))
ids = {g['i'] for g in new}
base = [g for g in base_all if g['style'] in COMP and g['i'] in ids]
newd = {g['i']: g for g in new}; based = {g['i']: g for g in base}
res['balance_n'] = dict(new_games=len(new), baseline_games=len(base), same_indices=len(ids & set(based)), new_unique=len(newd))
def hit(g): return g['endDay'] > 0
def cell(gs):
    n = len(gs); w = sum(1 for g in gs if g['ending'] == 'wipe'); p = w / n if n else 0
    lost = sum(g['total'] - g['alive'] for g in gs); tot = sum(g['total'] for g in gs)
    firsts = [g['firstRaid']['day'] for g in gs if g['firstRaid']]
    return dict(n=n, wipes=w, wipe_pct=pct(w, n), se=round(100 * se(p, n), 1), lost_pct=pct(lost, tot), wipe_day_med=med([g['endDay'] for g in gs if g['ending'] == 'wipe']),
                raided_pct=pct(len(firsts), n), first_raid_med=med(firsts), hungry_mean=round(st.mean([g['hungry'] for g in gs]), 1) if gs else None,
                food_at_hit_med=med([g['foodAt'].get('d0') for g in gs if g['foodAt'].get('d0') is not None]), cash_h365_med=med([g['cash'].get('h365') for g in gs if g['cash'].get('h365') is not None]))
def paired(ids_):
    a = b = c = dd = 0  # wipe in both, wipe only new, wipe only base, neither
    for i in ids_:
        x, y = newd[i]['ending'] == 'wipe', based[i]['ending'] == 'wipe'
        if x and y: a += 1
        elif x: b += 1
        elif y: c += 1
        else: dd += 1
    n = a + b + c + dd
    diff = (b - c) / n if n else 0
    var = ((b + c) - (b - c) ** 2 / n) / n ** 2 if n else 0
    return dict(n=n, both=a, new_only=b, base_only=c, neither=dd, delta_pct=round(100 * diff, 1), se=round(100 * math.sqrt(max(var, 0)), 1))
rows = []
for df in ('cozy', 'standard', 'hardcore'):
    for sy in COMP + ('ALL competent',):
        sel = lambda g: g['diff'] == df and (sy == 'ALL competent' or g['style'] == sy)
        gn = [g for g in new if sel(g) and hit(g)]; gb = [g for g in base if sel(g) and hit(g)]
        cn, cb = cell(gn), cell(gb)
        both = sorted({g['i'] for g in gn} & {g['i'] for g in gb})
        row = dict(diff=df, style=sy, new=cn, base=cb, delta_pct=round(cn['wipe_pct'] - cb['wipe_pct'], 1) if cn['n'] and cb['n'] else None,
                   delta_se=round(math.sqrt(cn['se'] ** 2 + cb['se'] ** 2), 1), paired=paired(both))
        rows.append(row)
res['balance_cells'] = rows
res['balance_hit_filter'] = dict(new_hit=sum(1 for g in new if hit(g)), new_total=len(new), base_hit=sum(1 for g in base if hit(g)), base_total=len(base))
# diffs of the world: did the disaster timing move? (hitAt must be identical for the same index)
res['hitAt_changed'] = sum(1 for i in ids & set(based) if newd[i]['hitAt'] != based[i]['hitAt'])
# by cause and by lifestyle for standard+hardcore
def causes(gs):
    c = collections.Counter()
    for g in gs:
        for part in (g['causes'] or '').split(', '):
            if part and part.split(' ', 1)[0].isdigit(): c[part.split(' ', 1)[1]] += int(part.split(' ', 1)[0])
    return dict(c.most_common())
res['balance_causes'] = {name: {df: causes([g for g in gs if g['diff'] == df and hit(g)]) for df in ('cozy', 'standard', 'hardcore')} for name, gs in (('new', new), ('base', base))}
res['balance_lifestyle'] = {name: {lf: cell([g for g in gs if g['life'] == lf and g['diff'] != 'cozy' and hit(g)]) for lf in ('fulltime', 'independent', 'weekend')} for name, gs in (('new', new), ('base', base))}
def stance(gs):
    c = collections.Counter(); dead = []
    for g in gs:
        for w in g['waves']: c[w['result']] += 1; dead.append(w['homeDead'])
    n = sum(c.values()); return dict(waves=n, hide_pct=pct(c['hide'], n), results=dict(c), home_dead_per_wave=round(st.mean(dead), 2) if dead else None)
res['balance_waves'] = {name: {df: stance([g for g in gs if g['diff'] == df and hit(g)]) for df in ('cozy', 'standard', 'hardcore')} for name, gs in (('new', new), ('base', base))}
res['balance_card_bugs'] = dict(new=sum(len(g.get('cardBugs') or []) for g in new), base=sum(len(g.get('cardBugs') or []) for g in base),
                                examples=sorted({b[:140] for g in new for b in (g.get('cardBugs') or [])})[:8])
res['balance_ms_median'] = dict(new=med([g['ms'] for g in new]), base=med([g['ms'] for g in base]))
res['balance_pace'] = {name: dict(nothing_to_do_med=med([g['nothingToDo'] for g in gs]), quiet_med=med([g['quiet'] for g in gs]), home_day_med=med([g['homeDay'] for g in gs])) for name, gs in (('new', new), ('base', base))}

# ---------------- 2. long games, fixed harness
L = load(f'{d}/long_*.jsonl')
LE = [g for g in L if g.get('err')]
Lg = [g for g in L if not g.get('err')]
def alive_at(g, y):
    """alive y years after the first hit: a wipe before 365*y is dead; a non-wipe game that ran to its horizon (within 60 days) is alive at every year up to it."""
    w = g['wipeDay']
    if w is not None and w < 365 * y: return False
    if w is None and g['daysPlayed'] >= 365 * g['years'] - 60 and y <= g['years']: return True
    if w is None and g['daysPlayed'] < 365 * y - 60: return None
    return True
lt = []
for df in ('cozy', 'standard'):
    gs = [g for g in Lg if g['diff'] == df]
    row = dict(diff=df, n=len(gs), errors=sum(1 for g in LE if g['diff'] == df))
    for y in (1, 3, 5, 10):
        v = [alive_at(g, y) for g in gs]; v = [x for x in v if x is not None]
        row[f'y{y}'] = dict(alive=sum(v), n=len(v), pct=pct(sum(v), len(v)), se=round(100 * se(sum(v) / len(v), len(v)), 1) if v else None)
    row['truncated_non_wipe'] = sum(1 for g in gs if g['wipeDay'] is None and g['daysPlayed'] < 365 * g['years'] - 60)
    wd = [g['wipeDay'] / 365 for g in gs if g['wipeDay'] is not None]
    row['wipes'] = len(wd); row['wipe_year_med'] = med(wd)
    row['wipe_year_hist'] = dict(collections.Counter(min(9, int(x)) for x in wd))
    est = sum(1 for g in gs if g['established'] is not None); fnd = sum(1 for g in gs if g['founded'] is not None)
    row['established'] = dict(n=est, pct=pct(est, len(gs)), se=round(100 * se(est / len(gs), len(gs)), 1) if gs else None); row['founded'] = fnd
    row['established_year_since_hit_med'] = med([g['established'] for g in gs if g['established'] is not None])
    row['max_stage'] = dict(collections.Counter(g['maxStage'] for g in gs))
    row['peak_pop_med'] = med([g['peakPop'] for g in gs])
    row['stance'] = dict(collections.Counter())
    sc = collections.Counter()
    for g in gs:
        for a, b in (g.get('stanceCount') or {}).items():
            if a.startswith('wave:'): sc[a[5:]] += b
    row['wave_stance'] = dict(sc)
    c = collections.Counter()
    for g in gs:
        for part in (g['causes'] or '').split(', '):
            if part and part.split(' ', 1)[0].isdigit(): c[part.split(' ', 1)[1]] += int(part.split(' ', 1)[0])
    row['causes'] = dict(c.most_common())
    row['cash_end_med'] = med([g['endMoney'] for g in gs if g['wipeDay'] is None])
    row['gov_meetings_games'] = sum(1 for g in gs if g['cardLog']['govAired'] > 0)
    row['alive_end_med'] = med([g['alive'] for g in gs if g['wipeDay'] is None])
    row['ms_per_game_med'] = med([g['ms'] for g in gs])
    row['raids_per_game_mean'] = round(st.mean([g['raids'] for g in gs]), 1) if gs else None
    row['card_bugs'] = sum(len(g.get('cardBugs') or []) for g in gs)
    # wipes after a second era: wipeDay > the first era close (about 400 days)
    row['wipes_after_day_400'] = sum(1 for g in gs if g['wipeDay'] is not None and g['wipeDay'] > 400)
    lt.append(row)
res['long'] = dict(cells=lt, n=len(L), errors=[dict(j=g['j'], err=g['err'][:200]) for g in LE])
# yearly checkpoints present for survivors? (the old harness stopped writing them after about 400 days)
res['long_checkpoint_check'] = dict(
    survivor_games=sum(1 for g in Lg if g['wipeDay'] is None),
    with_yearly_through_9=sum(1 for g in Lg if g['wipeDay'] is None and any(r['y'] >= 9 for r in g['yearly'])),
    wipes_with_yearly_past_year1=sum(1 for g in Lg if g['wipeDay'] is not None and g['wipeDay'] > 730 and any(r['y'] >= 2 for r in g['yearly'])),
    wipes_after_year2=sum(1 for g in Lg if g['wipeDay'] is not None and g['wipeDay'] > 730))
# yearly alive trajectory for games that were alive
traj = {}
for df in ('cozy', 'standard'):
    ys = collections.defaultdict(list)
    for g in Lg:
        if g['diff'] == df:
            for r in g['yearly']: ys[r['y']].append(r)
    traj[df] = {str(y): dict(n=len(v), alive_mean=round(st.mean(r['alive'] for r in v), 2), cash_med=med([r['cash'] for r in v]), food_med=med([r['food'] for r in v]), pop_mean=round(st.mean(r['pop'] for r in v), 1)) for y, v in sorted(ys.items())}
res['long_yearly_means'] = traj

# ---------------- 3. soak
S = load(f'{d}/soak_*.jsonl')
fails = collections.Counter(); bykind = collections.Counter()
for r in S:
    for f in r['failures']: fails[f['code']] += f['count']
    bykind[r['spec']['kind']] += 1
res['soak'] = dict(games=len(S), kinds=len(bykind), checks=sum(r['checks'] for r in S), round_trips=sum(r['roundTrips'] for r in S), games_with_failures=sum(1 for r in S if r['failures']),
                   failure_codes=dict(fails), errors=[dict(kind=r['spec']['kind'], j=r['spec']['j'], error=r['error'][:200]) for r in S if r['error']],
                   endings=dict(collections.Counter(r['ending'] for r in S)), years=sorted({r['spec']['years'] for r in S}),
                   failure_examples=[dict(kind=r['spec']['kind'], j=r['spec']['j'], f=r['failures'][:3]) for r in S if r['failures']][:10],
                   ms_median=med([r['ms'] for r in S]), nondeterministic=sum(1 for r in S if r['deterministic'] is False))

# ---------------- 4. y5 -> y10 in the expert-bot data (old analyzer vs fixed)
eb = {}
for b in ('careful', 'expert', 'walled'):
    rows_ = loadgz(os.path.join(ROOT, f'docs/review/expert_bot_data/raw_{b}.jsonl.gz'))
    for df in ('standard', 'hardcore'):
        gs = [g for g in rows_ if g['diff'] == df and not g.get('err')]
        def old(g, y):
            w = g.get('wipeDay')
            if w is not None and w < 365 * y: return False
            if g['daysPlayed'] < 365 * y - 2 and w is None: return None
            return True
        def fix(g, y):
            w = g.get('wipeDay')
            if w is not None and w < 365 * y: return False
            if w is None and g['daysPlayed'] >= 365 * g['years'] - 60 and y <= g['years']: return True
            if w is None and g['daysPlayed'] < 365 * y - 60: return None
            return True
        cellr = dict(n=len(gs))
        for y in (1, 3, 5, 10):
            vo = [old(g, y) for g in gs]; vf = [fix(g, y) for g in gs]
            ko = [x for x in vo if x is not None]; kf = [x for x in vf if x is not None]
            cellr[f'y{y}'] = dict(old=f'{sum(ko)}/{len(ko)}', old_pct=pct(sum(ko), len(ko)), fixed=f'{sum(kf)}/{len(kf)}', fixed_pct=pct(sum(kf), len(kf)), fixed_se=round(100 * se(sum(kf) / len(kf), len(kf)), 1) if kf else None)
        cellr['survivors'] = sum(1 for g in gs if g['wipeDay'] is None)
        cellr['survivors_short_of_3648'] = sum(1 for g in gs if g['wipeDay'] is None and g['daysPlayed'] < 3648)
        cellr['survivor_days_played_min_max'] = [min([g['daysPlayed'] for g in gs if g['wipeDay'] is None] or [0]), max([g['daysPlayed'] for g in gs if g['wipeDay'] is None] or [0])]
        eb[f'{df}/{b}'] = cellr
res['expert_y10_rederived'] = eb
json.dump(res, open(out, 'w'), indent=1, default=str)
print(json.dumps({k: res[k] for k in ('balance_n', 'balance_hit_filter', 'hitAt_changed', 'soak', 'long_checkpoint_check')}, indent=1, default=str))
