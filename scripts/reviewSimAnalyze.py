#!/usr/bin/env python3
"""Aggregates review-sim JSONL outputs into docs/review/sim_data.json (see docs/review/SIM_FINDINGS.md). Usage: reviewSimAnalyze.py DIR OUT"""
import json, glob, sys, math, statistics as st, collections
d, out = sys.argv[1], sys.argv[2]
def load(p):
    r = []
    for f in sorted(glob.glob(p)):
        for l in open(f):
            if l.strip(): r.append(json.loads(l))
    return r
def se(p, n): return math.sqrt(p*(1-p)/n) if n else 0
def pct(x, n): return round(100*x/n, 1) if n else None
def med(a): return round(st.median(a), 1) if a else None
def q(a, f):
    if not a: return None
    a = sorted(a); return round(a[min(len(a)-1, int(f*len(a)))], 1)
BALL = load(f'{d}/b?.jsonl'); B = [g for g in BALL if g['endDay']>0]  # only games where the disaster arrived inside the window
L = load(f'{d}/long*.jsonl')
res = {'n_balance_all': len(BALL), 'n_balance_hit': len(B), 'n_long': len(L)}
# ---- balance (1 year after the hit)
cells = collections.defaultdict(list)
for g in B: cells[(g['diff'], g['style'])].append(g)
tab = []
for (df, sy), gs in sorted(cells.items()):
    n = len(gs); real = [g for g in gs if g['hitAt'] and g['endDay'] > 0]  # games where the disaster arrived
    wipe = sum(1 for g in gs if g['ending'] == 'wipe'); p = wipe/n
    lost = sum(g['total']-g['alive'] for g in gs); tot = sum(g['total'] for g in gs)
    causes = collections.Counter()
    for g in gs:
        for part in (g['causes'] or '').split(', '):
            if part and part.split(' ',1)[0].isdigit(): causes[part.split(' ',1)[1]] += int(part.split(' ',1)[0])
    firsts = [g['firstRaid']['day'] for g in gs if g['firstRaid']]
    tab.append(dict(diff=df, style=sy, n=n, wipe_pct=pct(wipe, n), wipe_se=round(100*se(p, n), 1), people_lost_pct=pct(lost, tot),
        wipe_day_med=med([g['endDay'] for g in gs if g['ending']=='wipe']), causes=dict(causes), raided_pct=pct(len(firsts), n), first_raid_day_med=med(firsts),
        cash_h365_med=med([g['cash'].get('h365') for g in gs if g['cash'].get('h365') is not None]), cash_h0_med=med([g['cash'].get('h0') for g in gs if g['cash'].get('h0') is not None]),
        food_at_hit_med=med([g['foodAt'].get('d0') for g in gs if g['foodAt'].get('d0') is not None]), food_min_med=med([g['foodMin'] for g in gs if g['foodMin']>=0]),
        hungry_days_mean=round(st.mean([g['hungry'] for g in gs]), 1), ms_med=med([g['ms'] for g in gs]), card_bugs=sum(len(g.get('cardBugs') or []) for g in gs),
        nothing_to_do_med=med([g['nothingToDo'] for g in gs]), quiet_med=med([g['quiet'] for g in gs])))
res['balance_cells'] = tab
# by difficulty (competent styles) and by region
def agg(gs):
    n = len(gs); w = sum(1 for g in gs if g['ending']=='wipe'); p = w/n if n else 0
    return dict(n=n, wipe_pct=pct(w, n), se=round(100*se(p, n), 1), lost_pct=pct(sum(g['total']-g['alive'] for g in gs), sum(g['total'] for g in gs)))
res['by_diff_competent'] = {df: agg([g for g in B if g['diff']==df and g['style'] in ('average','careful','walled')]) for df in ('cozy','standard','hardcore')}
res['by_region'] = {}
for rg in sorted({g['region'] for g in B}):
    res['by_region'][rg] = {df: agg([g for g in B if g['region']==rg and g['diff']==df and g['style'] in ('average','careful','walled')] or [dict(ending='x', total=0, alive=0)]) for df in ('standard','hardcore')}
