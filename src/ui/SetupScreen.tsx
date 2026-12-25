import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useGameStore } from '../store/gameStore';
import { useWorldStore } from '../store/worldStore';
import { newGame, NEW_GAME_START } from '../sim/state';
import { kinPool, kinTitle, ROLE_NAME, retirementIncome } from '../sim/kin';
import { CONDITION } from '../sim/body';
import { fullName, HOUSEHOLD_NAME, JOB_POOL, jobDef, randomJobId, variedFamily } from '../sim/family';
import { FUNDS_RANGE, startFunds } from '../sim/startFunds';
import { BELT_UPKEEP, equityNet, mortgagePayment, rentFor, townHouseFor, townTaxHalf, townUpkeep, type TownPlan } from '../sim/weekender';
import { difficultySummary } from '../sim/difficulty';
import { BLURB } from '../sim/disasterBlurbs';
import { DISASTERS, type Difficulty, type DisasterKind, type Mode, type PeaceLength } from '../sim/disaster';
import { saveGame, AUTOSAVE } from '../sim/save/saveSystem';
import { SetupBackdrop } from './setupBackdrop';
import { RICH_START, RICH_STARTS, richFunds, type RichStart } from '../sim/richStart';
import { compactUsd, richPriceLines } from '../sim/richStartCard';
import { affordable, ANY_WISH, builtFacts, LIFESTYLE, landPriceRange, listings, siteFacts, type Acres, type LandWish, type Lifestyle, type Site } from '../sim/site';
import { LotPlan, LotTerrain } from './LotTerrain';
import { PLAYABLE, REGION_IDS, REGIONS, type RegionDef, type RegionId, type StormKind } from '../sim/regions';
import { pluralize } from '../sim/words';
import { DIFFS, DIFF_MORE, MODES, PEACE } from '../sim/startModes';
import { Group } from './hud/common';
import { ARCHETYPES, ARCHETYPE_INFO, archetypeFunds, archetypeLine, archetypePlan, type Archetype } from '../sim/archetype';
import { closingCost, landCashTone, landCashWarning, startCash } from '../sim/landCash';
import { DIFFICULTY } from '../sim/difficulty';


