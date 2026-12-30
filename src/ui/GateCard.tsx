import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useGameStore } from '../store/gameStore';
import { ambushOdds, ambushParty, chosenParty } from '../sim/tunnelers';
import { counterEdge, counterInputs, counterOdds, edgeWord } from '../sim/dome/linkDefense';
import { linksOf } from '../sim/dome/linkGraph';
import { doorHoldLine } from '../sim/terrainFx';
import { hidePreview } from '../sim/bunkerHide';
import { optIndex, seasonalShort } from '../sim/seasonalEncounters';
import { fightOdds, hideFoundChance, holdWords, postureOf, type Stance } from '../sim/encounters';
import { deterLine, deterrence } from '../sim/deterrence';
import { askQuestion, carryLines, carryOf, MAX_QUESTIONS, QUESTIONS } from '../sim/newcomers';
import { AFTERMATH_TEXT, SURRENDER_TEXT, aftermathHeads } from '../sim/aftermath';
import { canPay, DOUBLE_CROSS } from '../sim/rescue';
import type { Caliber } from '../sim/armory';
import { STANCE } from './stanceText';
import { extraKicker, fxStanceLabels } from '../sim/disasterFx';
import { ArrivalHousing } from './HousingPanel';
import { vetting } from '../sim/ringFallback';
import { canChoose, catchChance, vetDetail, vetLine, VET_POLICIES, type VetPolicy } from '../sim/gateVetting';
import { jobOutlook, setKeepJobs } from '../sim/weekender';
import { incomeOf, kinSavings } from '../sim/kin';
import { Clamp, Hint } from './hud/common';
import { StayPicker } from './StayPicker';
import { defaultStay, kitDetail, kitLine } from '../sim/joinerHome';
import { pluralize } from '../sim/words';
import { defaultStance } from '../sim/raidDefault';
import { takeInFood } from '../sim/takeInFood';
import { isTalk, talkOffer } from '../sim/negotiation';
import { ORDERS, ORDER_HINT, ORDER_NAME } from '../sim/raidOrders';
import { previewOrderOdds } from '../sim/raidOddsPreview';
import { oddsWord } from '../sim/raidFairness';
import { homeUnderSealedDome } from '../sim/dome/sealed';
import { SCOUT_HINT, SCOUT_NAME, SCOUT_PLANS } from '../sim/scoutPlans';
import { useCardDock } from './hud/drawerHooks';


/** The end of a month's trial. */
const TRIAL_END: Partial<Record<Stance, [string, string]>> = {
  take_in: ['Take them in', 'They move inside the wall and join the family.'],
  turn_away: ['Send them on', 'Thank them for the month\'s work and point them down the road.'],
};

/** A guard whose contract is over with the world: stay as one of the household, or go. */
const GUARD_STAY: Partial<Record<Stance, [string, string]>> = {
  take_in: ['Take him in', 'He becomes one of the household: a bed, a place at the table, a gun and a watch. He stops being paid; he is family now.'],
  turn_away: ['Let him go', 'Thank him for the work and let him drive off. A small note on the household\'s morale; you are exactly where you would have been.'],
};

/** A guard or joiner working for someone else. */
const INSIDER_CARD: Partial<Record<Stance, [string, string]>> = {
  dismiss: ['Let him go', 'Pay him off and send him down the road. He cannot sell what he no longer sees.'],
  ignore: ['Keep him', 'Say nothing and watch him. He may leak the layout, open the gate for a raid or steal, and no wall stops that.'],
};

/** A neighbor household at the door: the same two answers, in their words. */
const SHELTER: Partial<Record<Stance, [string, string]>> = {
  take_in: ['Open the house', 'They come in out of it and stay until it has passed. Their own place stays theirs, and they will not forget it.'],
  turn_away: ['Send them on', 'The gate stays shut. They will remember, and so will every household that hears of it.'],
};
/** Guests whose place is gone and whose days are up (playthru 82: this card used to say "stay until it has passed" and "their own place stays theirs"). */
const SHELTER_SETTLE: Partial<Record<Stance, [string, string]>> = {
  take_in: ['Let them stay', 'They unpack for good and join the household: a bed, a place at the table and their share of the work. Their farmstead is ash.'],
  turn_away: ['Send them on', 'They have nothing to go back to. They will remember, and so will every household that hears of it.'],
};
/** "about 7 in 10", from a share. */
const inTen = (x: number) => (x < 0.05 ? 'almost never' : x > 0.95 ? 'almost always' : `about ${Math.round(x * 10)} in 10`);