res['by_disaster'] = {k: agg([g for g in B if g['kind']==k and g['diff']!='cozy' and g['style'] in ('average','careful','walled')]) for k in sorted({g['kind'] for g in B})}
res['by_lifestyle'] = {k: agg([g for g in B if g['life']==k and g['diff']!='cozy' and g['style'] in ('average','careful','walled')]) for k in ('fulltime','independent','weekend')}
# raids by wave and result
rc = collections.defaultdict(collections.Counter); rd = collections.defaultdict(list)
for g in B:
    for w in g['waves']:
        key = (g['diff'], g['style']); rc[g['diff']][w['result']] += 1; rd[g['diff']].append(w['homeDead'])
res['raid_results_by_diff'] = {k: dict(v) for k, v in rc.items()}
res['hide_share_of_waves_pct'] = {df: pct(rc[df]['hide'], sum(rc[df].values())) for df in rc}
res['deaths_per_raid_by_diff'] = {k: round(st.mean(v), 2) for k, v in rd.items() if v}
# wave index outcome
wv = collections.defaultdict(lambda: collections.Counter())
for g in B:
    for w in g['waves']: wv[min(w['n'], 8)][w['result']] += 1
res['raid_results_by_wave'] = {str(k): dict(v) for k, v in sorted(wv.items())}
# household size
hs = collections.defaultdict(lambda: [0, 0])
for g in B:
    if g['diff'] != 'cozy': hs[g['alive']][0] += 1; hs[g['alive']][1] += (g['ending']=='wipe')
res['wipe_by_end_alive_standard_hardcore'] = {str(k): v for k, v in sorted(hs.items())}
s0 = collections.defaultdict(lambda: [0, 0])
for g in B:
    if g['diff'] != 'cozy': s0[g['size0']][0] += 1; s0[g['size0']][1] += (g['ending']=='wipe')
res['wipe_by_start_size_standard_hardcore'] = {str(k): v for k, v in sorted(s0.items())}
# cash trajectory (all games alive at checkpoints)
traj = {}
for df in ('cozy','standard','hardcore'):
    traj[df] = {k: med([g['cash'][k] for g in B if g['diff']==df and k in g['cash'] and g['ending']!='wipe']) for k in ('d0','d30','d90','d180','d365','h0','h90','h180','h365')}