const C = { bg: 'rgba(22,24,20,0.98)', card: 'rgba(255,255,255,0.045)', line: 'rgba(255,255,255,0.09)', gold: '#d8c9a0', dim: 'rgba(238,238,238,0.62)', good: '#a8d080', bad: '#f0a080' };
const TONE_C = { ok: C.dim, warn: '#e0b050', bad: C.bad } as const;
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const usdK = (n: number) => (n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2).replace(/0$/, '')}M` : `$${Math.round(n / 1000)}k`);
const month = (doy: number) => new Date(2027, 0, doy).toLocaleString('en-US', { month: 'short' });
const tile = (on: boolean, off = false): CSSProperties => ({
  textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', alignItems: 'stretch', padding: '12px 14px', borderRadius: 10, border: `1.5px solid ${on ? C.gold : C.line}`,
  background: on ? 'rgba(216,201,160,0.12)' : C.card, color: '#eee', cursor: off ? 'not-allowed' : 'pointer', opacity: off ? 0.45 : 1,
});
const chip = (on: boolean): CSSProperties => ({ padding: '5px 11px', borderRadius: 999, border: `1px solid ${on ? C.gold : C.line}`, background: on ? 'rgba(216,201,160,0.18)' : 'transparent', color: '#eee', cursor: 'pointer', fontSize: 12.5 });
const clamp2: CSSProperties = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' };
const moreBtn: CSSProperties = { background: 'transparent', border: 0, padding: 0, color: C.gold, cursor: 'pointer', fontSize: 12 };
const H = ({ children }: { children: ReactNode }) => <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8, color: C.dim, margin: '14px 0 8px' }}>{children}</div>;

/** A row of choices (the land filters, difficulty, peacetime). */
function Chips<T extends string | number>({ label, value, opts, set }: { label: string; value: T; opts: Array<[T, string]>; set: (v: T) => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
      <span style={{ width: 62, color: C.dim, fontSize: 12.5 }}>{label}</span>
      {opts.map(([v, l]) => <button key={String(v)} style={chip(value === v)} onClick={() => set(v)}>{l}</button>)}
    </div>
  );
}

function ListingCard({ l, on, pick, budget, seed }: { l: Site; seed: number; on: boolean; pick: () => void; budget: number }) {
  const ok = affordable(l, budget);
  return (
    <button style={{ ...tile(on, !ok), display: 'flex', flexDirection: 'column', gap: 8 }} onClick={() => ok && pick()} title={ok ? undefined : 'Over budget'}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 16, fontWeight: 700 }}>{pluralize(l.acres, 'acre')}</span>
        <span style={{ fontSize: 16, fontWeight: 700, color: ok ? C.gold : C.bad }}>{usd(l.price)}</span>
      </div>
      <div style={{ fontSize: 12, color: C.dim, marginTop: -6 }}>{l.name} · {usd(Math.round(l.price / l.acres))}/acre</div>
      <LotPlan site={l} seed={seed} />
      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 10, rowGap: 3, fontSize: 12.5 }}>
        {siteFacts(l).map(f => [
          <span key={f.label + 'l'} style={{ color: C.dim }}>{f.label}</span>,
          <span key={f.label + 'v'} style={{ color: f.tone === 'good' ? C.good : f.tone === 'bad' ? C.bad : '#eee' }}>{f.value}</span>,
        ])}
      </div>
      <LotTerrain site={l} />
      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 10, rowGap: 3, fontSize: 12.5, borderTop: `1px solid ${C.line}`, paddingTop: 6 }}>
        {builtFacts(l).map((f, k) => [
          <span key={k + 'l'} style={{ color: C.dim }}>{f.label}</span>,
          <span key={k + 'v'} style={{ color: f.tone === 'good' ? C.good : f.tone === 'bad' ? C.bad : '#eee', fontSize: f.label ? 12.5 : 12 }}>{f.value}</span>,
        ])}
      </div>
      <div style={{ fontSize: 12, color: !ok ? C.bad : TONE_C[landCashTone(budget - l.price)], borderTop: `1px solid ${C.line}`, paddingTop: 6 }}>
        {ok ? `Leaves ${usd(startCash(budget, l.price))} to build with${landCashTone(startCash(budget, l.price)) === 'ok' ? '' : ' (thin)'} after ${usd(closingCost(l.price))} closing costs` : 'Over budget'}
      </div>
    </button>
  );
}

const STEPS = ['Region', 'Land', 'Family & play'] as const;

const STORM_NAME: Record<StormKind, string> = {
  blizzard: 'blizzards', tornado: 'tornadoes', derecho: 'derechos', hail: 'hail', heat_wave: 'heat', flood: 'floods', lightning_fire: 'wildfire',
  ice_storm: 'ice storms', hurricane_remnants: 'hurricane remnants', flash_flood: 'flash floods', windstorm: 'windstorms',
};
/** The region's three likeliest storms over a year (chance a day × the length of its season). */
function stormList(r: RegionDef): string {
  const len: Partial<Record<StormKind, number>> = { blizzard: 105, ice_storm: 90, windstorm: 125, tornado: 110, derecho: 110, hail: 100, heat_wave: 60, flood: 110, lightning_fire: 80, hurricane_remnants: 70, flash_flood: 75 };
  return (Object.entries(r.storms) as Array<[StormKind, number]>).sort((a, b) => b[1] * (len[b[0]] ?? 90) - a[1] * (len[a[0]] ?? 90)).slice(0, 3).map(([k]) => STORM_NAME[k]).join(', ');
}

/** The setup body: scrolls, and shows a fade with "Scroll for more" at the foot while something is below the fold (the fourth row of regions sat cut off with no cue). */
function ScrollBody({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [more, setMore] = useState(false);
  const check = () => { const e = ref.current; if (e) setMore(e.scrollHeight - e.scrollTop - e.clientHeight > 12); };
  useEffect(() => { check(); const e = ref.current; if (!e) return; const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null; ro?.observe(e); if (e.firstElementChild) ro?.observe(e.firstElementChild); return () => ro?.disconnect(); });
  return (
    <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div ref={ref} data-testid="setup-scroll" onScroll={check} style={{ padding: '4px 24px 48px', overflowY: 'auto', flex: 1 }}>{children}</div>
      {more && <div data-testid="setup-scroll-cue" aria-hidden style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 44, pointerEvents: 'none', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 4, background: `linear-gradient(to bottom, transparent, ${C.bg} 85%)`, color: C.dim, fontSize: 12 }}>Scroll for more &#9662;</div>}
    </div>
  );
}

/** New game, in three steps: the region, the land (what you want, then the listings), the family and how it plays. */
export function SetupScreen() {
  const g = useGameStore();
  const seed = useWorldStore(s => s.seed);
  // Esc goes back to the running game when the screen was opened from the HUD (sweep QA); the first-run screen has nothing to go back to
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { const st = useGameStore.getState(); if (e.key === 'Escape' && st.setupOpen && st.setupCanClose) st.openSetup(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [step, setStep] = useState(0);
  const [region, setRegion] = useState<RegionId>('mountain_west');
  const [wish, setWish] = useState<LandWish>(ANY_WISH);
  const [batch, setBatch] = useState(0);
  const [life, setLife] = useState<Lifestyle>('fulltime');
  const [rich, setRich] = useState<RichStart | null>(null);   // an optional rich start (sim/richStart.ts): replaces the family's savings, sandbox-like
  const [townPlan, setTownPlan] = useState<TownPlan>('own');
  const [famRoll, setFamRoll] = useState(0);
  // each adult's occupation: undefined = whatever the roll gave; a pool id = chosen or shuffled
  const [picks, setPicks] = useState<Array<string | undefined>>([]);
  const [shuffles, setShuffles] = useState(0);
  const { kind: household, people: baseFamily } = variedFamily(seed, famRoll, picks);
  // extended family (sim/kin.ts): a seeded pool of relatives; the ones brought along join the household and its money
  const pool = kinPool(seed, famRoll, baseFamily);
  const [kinWith, setKinWith] = useState<string[]>([]);
  const [kinOpen, setKinOpen] = useState(true);
  const brought = pool.filter(p => kinWith.includes(p.id));
  const family = [...baseFamily, ...brought];
  const plan: TownPlan = life === 'weekend' && !rich ? townPlan : 'own';
  const [arch, setArch] = useState<Archetype | null>(null);   // the family's outlook (sim/archetype.ts): none by default; not offered on a rich start
  const archNow = rich ? undefined : arch ?? undefined;
  const funds = rich ? richFunds(rich) : archetypeFunds(startFunds(family, life, seed, famRoll, plan), archNow);
  // the skills they would start with (the tiles show them; newGame applies the same plan)
  const shown = archNow ? baseFamily.map(p => ({ ...p, skills: { ...p.skills } })) : baseFamily;
  if (archNow) for (const [id, sk, d] of archetypePlan(archNow, family).skills) { const p = shown.find(x => x.id === id); if (p) p.skills[sk] = Math.max(0, Math.min(10, p.skills[sk] + d)); }
  const town = townHouseFor(family, seed);
  const budget = funds.budget;
  const lots = listings(seed + batch * 1013, region, wish, 6, budget);
  const [lotId, setLotId] = useState<string | null>(null);
  // the family's money moves with their jobs: a land pick that no longer fits is dropped, not swapped behind your back
  const picked = lotId ? lots.find(l => l.id === lotId) : undefined;
  const lot = picked ? (affordable(picked, budget) ? picked : null) : lots.find(l => affordable(l, budget)) ?? null;
  const [mode, setMode] = useState<Mode>('surprise');
  const [kind, setKind] = useState<DisasterKind>('grid_down');
  const [invader, setInvader] = useState('');   // '' = by region; else a variant that forces the occupier
  const [peace, setPeace] = useState<Exclude<PeaceLength, 'random'>>('medium');
  const [diff, setDiff] = useState<Difficulty>('standard');
  const [diffMore, setDiffMore] = useState(false);
  const [moneyOpen, setMoneyOpen] = useState(false);
  const [kinMore, setKinMore] = useState(false);
  const cashLeft = lot ? startCash(budget, lot.price, DIFFICULTY[diff].money) : budget, cashTone = landCashTone(cashLeft), cashWarn = lot ? landCashWarning(cashLeft) : null;
  const workers = baseFamily.filter(p => !p.kid && !p.elder);
  let unlocked = false;
  try { unlocked = localStorage.getItem('cb.unlocked') === '1'; } catch { /* storage blocked */ }
  const start = () => {
    if (!lot) return;
    const game = newGame(seed, NEW_GAME_START.doy, NEW_GAME_START.year, { site: lot, lifestyle: rich ? 'independent' : life, rich: rich ?? undefined, townPlan: plan, mode, peace: mode === 'scenario' ? peace : 'random', kind: mode === 'scenario' ? kind : null, variant: mode === 'scenario' && kind === 'invasion' && invader ? invader : undefined, dayJobs: LIFESTYLE[life].jobs, difficulty: diff, grid: true, family, funds, archetype: archNow, kinAway: pool.filter(p => !kinWith.includes(p.id)), kinOpen });
    game.clock.speed = 0;   // a new game waits for the player: nothing happens until they press play
    g.load(game);
    g.setWelcome(true);
    g.openSetup(false);
    void saveGame(AUTOSAVE, game);
  };
  const setW = (w: Partial<LandWish>) => { setWish({ ...wish, ...w }); setLotId(null); };
  const R = REGIONS[region];
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(10,12,9,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 12, padding: 16 }}>
      <SetupBackdrop region={region} />
      <div style={{ position: 'relative', background: C.bg, color: '#eee', borderRadius: 14, width: 860, maxWidth: '100%', maxHeight: '100%', display: 'flex', flexDirection: 'column', fontSize: 13.5, boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>
        {/* header: title and the steps */}
        <div style={{ padding: '18px 24px 12px', borderBottom: `1px solid ${C.line}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ fontSize: 22, fontWeight: 700 }}>Compound Builder</div>
            <div style={{ display: 'flex', gap: 6 }}>
              {STEPS.map((s, i) => (
                <button key={s} onClick={() => (i < 2 || lot) && setStep(i)} style={{ ...chip(step === i), opacity: i <= step ? 1 : 0.6 }}>{i + 1}. {s}</button>
              ))}
            </div>
          </div>
          <div style={{ color: C.dim, marginTop: 2 }}>Build the place you'd want when everything falls apart. Then find out if you were right.</div>
        </div>

        {/* body */}
        <ScrollBody key={step}>   {/* (keyed by step: each step opens at its top) */}
          {step === 0 && <>
            <H>Where to look for land</H>
            <div data-testid="setup-hint-1" style={{ fontSize: 12.5, color: C.dim, marginBottom: 8 }}>Step 1 of 3. The region sets the weather, the storms and what land costs. You can buy more land nearby later.</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 10, alignItems: 'start' }}>
              {REGION_IDS.map(id => {
                const r = REGIONS[id], ok = PLAYABLE.has(id);
                const on = region === id, [lo, hi] = landPriceRange(id);
                const winter = r.cold >= 1.25 ? 'Bitter' : r.cold >= 0.9 ? 'Cold' : r.cold >= 0.5 ? 'Mild' : 'Short, mild';
                return (
                  <button key={id} data-testid={`region-${id}`} aria-pressed={on} style={tile(on, !ok)} onClick={() => ok && (setRegion(id), setLotId(null))}
                    title={ok ? `${r.name}: land ${usd(lo)} to ${usd(hi)}/acre, frost-free ${month(r.frost[0])} to ${month(r.frost[1])}, ${winter.toLowerCase()} winters (lows ${r.janLowF}°F), storms: ${stormList(r)}. Click for all the numbers.` : 'This region\'s world is still being built'}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                      <span style={{ fontWeight: 700, fontSize: 15 }}>{r.name}</span>
                      {!ok && <span style={{ fontSize: 12, color: C.dim }}>coming</span>}
                    </div>
                    <div style={{ fontSize: 12, color: C.dim, margin: '2px 0 4px' }}>{r.where}</div>
                    <div style={{ fontSize: 12.5, lineHeight: 1.35 }}>{r.blurb}</div>
                    <div style={{ fontSize: 12, color: C.gold, marginTop: 5 }}>{usd(lo)} to {usd(hi)}/acre · {winter.toLowerCase()} winters</div>
                    {on && <div data-testid="region-stats" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 10, rowGap: 2, fontSize: 12, marginTop: 6, borderTop: `1px solid ${C.line}`, paddingTop: 6 }}>
                      <span style={{ color: C.dim }}>Where</span><span>{r.where}</span>
                      <span style={{ color: C.dim }}>Frost-free</span><span>{month(r.frost[0])} to {month(r.frost[1])}</span>
                      <span style={{ color: C.dim }}>Zone</span><span>{r.zone} · {pluralize(r.frost[1] - r.frost[0], 'day')}</span>
                      <span style={{ color: C.dim }}>Winter</span><span>{winter} · lows {r.janLowF}°F · {Math.round(r.snowCm / 2.54)} in of snow</span>
                      <span style={{ color: C.dim }}>Summer</span><span>highs {r.julyHighF}°F · {Math.round(r.rainMm / 25.4)} in of rain a year</span>
                      <span style={{ color: C.dim }}>Storms</span><span>{stormList(r)}</span>
                    </div>}
                  </button>
                );
              })}
            </div>
          </>}

          {step === 1 && <>
            <H>How the family will live</H>
            <div data-testid="setup-hint-2" style={{ fontSize: 12.5, color: C.dim, marginBottom: 8 }}>Step 2 of 3. Pick how the family lives (it sets your savings), then a parcel below: it is paid for out of those savings.</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8, marginBottom: 6, alignItems: 'start' }}>
              {(['fulltime', 'independent', 'weekend'] as Lifestyle[]).map(id => {
                const L = LIFESTYLE[id];
                // (two lines of the blurb until it is the one picked: the long ones pushed the listings off the first screen)
                const sel = life === id && !rich;
                return <button key={id} title={L.blurb} style={tile(sel, !L.ready)} onClick={() => L.ready && (setLife(id), setRich(null), setLotId(null))}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><span style={{ fontWeight: 700 }}>{L.name}</span></div>
                  <div style={{ fontSize: 12, color: C.dim, margin: '3px 0 6px', lineHeight: 1.35, ...(sel ? {} : clamp2) }}>{L.blurb}</div>
                  <div style={{ fontSize: 12.5 }}>{usdK(FUNDS_RANGE[id][0])} to {usdK(FUNDS_RANGE[id][1])} to spend{L.passive ? ' · investment income' : L.jobs ? ' · two wages' : ''}</div>
                  {life === id && !rich && <div style={{ fontSize: 12, color: C.gold, marginTop: 2 }}>This family: {usd(budget)}</div>}
                  {life === id && id === 'weekend' && <div style={{ fontSize: 12, color: C.dim, marginTop: 3, lineHeight: 1.35 }}>{plan === 'rent'
                    ? `Sells the town house before day one (about ${usd(equityNet(town))} after the agent and the mortgage goes into the budget) and rents in town. Building goes at weekend pace, and the place needs a caretaker.`
                    : `Keeps a town house worth about ${usd(town.value)} (${usd(town.mortgage)} owed): not part of the budget. Building goes at weekend pace, and the place needs a caretaker.`}</div>}
                </button>;
              })}
            </div>
            <div data-testid="rich-starts" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', margin: '8px 0 6px' }}>
              <span style={{ color: C.dim, fontSize: 12.5 }}>Or start rich (for fun, not scored)</span>
              {RICH_STARTS.map(id => <button key={id} data-testid={`rich-start-${id}`} aria-pressed={rich === id} title={RICH_START[id].blurb} style={chip(rich === id)} onClick={() => { setRich(rich === id ? null : id); setLotId(null); }}>{RICH_START[id].name} · about {compactUsd(RICH_START[id].budget)}</button>)}
            </div>
            {rich && <div style={{ ...tile(true), cursor: 'default', marginBottom: 6 }}>
              <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.35 }}>{RICH_START[rich].blurb}</div>
              <div style={{ fontSize: 12, marginTop: 5 }}>{richPriceLines(rich).map(t => <div key={t}>{t[0].toUpperCase() + t.slice(1)}.</div>)}</div>
              <div style={{ fontSize: 12, color: C.gold, marginTop: 3 }}>This family: {usd(budget)}</div>
            </div>}
            {life === 'weekend' && !rich && <div style={{ ...tile(false), cursor: 'default', padding: '10px 14px', marginBottom: 6 }}>
              <Chips label="Town home" value={townPlan} set={v => { setTownPlan(v); setLotId(null); }} opts={[['own', 'Keep the house'], ['rent', 'Sell it and rent']]} />
              <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.4 }}>
                {townPlan === 'own'
                  ? <>The house stays theirs: worth about {usd(town.value)}, {usd(town.mortgage)} owed. The mortgage, the upkeep and the property tax come to about {usd(Math.round((mortgagePayment(town) + townUpkeep(town)) + townTaxHalf(town) * 2 / 12))} a month, about {usd(Math.round((mortgagePayment(town) + townUpkeep(town) * BELT_UPKEEP) + townTaxHalf(town) * 2 / 12))} with the belt tight. The equity stays in the walls: it sells for less every week the signs grow, and the house is somewhere to go if the place falls.</>
                  : <>Sold before the first day: the {usd(equityNet(town))} left after the agent and the mortgage goes into the budget. Rent is about {usd(rentFor(town.value))} a month, with a deposit and the first month up front; no mortgage, no tax, nothing to sell later, and no house to fall back on.</>}
              </div>
            </div>}
            <H>What you're looking for in {R.name}</H>
            {/* (two to a row: five full rows left the listings under the fold at 1280x800) */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', columnGap: 12 }}>
              <Chips label="Size" value={wish.acres} set={v => setW({ acres: v as Acres | 'any' })} opts={[['any', 'Any'], [5, '5 acres'], [20, '20'], [40, '40'], [80, '80']]} />
              <Chips label="Water" value={wish.water} set={v => setW({ water: v })} opts={[['any', 'Any'], ['creek', 'Creek'], ['spring', 'Spring'], ['dry', 'Dry (cheaper)']]} />
              <Chips label="Timber" value={wish.timber} set={v => setW({ timber: v })} opts={[['any', 'Any'], ['open', 'Open'], ['some', 'Some'], ['heavy', 'Heavy']]} />
              <Chips label="Town" value={wish.town} set={v => setW({ town: v })} opts={[['any', 'Any'], ['near', 'Close in'], ['far', 'Way out']]} />
              <Chips label="Built" value={wish.built ?? 'any'} set={v => setW({ built: v })} opts={[['any', 'Any'], ['raw', 'Raw land'], ['house', 'With a house']]} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: '6px 0 8px' }}>
              <span style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8, color: C.dim }}>Listings · {usd(budget)} to spend <span style={{ textTransform: 'none', letterSpacing: 0 }}>(from this family’s savings; see step 3)</span></span>
              <button style={chip(false)} onClick={() => { setBatch(batch + 1); setLotId(null); }}>More listings</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 10 }}>
              {lots.map(l => <ListingCard seed={seed} key={l.id} l={l} budget={budget} on={lot?.id === l.id} pick={() => setLotId(l.id)} />)}
            </div>
            {!lot && <div style={{ color: C.bad, marginTop: 8 }}>{picked ? 'That place is over this family\u2019s budget now: pick another.' : 'Nothing here fits the budget: widen the search or look at more listings.'}</div>}
          </>}

          {step === 2 && <>
            <div data-testid="setup-hint-3" style={{ fontSize: 12.5, color: C.dim, marginTop: 6 }}>Step 3 of 3. Look over the family (a job sets each adult's skills and pay), pick how the game plays and how hard it is, then start. The clock begins paused.</div>
            <div data-testid="setup-difficulty" style={{ marginTop: 10 }}>
              <H>How hard</H>
              <Chips label="Difficulty" value={diff} set={setDiff} opts={DIFFS.map(([d, l]) => [d, l] as [Difficulty, string])} />
              <div style={{ marginLeft: 68, marginBottom: 6, fontSize: 12, color: C.dim }}>{DIFFS.find(x => x[0] === diff)![2]}.{diff === 'standard' ? '' : <> <button style={moreBtn} onClick={() => setDiffMore(!diffMore)}>{diffMore ? 'less' : 'what changes'}</button></>}
                {diffMore && diff !== 'standard' && <div style={{ marginTop: 2 }}>Against Standard: {difficultySummary(diff).join(', ')}.{DIFF_MORE[diff] ? ` ${DIFF_MORE[diff]}` : ''}</div>}</div>
            </div>
            <div data-testid="setup-plays">
            <H>How it plays</H>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8 }}>
              {MODES.map(([m, name, blurb]) => (
                <button key={m} style={tile(mode === m)} onClick={() => setMode(m)} title={blurb}>
                  <div style={{ fontWeight: 700, marginBottom: 3 }}>{name}</div>
                  <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.35 }}>{blurb}</div>
                </button>
              ))}
            </div>
            <div style={{ marginTop: 12 }}>
              {mode === 'scenario' && <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <span style={{ width: 62, color: C.dim, fontSize: 12.5 }}>Disaster</span>
                  <select value={kind} onChange={e => setKind(e.target.value as DisasterKind)} style={{ background: '#2a2c26', color: '#eee', border: `1px solid ${C.line}`, borderRadius: 6, padding: '4px 8px' }}>
                    {(Object.keys(DISASTERS) as DisasterKind[]).map(k => <option key={k} value={k} disabled={DISASTERS[k]!.pulpy && !unlocked}>{DISASTERS[k]!.name}{DISASTERS[k]!.pulpy && !unlocked ? ' (finish a run to unlock)' : ''}</option>)}
                  </select>
                </div>
                <div style={{ marginLeft: 68, marginBottom: 6, fontSize: 12, color: C.dim, lineHeight: 1.4 }}>{BLURB[kind]}</div>
                {kind === 'invasion' && <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <span style={{ width: 62, color: C.dim, fontSize: 12.5 }}>Invader</span>
                  <select value={invader} onChange={e => setInvader(e.target.value)} style={{ background: '#2a2c26', color: '#eee', border: `1px solid ${C.line}`, borderRadius: 6, padding: '4px 8px' }}>
                    <option value="">By region (default)</option><option value="pacific">China (Pacific side)</option><option value="northern">Russia (northern front)</option><option value="axis_coalition">Coalition (an axis of three states)</option>
                  </select>
                </div>}
                <Chips label="Peace" value={peace} set={setPeace} opts={PEACE} />
              </>}
            </div>
            </div>
            {cashWarn && <div data-testid="setup-cash-warning" role="note" style={{ marginTop: 8, padding: '7px 12px', borderRadius: 8, border: `1px solid ${TONE_C[cashTone]}`, color: TONE_C[cashTone], fontSize: 12.5 }}>{cashTone === 'bad' ? '\u26A0 ' : '\u25B2 '}{cashWarn}</div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '14px 0 8px', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8, color: C.dim }}>The family · {HOUSEHOLD_NAME[household]}</span>
              <span style={{ display: 'flex', gap: 6 }}>
                <button style={chip(false)} onClick={() => { setShuffles(shuffles + 1); setPicks(workers.reduce<string[]>((a, _, i) => [...a, randomJobId(seed, famRoll, i, shuffles + 1, i ? a[0] : undefined)], [])); }} title="Draw new occupations for the adults; the rest of the family stays">Shuffle jobs</button>
                <button style={chip(false)} onClick={() => { setFamRoll(famRoll + 1); setPicks([]); setKinWith([]); }} title="Another family">Reroll family</button>
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 8, alignItems: 'start' }}>
              {shown.map(p => {
                const slot = workers.findIndex(w => w.id === p.id);
                const def = jobDef(p.job?.id);
                return (
                  <div key={p.id} style={{ ...tile(false), cursor: 'default', padding: '8px 12px' }}>
                    <div style={{ fontWeight: 600 }}>{fullName(p)}, {p.age}</div>
                    {slot >= 0 && p.job ? <>
                      <div style={{ display: 'flex', gap: 4, margin: '4px 0 3px' }}>
                        <select aria-label={`Occupation of ${p.first}`} value={p.job.id ?? ''} onChange={e => setPicks(workers.map((_, i) => (i === slot ? e.target.value : picks[i])))}
                          style={{ flex: 1, minWidth: 0, background: '#2a2c26', color: '#eee', border: `1px solid ${C.line}`, borderRadius: 6, padding: '3px 6px', fontSize: 12.5, textOverflow: 'ellipsis' }}>
                          {JOB_POOL.map(j => <option key={j.id} value={j.id} title={`${j.title}, $${j.wage}/day`}>{j.short ?? j.title}</option>)}
                        </select>
                        <button style={{ ...chip(false), padding: '3px 8px' }} title="Random occupation for this one" aria-label={`Random occupation for ${p.first}`}
                          onClick={() => { setShuffles(shuffles + 1); setPicks(workers.map((_, i) => (i === slot ? randomJobId(seed, famRoll, i, shuffles + 1, i ? workers[0].job?.id : undefined) : picks[i]))); }}>{'\u21BB'}</button>
                      </div>
                      <div style={{ fontSize: 12, color: C.dim }}>{LIFESTYLE[life].jobs ? `Paid $${p.job.wage}/day` : 'Former career'}</div>
                      {def && <div title={`${def.title}: ${def.good}`} style={{ fontSize: 12, color: C.dim, lineHeight: 1.3 }}>{def.good}</div>}
                    </> : <div style={{ fontSize: 12, color: C.dim }}>{p.elder ? 'Grandparent, retired' : p.kid ? (p.age < 6 ? `age ${p.age}, too young for chores` : p.age < 13 ? `age ${p.age}, in school and light chores` : `age ${p.age}, school and chores`) : 'at home'}</div>}
                    <div style={{ fontSize: 12, color: C.dim, marginTop: 2 }}>{(Object.entries(p.skills) as Array<[string, number]>).filter(([, v]) => v >= 4).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v}`).join(' \u00B7 ') || (p.kid ? 'no trained skills yet' : 'no standout skills')}</div>
                  </div>
                );
              })}
            </div>
            {!rich && <div data-testid="setup-outlook" style={{ marginTop: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ width: 62, color: C.dim, fontSize: 12.5 }}>Outlook</span>
                <button style={chip(!arch)} onClick={() => setArch(null)} title="No lean either way: nothing changes">Neither</button>
                {ARCHETYPES.map(a => <button key={a} style={chip(arch === a)} onClick={() => setArch(a)} title={archetypeLine(a)}>{ARCHETYPE_INFO[a].name}</button>)}
              </div>
              <div data-testid="setup-outlook-line" style={{ marginLeft: 68, marginTop: 4, fontSize: 12, color: C.dim, lineHeight: 1.4 }}>{arch ? archetypeLine(arch) : 'Optional. A prepper starts with stores and less cash; a dreamer with more cash and a bare pantry.'}</div>
            </div>}
            {pool.length > 0 && <div data-testid="setup-kin" style={{ marginTop: 10 }}><Group id="setup.kin" title="Extended family (optional)" defaultOpen={false} extra={brought.length ? `${brought.length} of ${pool.length} coming` : `${pool.length} in town`}>
              <div style={{ fontSize: 12, color: C.dim, marginBottom: 6 }}>Click a relative to bring them along: savings in, a bed to find, medicine to refill. <button style={moreBtn} onClick={() => setKinMore(!kinMore)}>{kinMore ? 'less' : 'more'}</button>
                {kinMore && <div style={{ marginTop: 2 }}>The old bring Social Security and a pension while the banks work, and do best in a guest house or a cottage of their own.</div>}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 8 }}>
                {pool.map(p => {
                  const on = kinWith.includes(p.id), inc = p.income ?? (p.elder ? retirementIncome(p, seed) : null);
                  return (
                    <button key={p.id} style={{ ...tile(on), padding: '8px 12px' }} onClick={() => setKinWith(on ? kinWith.filter(x => x !== p.id) : [...kinWith, p.id])} title={on ? 'Brings them along' : 'Stays in town'}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><span style={{ fontWeight: 600 }}>{fullName(p)}, {p.age}</span><span style={{ fontSize: 12, color: on ? C.good : C.dim, whiteSpace: 'nowrap' }}>{on ? '\u2713 comes' : 'in town'}</span></div>
                      <div style={{ fontSize: 12, color: C.gold }}>{kinTitle(p, baseFamily) || ROLE_NAME[p.rel!.role]}</div>
                      <div style={{ fontSize: 12, color: C.dim, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={`${p.elder ? `Retired${inc ? `: ${usd(inc.perDay * 30)} a month (${inc.label})` : ''}` : p.job ? `${p.job.title}, $${p.job.wage}/day` : 'at home'}${(p.conditions?.length ?? 0) > 0 ? `. Needs: ${p.conditions!.map(c => CONDITION[c].rx).join(', ')}` : ''}`}>{p.elder ? `Retired${inc ? `: ${usd(inc.perDay * 30)}/mo` : ''}` : p.job ? `${p.job.title}, $${p.job.wage}/day` : 'at home'}{(p.conditions?.length ?? 0) > 0 ? ` \u00B7 needs ${p.conditions!.map(c => CONDITION[c].rx).join(', ')}` : ''}</div>
                    </button>
                  );
                })}
              </div>
              <div style={{ marginTop: 8 }}><Chips label="Later" value={kinOpen ? 'yes' : 'no'} set={v => setKinOpen(v === 'yes')} opts={[['yes', 'Those in town may ask to join'], ['no', 'None will ask']]} /></div>
            </Group></div>}
            <H>Where the money came from</H>
            <div style={{ ...tile(false), cursor: 'default', padding: '10px 14px' }}>
              <div data-testid="setup-money-line" style={{ fontSize: 12.5, color: C.dim, marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={funds.lines.map(l => l.label).join(', ')}>Starting cash {usd(budget)}, from: {funds.lines.map(l => l.label).join(', ')}</div>
              <button style={{ ...moreBtn, marginBottom: 2, display: 'block', textAlign: 'left' }} aria-expanded={moneyOpen} onClick={() => setMoneyOpen(!moneyOpen)}>{moneyOpen ? '\u25BE hide details' : `\u25B8 details (${funds.lines.length} sources)`}</button>
              {moneyOpen && funds.lines.map(l => (
                <div key={l.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, padding: '1px 0' }}>
                  <span style={{ color: C.dim }}>{l.label}</span><span style={{ color: l.usd < 0 ? C.bad : '#eee' }}>{l.usd < 0 ? '\u2212' : ''}{usd(Math.abs(l.usd))}</span>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontWeight: 700, borderTop: `1px solid ${C.line}`, marginTop: 5, paddingTop: 5 }}>
                <span>To spend on land and building</span><span style={{ color: C.gold }}>{usd(budget)}</span>
              </div>
              {funds.passive > 0 && <div style={{ fontSize: 12, color: C.dim, marginTop: 3 }}>Plus about {usd(funds.passive)} a year in investment income.</div>}
              {moneyOpen && life === 'weekend' && <div style={{ fontSize: 12, color: C.dim, marginTop: 3 }}>{plan === 'rent'
                ? `They rent in town: about ${usd(rentFor(town.value))} a month. Moving in later is giving notice; there is no house to sell.`
                : `The town house stays theirs: about ${usd(town.value)} with ${usd(town.mortgage)} owed (about ${usd(mortgagePayment(town) + townUpkeep(town))} a month to keep, and the property tax twice a year). Selling it later, if the signs come, adds to the account.`}</div>}
              {moneyOpen && <div style={{ fontSize: 12, color: C.dim, marginTop: 3 }}>{LIFESTYLE[life].name} families start with {usdK(FUNDS_RANGE[life][0])} to {usdK(FUNDS_RANGE[life][1])}; better jobs, age and a bit of luck raise it, debts take it down.</div>}
              {!lot && <div style={{ color: C.bad, fontSize: 12.5, marginTop: 6 }}>The place you picked is over this budget: go back to Land and pick another.</div>}
            </div>
          </>}
        </ScrollBody>

        {/* footer: the choice so far and the way on */}
        <div style={{ padding: '12px 24px', borderTop: `1px solid ${C.line}`, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, color: C.dim, fontSize: 12.5, minWidth: 200 }}>
            {R.name} · {LIFESTYLE[life].name}{lot ? ` · ${picked ? '' : 'default place: '}${pluralize(lot.acres, 'acre')} for ${usd(lot.price)} · ` : ''}{lot && <span data-testid="setup-cash-left" data-tone={cashTone} style={{ color: TONE_C[cashTone], fontWeight: cashTone === 'ok' ? 400 : 700 }}>{cashTone === 'ok' ? '' : '\u25B2 '}{usd(cashLeft)} left{lot ? ` after ${usd(closingCost(lot.price))} closing costs` : ''}</span>}{lot && step < 2 && diff === 'standard' && <span style={{ color: C.dim }}> (Standard: step 3 can change it)</span>}
          </div>
          {g.setupCanClose && <button style={chip(false)} onClick={() => g.openSetup(false)}>Back to my game</button>}
          {step > 0 && <button style={chip(false)} onClick={() => setStep(step - 1)}>Back</button>}
          {step < 2 && <button style={{ ...chip(true), fontWeight: 600, padding: '7px 16px', ...(step === 1 && !lot ? { opacity: 0.4, cursor: 'not-allowed' } : {}) }} disabled={step === 1 && !lot} onClick={() => setStep(step + 1)}>Next</button>}
          {step === 2 && <button style={{ ...chip(true), fontWeight: 700, padding: '7px 18px', ...(!lot ? { opacity: 0.4, cursor: 'not-allowed' } : {}) }} disabled={!lot} onClick={start}>Buy it and start</button>}
        </div>
      </div>
    </div>
  );
}