/** At the gate with a ransom: the same stances, in their words. */
const RANSOM: Partial<Record<Stance, [string, string]>> = {
  pay: ['Pay what they ask', 'Load it by the gate at first light. One of you, unarmed. They may keep their word, keep the goods, or come shooting.'],
  parley: ['Haggle', 'Talk them down. A good talker can cut it nearly in half; push too hard and they walk.'],
  refuse: ['Refuse', 'Pay once and they come back every month. They may not ask again.'],
};

/** (border-box: the height limit has to count the padding, or a long card is 6 px taller than the window and loses its first and last line: play 189) */
export const gateBox: CSSProperties = { boxSizing: 'border-box', position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 502, maxWidth: 'calc(100vw - 32px)', background: 'rgba(24,22,18,0.97)', color: '#eee', border: '1px solid rgba(255,255,255,0.16)', borderRadius: 12, padding: '18px 20px', zIndex: 12, boxShadow: '0 10px 40px rgba(0,0,0,0.55)', fontSize: 13.5, maxHeight: 'calc(100vh - 32px)', overflowY: 'auto' };
/** The raid prompt: to the right, so the view down the drive stays open between the bars. */
const raidBox: CSSProperties = { ...gateBox, boxSizing: 'content-box', left: 'auto', right: 'clamp(12px, 3vw, 40px)', top: 'calc(clamp(54px, 12vh, 120px) + 12px)', transform: 'none', width: 'min(400px, calc(100vw - 24px))', maxHeight: 'calc(100vh - 2 * clamp(54px, 12vh, 120px) - 24px)', overflowY: 'hidden', display: 'flex', flexDirection: 'column', zIndex: 40, padding: '14px 16px' };
const button = (primary: boolean): CSSProperties => ({ padding: '7px 12px', borderRadius: 7, border: primary ? '1px solid #d8c9a0' : '1px solid rgba(255,255,255,0.12)', cursor: 'pointer', background: primary ? '#d8c9a0' : '#3a3d34', color: primary ? '#1c1d18' : '#eee', fontFamily: 'inherit', fontSize: 13.5, textAlign: 'left' });

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/**
 * The dossier: the story in full, then the rest held to two lines each (the whole line is the tooltip, a click opens it).
 * A relative asking to join gets its key facts on one line (money in, savings, mouths) and who they are folded under it.
 */
function Dossier({ e, compact = false }: { e: NonNullable<ReturnType<typeof useGameStore.getState>['game']['gate']['pending']>; /** The raid card: story lines held to one line (a click opens one), so the choices fit at 1280 x 800. */ compact?: boolean }) {
  const game = useGameStore(s => s.game);
  const lines = e.dossier.filter(Boolean);
  if (e.kind === 'kin' && e.people?.length) {
    const month = Math.round(e.people.reduce((a, p) => a + (incomeOf(p, game.seed)?.perDay ?? 0), 0) * 30 / 10) * 10;
    const savings = e.people.reduce((a, p) => a + kinSavings(p, game.seed), 0);
    const meds = e.people.some(p => p.conditions?.length);
    const facts = [!e.kin?.late && month > 0 ? `${usd(month)}/mo coming in` : '', !e.kin?.late && savings > 0 ? `${usd(savings)} savings` : '', `${e.people.length} more to feed`, meds ? 'daily medicine' : ''].filter(Boolean).join(' · ');
    const money = (l: string) => /^Brings about|more to feed/.test(l);
    const who = lines.filter((l, i) => i > 0 && !money(l) && !l.startsWith('Brings: '));
    const kitEx = { ...(e.extras ?? {}), cash: e.kin?.late ? 0 : savings };
    return <>
      <div style={{ marginBottom: 6, opacity: 0.9 }}>{lines[0]}</div>
      <div data-testid="kin-facts" style={{ fontSize: 12.5, fontWeight: 600, color: '#d8c9a0' }} title={lines.filter(money).join(' ')}>{facts}</div>
      <Hint more={kitDetail(e.brings, kitEx, e.people).map((l, i) => <div key={i}>{l}</div>)}>Brings: {kitLine(e.brings, kitEx, e.people)}.</Hint>
      {who.length > 0 && <Hint more={who.map((l, i) => <div key={i} style={{ marginBottom: 2 }}>{l}</div>)}>{e.people.map(p => p.first).join(' and ')}: who they are, what they can do.</Hint>}
    </>;
  }
  // the raid card: the first line (who is at the gate) and the choices come first; the rest of the story folds
  if (compact && lines.length > 2 && !lines.some(l => l.startsWith('Brings: '))) return <>
    <div style={{ marginBottom: 4, opacity: 0.9 }}>{lines[0]}</div>
    <Fold on id="story-fold" label="More about them">{lines.slice(1).map((l, i) => <div key={i} style={{ marginBottom: 3 }}><Clamp text={l} full>{l}</Clamp></div>)}</Fold>
  </>;
  return <>{lines.map((l, i) => i === 0 ? <div key={i} style={{ marginBottom: 4, opacity: 0.9 }}>{l}</div>
    : l.startsWith('Brings: ') && e.people?.length ? <div key={i} data-testid="brings"><Hint more={kitDetail(e.brings, e.extras, e.people).map((d, j) => <div key={j}>{d}</div>)}>{`Brings: ${kitLine(e.brings, e.extras, e.people)}.`}</Hint></div>
    : <div key={i} style={{ marginBottom: 3 }}><Clamp text={l} lines={compact ? 1 : 2}>{l}</Clamp></div>)}</>;
}