res['cash_trajectory_median_alive'] = traj
res['idle_cash'] = {df: dict(h365_over_250k_pct=pct(sum(1 for g in B if g['diff']==df and g['ending']!='wipe' and g['cash'].get('h365',0)>250000), max(1, sum(1 for g in B if g['diff']==df and g['ending']!='wipe')))) for df in ('cozy','standard','hardcore')}
res['stuck_or_bug'] = dict(games_with_card_bug=sum(1 for g in B if g.get('cardBugs')), examples=sorted({b[:140] for g in B for b in (g.get('cardBugs') or [])})[:10])
res['ms_per_game_year'] = dict(median=med([g['ms'] for g in B]), p90=q([g['ms'] for g in B], .9))
res['ended_before_hit_pct'] = pct(len(BALL)-len(B), len(BALL))
# ---- long
if L:
    lc = collections.defaultdict(list)
    for g in L: lc[(g['diff'], g['style'])].append(g)
    ltab = []
    def alive_at(g, y):
        for r in g['yearly']:
            if r['y']==y: return r['alive']
        return None
    def reached(g, y): return g['daysPlayed'] >= 365*y or g['ending']!='wipe'
    for (df, sy), gs in sorted(lc.items()):
        row = dict(diff=df, style=sy, n=len(gs))
        for y in (1,3,5,10,20):
            elig = [g for g in gs if g['years'] >= y]
            if not elig: continue
            surv = sum(1 for g in elig if g['ending']!='wipe' or g['daysPlayed'] >= 365*y)
            row[f'surv_y{y}'] = dict(n=len(elig), pct=pct(surv, len(elig)), se=round(100*se(surv/len(elig), len(elig)), 1))
        row['wipe_year_med'] = med([g['daysPlayed']/365 for g in gs if g['ending']=='wipe'])
        row['founded_pct'] = pct(sum(1 for g in gs if g['founded'] is not None), len(gs)); row['established_pct'] = pct(sum(1 for g in gs if g['established'] is not None), len(gs))
        row['max_stage'] = dict(collections.Counter(g['maxStage'] for g in gs))
        row['gates_per_year_med'] = med([g['gates']/max(0.5, g['daysPlayed']/365) for g in gs])
        row['cash_end_med'] = med([g['endMoney'] for g in gs if g['endMoney'] is not None]); row['sold_per_year_med'] = med([g['sold']/max(0.5, g['daysPlayed']/365) for g in gs])
        row['ms_per_year_med'] = med([g['ms']/max(0.5, g['daysPlayed']/365) for g in gs])
        ltab.append(row)
    res['long_cells'] = ltab
    cause = collections.Counter()
    for g in L:
        for part in (g['causes'] or '').split(', '):
            if part and part.split(' ',1)[0].isdigit(): cause[part.split(' ',1)[1]] += int(part.split(' ',1)[0])
    res['long_causes'] = dict(cause)
    res['long_wipe_years'] = sorted(round(g['daysPlayed']/365, 2) for g in L if g['ending']=='wipe')
    # stage threat: raids by stage
    sg = collections.defaultdict(lambda: dict(n=0, dead=0, res=collections.Counter(), size=[]))
    for g in L:
        for w in g['wallAtRaid']:
            x = sg[w['stage']]; x['n'] += 1; x['dead'] += w['dead']; x['res'][w['result']] += 1; x['size'].append(w['size'])
    res['raids_by_stage'] = {k: dict(n=v['n'], dead_per_raid=round(v['dead']/v['n'], 2), results=dict(v['res']), crew_size_med=med(v['size'])) for k, v in sg.items()}
    wl = collections.defaultdict(lambda: dict(n=0, dead=0, res=collections.Counter(), food=[]))
    for g in [x for x in L if x['j']>=1000]:
        for w in g.get('wallAtRaid', []):
            x = wl[w['wall']]; x['n'] += 1; x['dead'] += w['dead']; x['res'][w['result']] += 1; x['food'].append(w['food'])
    res['raids_by_wall_long'] = {k: dict(n=v['n'], dead_per_raid=round(v['dead']/v['n'], 2), results=dict(v['res']), food_days_at_hit_med=med(v['food'])) for k, v in wl.items()}
    sd = collections.Counter()
    for g in L:
        for k, v in g['stageDays'].items(): sd[k] += v
    res['stage_years'] = {k: round(v/365, 1) for k, v in sd.items()}
    # cards per year, governance
    cy = lambda g: max(0.5, g['daysPlayed']/365)
    res['cards_per_year'] = dict(gate_cards_med=med([g['gates']/cy(g) for g in L]), weekly_asks_med=med([(g['cardLog']['week']+g['cardLog']['lapsed'])/cy(g) for g in L]),
        famine_med=med([g['cardLog']['famine']/cy(g) for g in L]), small_med=med([g['cardLog']['small']/cy(g) for g in L]), seasonal_med=med([g['cardLog']['seasonal']/cy(g) for g in L]), chain_med=med([g['cardLog']['chainSeen']/cy(g) for g in L]))
    res['governance'] = dict(games=len(L), with_meeting=sum(1 for g in L if g['cardLog']['govAired']>0), with_forms=sum(1 for g in L if g['cardLog']['govForms']>0), tension_max_med=med([g['cardLog']['govTensionMax'] for g in L]), tension_max_p90=q([g['cardLog']['govTensionMax'] for g in L], .9),
        restless_max_med=med([g['cardLog']['govRestlessMax'] for g in L]), split_days_total=sum(g['cardLog']['govSplitDays'] for g in L), departed_total=sum(r['left'] for g in L for r in g['yearly'][-1:]))
    res['economy'] = dict(sold_total=sum(g['sold'] for g in L), sold_per_year_med=med([g['sold']/cy(g) for g in L]), routes_dropped_total=sum(g['dropped'] for g in L), games_with_sales_pct=pct(sum(1 for g in L if g['sold']>0), len(L)))
    res['long_errors'] = [dict(j=g['j'], err=g['err'][:200]) for g in L if g.get('err')]
    res['long_card_bugs'] = sorted({b[:140] for g in L for b in (g.get('cardBugs') or [])})[:15]
    # cash / idle
    res['long_idle_cash'] = dict(over_250k_end_pct=pct(sum(1 for g in L if g['ending']!='wipe' and (g['endMoney'] or 0)>250000), max(1, sum(1 for g in L if g['ending']!='wipe'))))
    res['long_yearly_means'] = {}
    for df in ('cozy','standard','hardcore'):
        ys = collections.defaultdict(list)
        for g in L:
            if g['diff']==df:
                for r in g['yearly']: ys[r['y']].append(r)
        res['long_yearly_means'][df] = {str(y): dict(n=len(v), cash_med=med([r['cash'] for r in v]), alive_mean=round(st.mean(r['alive'] for r in v), 2), food_med=med([r['food'] for r in v]), pop_mean=round(st.mean(r['pop'] for r in v), 1)) for y, v in sorted(ys.items())}