/**
 * The raid card's scrolling dossier: a plain wrapper off a raid; on a raid card it scrolls, and a fade with "More below" shows
 * while there is text under the fold (the decision line, such as the white flag, can be down there).
 */
function ScrollCue({ on, children }: { on: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const look = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 6);
    look();
    el.addEventListener('scroll', look);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(look);
    ro?.observe(el); if (el.firstElementChild) ro?.observe(el.firstElementChild);
    const t = setInterval(look, 700);   // (the text inside changes as the stance is picked)
    return () => { el.removeEventListener('scroll', look); ro?.disconnect(); clearInterval(t); };
  }, [on]);
  if (!on) return <>{children}</>;
  return <div style={{ position: 'relative', flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
    <div ref={ref} data-testid="raid-card-scroll" style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', paddingRight: 6 }}>{children}</div>
    {/* the cue sits under the scrolling text, never over it: a fade on top of the last lines hid the parley buttons at 1280 x 800 */}
    {more && <div data-testid="scroll-cue" aria-hidden onClick={() => ref.current?.scrollBy({ top: 120, behavior: 'smooth' })} style={{ flex: '0 0 auto', marginRight: 6, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, letterSpacing: 0.5, color: '#d8c9a0', cursor: 'pointer', borderTop: '1px solid rgba(216,201,160,0.25)' }}>More below &#9662;</div>}
  </div>;
}

/** On the raid card the odds breakdown folds behind one toggle (the one-line summary stays); off it, everything shows. */
function Fold({ on, label, id, children }: { on: boolean; label: string; id: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!on) return <>{children}</>;
  return <div>
    <button type="button" data-testid={id} aria-expanded={open} onClick={() => setOpen(!open)} style={{ background: 'transparent', border: 0, padding: '2px 0', color: '#d8c9a0', cursor: 'pointer', fontSize: 12 }}>{open ? '\u25BE' : '\u25B8'} {label}</button>
    {open && <div>{children}</div>}
  </div>;
}

/** Someone at the gate: the dossier and the stances (the game is paused); then what happened. */
export function GateCard() {
  const dock = useCardDock();
  const g = useGameStore();
  const gate = g.game.gate;
  const e = gate.pending;
  const cut = g.cutscene;
  // a visitor's offer the shelf cannot meet says so on its button, and is not the lit one
  const short = useMemo(() => new Map((e?.seasonal ? e.stances : []).map(st => [st, seasonalShort(g.game, e!, st)] as const)), [e, g.game]);
  // a raid plays as a cutscene (ui/CutsceneOverlay): the card takes the stance, then Watch; nothing else shows till the report
  if (cut && cut.phase !== 'prompt') return null;
  if (e) {
    const p = postureOf(g.game);
    // honest odds: the battle sim itself, a couple of dozen times (cached per encounter)
    const odds = e.strength > 0 && e.kind !== 'break_in' && e.stances.includes('defend') ? fightOdds(g.game, e) : null;
    const extraLabels = fxStanceLabels(g.game, e);   // (an extra kind's buttons with odds and costs, sim/disasters/<kind>.ts)
    const label = (st: Stance) => (extraLabels?.[st]) || (e.seasonal && e.seasonal.opts[optIndex(e, st)]) || (e.kind === 'kin' && st === 'take_in' && defaultStay(g.game, e) === 'player_build' && STANCE.build_first) || (e.ransom && RANSOM[st]) || (e.kind === 'trial_end' && TRIAL_END[st]) || (e.kind === 'shelter' && (e.shelter?.settle ? SHELTER_SETTLE : SHELTER)[st]) || (e.kind === 'guard_stay' && GUARD_STAY[st]) || (e.kind === 'insider' && INSIDER_CARD[st]) || STANCE[st];
    const picked = cut ? cut.stance ?? defaultStance(e.stances, p) : null;
    const feed = cut ? null : takeInFood(g.game, e);   // never default to the harmful choice: thin food lights no button
    return (
      <div style={cut ? raidBox : { ...gateBox, ...dock }}>
        <ScrollCue on={!!cut}>
        <div style={{ fontSize: 12, letterSpacing: 1, opacity: 0.8, textTransform: 'uppercase' }}>{extraKicker(e.kind) ?? (e.seasonal ? e.seasonal.kicker : e.kind === 'break_in' ? 'In the night' : e.kind === 'ransom' ? 'Word about your child' : e.kind === 'trial_end' ? 'The camp outside the wall' : e.kind === 'guard_stay' ? 'The guard asks to stay' : e.kind === 'insider' ? 'Someone on the inside' : e.kind === 'kin' ? 'Family' : e.kind === 'shelter' ? 'Neighbors at the door' : e.kind === 'move_in' ? (e.title.startsWith('Time') ? 'The warning signs' : 'A decision') : e.kind === 'stranded' ? 'Caught in town' : e.neighbor ? 'A neighbor at the gate' : 'At the gate')}</div>
        <div style={{ fontSize: 19, fontWeight: 700, margin: '2px 0 8px' }}>{e.title}</div>
        <Dossier e={e} compact={!!cut} />
        {e.kind === 'arrival' && (() => { const v = vetting(g.game).line; return v ? <div style={{ marginBottom: 4, opacity: 0.8, fontStyle: 'italic' }}>{v}</div> : null; })()}
        {e.kind === 'arrival' && canChoose(g.game) && (() => {
          const cur = g.game.gate.vet ?? 'none';
          return <div data-testid="vet-line" style={{ margin: '4px 0', fontSize: 12, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }} title={[vetLine(g.game, cur), ...vetDetail(g.game)].join(' ')}>
            <span style={{ opacity: 0.8 }}>Vet at:</span>
            {VET_POLICIES.map((pol: VetPolicy) => <button key={pol} style={{ ...button(false), padding: '2px 8px', fontSize: 12, background: pol === cur ? '#d8c9a0' : '#3a3d34', color: pol === cur ? '#1c1d18' : '#eee' }} onClick={() => g.money(d => { d.gate.vet = pol; return null; })}>{pol === 'none' ? 'nowhere' : pol}</button>)}
            {cur !== 'none' && <span style={{ opacity: 0.7 }}>catches {Math.round(catchChance(g.game, cur, 'sick') * 10)} in 10 fevers, {Math.round(catchChance(g.game, cur, 'thief') * 10)} thieves</span>}
          </div>;
        })()}
        {(e.kind === 'arrival' || e.kind === 'trial_end' || e.kind === 'kin') && !!e.people?.length && <StayPicker e={e} />}
        {(e.kind === 'arrival' || e.kind === 'trial_end' || e.kind === 'kin' || (e.kind === 'shelter' && !e.shelter?.settle)) && !!e.people?.length && <ArrivalHousing people={e.people} />}
        {(e.kind === 'arrival' || e.kind === 'kin' || e.kind === 'trial_end' || e.kind === 'shelter') && !!e.people?.length && !(e.shelter?.settle) && (() => {
          const c = carryOf(g.game, e.people!), all = carryLines(c);
          const lines = feed?.risky && c.extra > 0 && all.length > 1 ? all.slice(1) : all;   // (the red cost box below already says the days with them: not twice)
          return <div data-testid="carry"><Hint tone={c.levelWith === 'over' ? 'bad' : c.levelWith === 'tight' ? 'warn' : undefined} more={lines.slice(1).map((l, i) => <div key={i}>{l}</div>)}>{lines[0]}</Hint></div>;
        })()}
        {e.kind === 'arrival' && !!e.secret && (() => {
          const asked = e.asked ?? 0;
          return <div style={{ margin: '6px 0' }}>
            <button disabled={asked >= MAX_QUESTIONS} style={{ ...button(false), opacity: asked >= MAX_QUESTIONS ? 0.5 : 1, width: '100%' }} title="Talk to them through the gate before you decide. A good talker hears more than they say." onClick={() => g.money(d => askQuestion(d))}>
              <div style={{ fontWeight: 600 }}>{asked >= MAX_QUESTIONS ? 'You have asked what you can' : `Ask them: \u201c${QUESTIONS[asked]}\u201d`}</div>
              <div style={{ fontSize: 12, opacity: 0.75 }}>{asked}/{MAX_QUESTIONS} asked. It costs nothing, and you cannot tell everything from the gate.</div>
            </button>
          </div>;
        })()}
        {e.ransom && (() => {
          const t = e.ransom, gm = g.game;
          const have = [...(Object.keys(t.goods) as Array<keyof typeof gm.stock>).map(k => `${Math.floor(gm.stock[k])} ${k}`), ...(Object.keys(t.ammo) as Caliber[]).map(k => `${pluralize(gm.armory.ammo[k] ?? 0, 'round')} of ${k}`)].join(', ');
          return <div style={{ margin: '8px 0', fontSize: 12, opacity: 0.75 }}>You have: {have}{canPay(gm, t) ? '' : ' (not enough for all of it)'} · a double-cross is {e.temper === 'savage' ? 'a real risk with this crew' : e.temper === 'hard' ? 'possible' : 'unlikely'} (about {Math.round(DOUBLE_CROSS[e.temper ?? 'savage'] * 100)}%)</div>;
        })()}
        {e.dig?.phase === 'warning' && (e.stances.includes('ambush') || e.stances.includes('counter_hold')) && (() => {
          const gm = g.game, able = ambushParty(gm, true), going = chosenParty(gm);
          return <div style={{ margin: '8px 0', fontSize: 12, opacity: 0.85 }}>Who goes to the dig site:{' '}
            {able.map(id => { const p = gm.people.find(x => x.id === id)!; return <label key={id} style={{ marginRight: 10 }}><input type="checkbox" checked={going.includes(id)} onChange={ev => g.setAmbushParty(ev.target.checked ? [...going, id] : going.filter(x => x !== id))} /> {p.first}</label>; })}
            <div style={{ opacity: 0.7 }}>The rest hold the house.</div></div>;
        })()}
        {e.dig?.phase === 'warning' && e.dig.link && e.stances.includes('counter_hold') && (() => {
          const gm = g.game, l = linksOf(gm).find(x => x.id === e.dig!.link);
          if (!l) return null;
          const edge = counterEdge(counterInputs(gm, { size: e.size }, e.dig!.lead, l)), hold = counterOdds(gm, { size: e.size, temper: e.temper ?? 'hard' }, e.dig!.lead, 'hold'), fall = counterOdds(gm, { size: e.size, temper: e.temper ?? 'hard' }, e.dig!.lead, 'fall');
          const line = (o: typeof hold) => `driven off ${inTen(o.driven_off)} · standoff ${inTen(o.standoff)} · a door forced or the tunnel lost ${inTen(o.partial_breach)} · defenders lost ${inTen(o.defenders_lost)}`;
          return <div data-testid="link-odds" style={{ margin: '8px 0', fontSize: 12, opacity: 0.8 }}>
            <div>Our edge: {edgeWord(edge)} (guards, towers, ammunition, cover and warning all count).</div>
            <div>Hold position at the breach: {line(hold)}</div>
            <div>Fall back to the airlock: {line(fall)}</div>
            <div style={{ opacity: 0.8 }}>Collapsing the tunnel on them costs the link. Sealing the airlock costs it for days.</div>
          </div>;
        })()}
        {e.dig?.phase === 'warning' && e.stances.includes('ambush') && (() => {
          const o = ambushOdds(g.game, { size: e.size, lead: e.dig!.lead, temper: e.temper });
          return <div style={{ margin: '8px 0', fontSize: 12, opacity: 0.75 }}>If you ambush them: you hold {inTen(o.win)} · someone of yours killed or taken {o.lost < 0.05 ? 'almost never' : `about ${Math.round(o.lost * 10) / 10} on average`}</div>;
        })()}
        {e.kind === 'move_in' && jobOutlook(g.game).some(j => j.remote) && <label style={{ display: 'block', margin: '8px 0', fontSize: 12, opacity: 0.85 }}>
          <input type="checkbox" checked={!(g.game.weekend?.keepJobs ?? true)} onChange={ev => g.daily(d => setKeepJobs(d, !ev.target.checked))} /> Quit the jobs that could be kept, too (everyone builds all week)
        </label>}
        {e.strength > 0 && e.kind !== 'break_in' && <div style={{ margin: '8px 0', fontSize: 12, opacity: 0.75 }}>
          <div>{e.kind === 'refugees' && e.armed ? `${e.size}, a few with guns` : `${e.size} ${e.armed ? 'armed' : 'unarmed'}`} · our walls {Math.round(p.barrier)}% · {Math.round(p.detection)}% chance we see them coming{p.bunker ? ' · bunker to hide in' : p.safeRoom ? ' · safe room' : ''}{cut && odds ? ` · ${holdWords(odds, inTen)}` : ''}</div>
          <Fold on={!!cut} id="odds-fold" label="The odds, choice by choice">
          {odds && <div>If you fight: {holdWords(odds, inTen)} · someone of yours killed or taken {inTen(odds.loseSomeone)}</div>}
          {odds && (() => { const d = doorHoldLine(g.game); return d ? <div style={{ opacity: 0.85 }}>{d}</div> : null; })()}
          {odds && (() => { const dl = deterLine(deterrence(g.game, p), odds.turnBack ?? 0); return dl ? <div data-testid="deter-line" style={{ opacity: 0.85 }}>{dl}</div> : null; })()}
          {e.stances.includes('hide') && <div>If you hide: they find the place lived in {inTen(hideFoundChance(g.game, e, p))}, and strip it</div>}
          {e.stances.includes('hide') && p.bunker && (() => { const hp = hidePreview(g.game, e, hideFoundChance(g.game, e, p)); return <div data-testid="hide-cost" style={{ margin: '8px 0 2px', padding: '7px 10px', border: '1px solid rgba(216,201,160,0.3)', borderRadius: 8, display: 'flex', flexDirection: 'column', flexShrink: 0, gap: 4, opacity: 0.95, overflow: 'visible', lineHeight: 1.35 }}>
            <div style={{ fontSize: 12, letterSpacing: 1, opacity: 0.65, textTransform: 'uppercase' }}>If you hide in the bunker</div>
            <div>{hp.costLine}.</div><div style={hp.viable ? undefined : { color: '#e0a090' }}>{hp.daysLine}.</div><div>{hp.riskLine}.</div><div>{hp.foundLine}.</div>
          </div>; })()}
          </Fold>
        </div>}
        {cut && e.strength > 0 && e.kind !== 'break_in' && (() => {
          const offer = talkOffer(g.game, e, p);
          if (!offer.open) return null;
          return <div data-testid="talk-card" style={{ margin: '10px 0 2px', padding: '8px 10px', border: '1px solid rgba(216,201,160,0.35)', borderRadius: 8 }}>
            <div style={{ fontSize: 12, letterSpacing: 1, opacity: 0.8, textTransform: 'uppercase' }}>They may talk</div>
            <div style={{ fontStyle: 'italic', opacity: 0.85, margin: '2px 0 5px', fontSize: 12 }}>{offer.lead}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {offer.terms.map(t => <button key={t.stance} disabled={!!t.blocked} data-testid={`talk-${t.stance}`} title={t.blurb} style={{ ...button(t.stance === picked), padding: '4px 9px', outline: t.stance === picked ? '2px solid #d8c9a0' : undefined, background: t.stance === picked ? '#4a4a3c' : '#2e302a', color: '#eee', opacity: t.blocked ? 0.68 : 1 }} onClick={() => g.chooseStance(t.stance)}>
                <div style={{ fontWeight: 600 }}>{t.name}</div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>Costs: {t.cost}</div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>{t.blocked ?? `Works: ${t.odds} · ${t.risk}`}</div>
              </button>)}
            </div>
            {picked && isTalk(picked) && <div style={{ fontSize: 12, opacity: 0.7, marginTop: 5 }}>If it fails, the fight is on, and a trap means they are through the gate before it starts.</div>}
          </div>;
        })()}
        {cut && (picked === 'defend' || picked === 'warn') && e.opener?.kind === 'scouts' && e.opener.spotted && <ScoutChoices />}
        {cut && picked === 'defend' && <RaidOrders />}
        </ScrollCue>
        {feed?.risky && <div data-testid="take-in-cost" style={{ marginTop: 10, padding: '7px 10px', borderRadius: 7, border: '1px solid #c0584a', background: 'rgba(192,88,74,0.16)', fontSize: 13, fontWeight: 600 }}>{feed.line}</div>}
        <div data-testid={cut ? 'stance-buttons' : undefined} style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10, ...(cut ? { flex: '0 0 auto', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 5 } : {}) }}>
          {e.stances.filter(st => !(e.kind === 'kin' && st === 'build_first')).map(st => (
            <button key={st} disabled={st === 'hide' && p.bunker && !hidePreview(g.game, e, 0).viable} data-testid={`stance-${st}`} style={cut ? { ...button(st === picked), outline: st === picked ? '2px solid #d8c9a0' : undefined, background: st === picked ? '#4a4a3c' : '#2e302a', color: '#eee' } : button(!feed?.risky && st === e.stances.find(x => !short.get(x)))} title={cut ? label(st)[1] : undefined} onClick={() => (cut ? g.chooseStance(st) : g.answer(st))}>
              <div style={{ fontWeight: 600 }}>{label(st)[0]}</div>
              {!cut && <div style={{ fontSize: 12, opacity: 0.75 }}>{label(st)[1]}</div>}
              {!cut && short.get(st) && <div data-testid="opt-short" style={{ fontSize: 12, color: '#e6b45c', marginTop: 2 }}>▲ {short.get(st)}</div>}
            </button>
          ))}
        </div>
        {cut && picked && <div data-testid="stance-blurb" style={{ flex: '0 0 auto', marginTop: 6, fontSize: 12, opacity: 0.8, lineHeight: 1.3 }}>{label(picked)[1]}</div>}
        {cut && <button style={{ ...button(true), flex: '0 0 auto', marginTop: 10, width: '100%', textAlign: 'center', fontSize: 15, padding: '10px 12px', fontWeight: 700, letterSpacing: 0.5 }} onClick={g.watchRaid}>Watch</button>}
      </div>
    );
  }
  const c = gate.card;
  const a = gate.aftermath;
  if (!c && a) {
    const meds = Math.floor(g.game.stock.meds) + Math.floor(g.game.stock.ifak);
    const sur = a.surrendered ?? 0, heads = aftermathHeads(a);
    const only = a.wounded === 0 && sur > 0;   // nobody is hurt on the drive: they gave up and are on their knees at the gate
    const text = only ? SURRENDER_TEXT : AFTERMATH_TEXT;
    const title = a.wounded && sur ? `${heads} of them are in your hands` : only ? (sur === 1 ? 'One of them gave up' : `${sur} of them gave up`) : a.wounded ? `${a.wounded === 1 ? 'One of them is' : `${a.wounded} of them are`} still out there` : 'The bodies';
    return (
      <div style={{ ...gateBox, ...dock }}>
        <div style={{ fontSize: 12, letterSpacing: 1, opacity: 0.8, textTransform: 'uppercase' }}>After the shooting</div>
        <div style={{ fontSize: 19, fontWeight: 700, margin: '2px 0 8px' }}>{title}</div>
        {sur > 0 && <div style={{ marginBottom: 4, opacity: 0.9 }}>{sur === 1 ? 'He dropped his gun and put his hands up. He is on his knees at the gate.' : 'They dropped their guns and put their hands up. They are on their knees at the gate, with someone watching them.'}</div>}
        {a.wounded > 0 && <div style={{ marginBottom: 4, opacity: 0.9 }}>{a.wounded === 1 ? 'He\'s down on the drive, hurt, calling for help.' : 'They\'re down on the drive, hurt. One of them is calling for his mother.'}</div>}
        {a.dead > 0 && <div style={{ marginBottom: 4, opacity: 0.9 }}>{a.dead === 1 ? 'One didn\'t get up.' : `${a.dead} didn't get up.`} They'll have to be buried.</div>}
        {a.wounded > 0 && <div style={{ margin: '8px 0', fontSize: 12, opacity: 0.75 }}>Dressings on hand: {meds} (medical kits and first aid kits) · humanity {Math.round(gate.humanity)}</div>}
        {only && <div style={{ margin: '8px 0', fontSize: 12, opacity: 0.75 }}>Humanity {Math.round(gate.humanity)}</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
          {(heads > 0 ? (['treat_release', 'hold', 'leave', 'finish'] as const) : (['leave'] as const)).map((ch, i) => (
            <button key={ch} style={button(i === 0)} onClick={() => g.decideAftermath(ch)}>
              <div style={{ fontWeight: 600 }}>{heads > 0 ? text[ch][0] : 'Bury them'}</div>
              {heads > 0 && <div style={{ fontSize: 12, opacity: 0.75 }}>{text[ch][1]}</div>}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (!c) return null;
  const color = c.tone === 'good' ? '#a8d080' : c.tone === 'bad' ? '#f08070' : '#e8c880';
  return (
    <div style={{ ...gateBox, ...dock }}>
      <div style={{ height: 4, background: color, borderRadius: 2, marginBottom: 12 }} />
      <div style={{ fontSize: 19, fontWeight: 700, marginBottom: 6 }}>{c.title}</div>
      <div style={{ marginBottom: 8, opacity: 0.9 }}>{c.text}</div>
      {c.lines.map((l, i) => <div key={i} style={{ fontSize: 12.5, opacity: 0.85 }}>{l}</div>)}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
        <button style={button(true)} onClick={() => g.dismissCard()}>Continue</button>
      </div>
    </div>
  );
}

/** Orders for the fight (sim/raidOrders.ts): what the family does when the line is pressed. One tap each; hold is the default. */
export function RaidOrders() {
  const sealed = useGameStore(s => homeUnderSealedDome(s.game));
  const cut = useGameStore(s => s.cutscene);
  const set = useGameStore(s => s.setRaidOrder);
  const now = cut?.orders?.[0]?.order ?? 'hold';
  const pend = useGameStore(s => s.game.gate.pending);
  // (raid fairness) what each order usually gets: rehearsed once per raid, not per frame
  const odds = useMemo(() => (pend ? previewOrderOdds(useGameStore.getState().game) : null), [pend?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (sealed) return null;   // (a dome nothing can breach: nothing to decide)
  return <div style={{ marginTop: 10 }} data-testid="raid-orders">
    <div style={{ fontSize: 12, letterSpacing: 1.6, textTransform: 'uppercase', opacity: 0.8, marginBottom: 4 }}>Orders for the fight</div>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {ORDERS.map(o => <button key={o} data-testid={`order-${o}`} title={ORDER_HINT[o]} onClick={() => set(o)} style={{ flex: '1 1 30%', padding: '6px 8px', borderRadius: 4, cursor: 'pointer', font: '12.5px system-ui, sans-serif', border: '1px solid rgba(239,230,212,0.3)', background: o === now ? '#4a4a3c' : '#2e302a', color: '#eee', outline: o === now ? '2px solid #d8c9a0' : undefined }}>{ORDER_NAME[o]}{odds && <span data-testid={`order-odds-${o}`} style={{ display: 'block', fontSize: 12, opacity: 0.75 }}>Odds: {oddsWord(odds.find((x: { order: string }) => x.order === o)?.win ?? 0)}</span>}</button>)}
    </div>
    <div style={{ fontSize: 12, opacity: 0.75, marginTop: 4 }}>{ORDER_HINT[now]}{odds && ' Odds are a rehearsal of the fight if they come on, not a promise.'}</div>
  </div>;
}

/** Scouts the watch spotted: four plans (sim/scoutPlans.ts). The default is to ignore them, which leaves the crew knowing the weak side. */
export function ScoutChoices() {
  const cut = useGameStore(s => s.cutscene);
  const set = useGameStore(s => s.setScoutPlan);
  const now = cut?.scoutPlan ?? 'ignore';
  return <div style={{ marginTop: 10 }} data-testid="scout-choices">
    <div style={{ fontSize: 12, letterSpacing: 1.6, textTransform: 'uppercase', opacity: 0.8, marginBottom: 4 }}>The watch saw two men on the ridge</div>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {SCOUT_PLANS.map(o => <button key={o} data-testid={`scout-${o}`} title={SCOUT_HINT[o]} onClick={() => set(o)} style={{ flex: '1 1 45%', padding: '6px 8px', borderRadius: 4, cursor: 'pointer', font: '12.5px system-ui, sans-serif', border: '1px solid rgba(239,230,212,0.3)', background: o === now ? '#4a4a3c' : '#2e302a', color: '#eee', outline: o === now ? '2px solid #d8c9a0' : undefined }}>{SCOUT_NAME[o]}</button>)}
    </div>
    <div style={{ fontSize: 12, opacity: 0.75, marginTop: 4 }}>{SCOUT_HINT[now]}</div>
  </div>;
}