if L:
    def survd(g, y): return g['ending']!='wipe' or g['daysPlayed'] >= 365*y
    s12 = [g for g in L if g['years']>=20 and survd(g,12)]; s20 = [g for g in L if g['years']>=20 and survd(g,20)]
    res['goals'] = dict(games_20y=sum(1 for g in L if g['years']>=20), alive_at_12=len(s12), established_among_alive12=sum(1 for g in s12 if g['established'] is not None), alive_at_20=len(s20), founded_among_alive20=sum(1 for g in s20 if g['founded'] is not None),
        established_all_10y_games_pct=pct(sum(1 for g in L if g['years']==10 and g['established'] is not None), sum(1 for g in L if g['years']==10)),
        established_year_med=med([g['established'] for g in L if g['established'] is not None]), founded_year_med=med([g['founded'] for g in L if g['founded'] is not None]))
    rr = {}
    for rg in sorted({g['region'] for g in L}):
        gs = [g for g in L if g['region']==rg and g['diff']!='cozy' and g['style']!='careless']
        rr[rg] = dict(n=len(gs), surv_y3_pct=pct(sum(1 for g in gs if survd(g,3)), len(gs)), surv_y10_pct=pct(sum(1 for g in gs if survd(g,10)), len(gs)))
    res['long_by_region_noncozy_competent'] = rr
    res['long_by_diff'] = {df: {y: pct(sum(1 for g in L if g['diff']==df and g['years']>=y and survd(g,y)), sum(1 for g in L if g['diff']==df and g['years']>=y)) for y in (1,3,5,10)} for df in ('cozy','standard','hardcore')}
    res['sim_cost'] = dict(ms_per_game_year_median=med([g['ms']/max(0.5, g['daysPlayed']/365) for g in L]), ms_per_game_year_p90=q([g['ms']/max(0.5, g['daysPlayed']/365) for g in L], .9), total_game_years=round(sum(g['daysPlayed'] for g in L)/365), total_s=round(sum(g['ms'] for g in L)/1000))
    # decision load per year for survivors vs all
    res['hunger'] = dict(hungry_days_per_year_med=med([g['hungry']/max(0.5,g['daysPlayed']/365) for g in L]), hunger_deaths=cause.get('hunger'), famine_cards_per_game_med=med([g['cardLog']['famine'] for g in L]), levers_taken_total=sum(g['cardLog']['levers'] for g in L), famine_seen_total=sum(g['cardLog']['famine'] for g in L))
    res['hunger_by_style'] = {sy: dict(hungry_days_per_year_med=med([g['hungry']/max(0.5,g['daysPlayed']/365) for g in L if g['style']==sy]), hunger_death_share=None) for sy in ('careless','average','careful','walled')}
import os
if os.path.exists(f'{d}/raid.json'):
    rj = json.load(open(f'{d}/raid.json')); rt = {}
    for k, v in rj.items():
        df, site, crew = [x.strip() for x in k.split('|')]; n = sum(v[x] for x in ('repelled','fled','breached','overrun'))
        rt.setdefault(df, {}).setdefault(site, {})[crew] = dict(held_pct=pct(v['repelled']+v['fled'], n), breached_pct=pct(v['breached'], n), overrun_pct=pct(v['overrun'], n), home_dead_per_raid=round(v['homeDead']/n, 2), n=n)
    res['raid_matrix_synthetic'] = rt
if glob.glob(f'{d}/soak?.jsonl'):
    R = load(f'{d}/soak?.jsonl'); fc = collections.Counter()
    for r in R:
        for f in r['failures']: fc[f['code']] += f['count']
    res['soak'] = dict(games=len(R), kinds=len({r['spec']['kind'] for r in R}), invariant_checks=sum(r['checks'] for r in R), errors=sum(1 for r in R if r['error']), failures=dict(fc), wipes=sum(1 for r in R if r['ending']=='wipe'), ms_median=med([r['ms'] for r in R]), years=5)
json.dump(res, open(out, 'w'), indent=1, default=str)
print(json.dumps({k: v for k, v in res.items() if k in ('n_balance_all','n_balance_hit','n_long','by_diff_competent')}, indent=1))
