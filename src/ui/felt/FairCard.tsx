/**
 * The county fair (sim/countyFair.ts) in the felt card's frame: the notice with its entry sheet, the one choice of the afternoon, and the evening's
 * ribbons. The clock waits while a card is up. Every cost is on the card before the click.
 */
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useGameStore } from '../../store/gameStore';
import { answerNotice, answerStop, bestPlan, carryLine, closeResult, FEE, GATE_USD, MAX_ENTRIES, partyOf, planCost, planProblem, PRIZE, RIBBON_WORD, stopOptions, watchLine, type EntryId, type FairResult, type Judged } from '../../sim/countyFair';
import { ENTRIES, entryRows, GUESS_WORD, missingRows } from '../../sim/fairEntries';
import { levelFor, SKILL_NAME } from '../../sim/skills';
import { homeOf } from '../../sim/kitchen';
import { gallonsText } from '../../sim/units';
import { calendarOf, dayIndex, type GameState } from '../../sim/state';
import { listText, pluralize, possessive } from '../../sim/words';
import { useCardDock } from '../hud/drawerHooks';
import { usd, TONE } from '../hud/style';
import { Rosette, type RibbonKind } from './Rosette';

const box: CSSProperties = {
  position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 580, maxWidth: 'calc(100vw - 32px)',
  maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', boxSizing: 'border-box', background: 'rgba(24,22,18,0.97)', color: '#eee',
  borderRadius: 12, padding: '14px 18px', zIndex: 12, boxShadow: '0 10px 40px rgba(0,0,0,0.5)', fontSize: 13.5,
};
const row = (on: boolean, picked = false): CSSProperties => ({ padding: '7px 11px', borderRadius: 7, border: `1px solid ${picked ? '#d8c9a0' : 'transparent'}`, cursor: on ? 'pointer' : 'not-allowed', background: picked ? '#4a4a38' : on ? '#3a3d34' : '#2a2b26', color: on ? '#eee' : '#a0a096', textAlign: 'left', fontSize: 13, display: 'block', width: '100%' });
const chip: CSSProperties = { display: 'inline-block', padding: '1px 7px', borderRadius: 9, background: '#5a3a30', color: '#f4c8b8', fontSize: 12, marginRight: 5 };
const small: CSSProperties = { fontSize: 12, opacity: 0.82 };
const head: CSSProperties = { fontSize: 12, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: '#d8c9a0', margin: '10px 0 5px' };
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

function Frame({ title, sub, id, children }: { title: string; sub?: ReactNode; id: string; children: ReactNode }) {
  const dock = useCardDock();
  return (
    <div style={{ ...box, ...dock }} role="dialog" aria-label={title} data-testid={id}>
      <div aria-hidden style={{ height: 5, borderRadius: 2, marginBottom: 9, background: 'repeating-linear-gradient(90deg, #2f63b3 0 26px, #efe9d8 26px 52px, #a8322c 52px 78px, #efe9d8 78px 104px)' }} />
      <div style={{ fontSize: 19, fontWeight: 700 }}>{title}</div>
      {sub && <div style={{ ...small, marginTop: 2 }}>{sub}</div>}
      {children}
    </div>
  );
}

const dateOf = (s: GameState, day: number): string => { const { doy } = calendarOf(s.clock), d = new Date(Date.UTC(2027, 0, doy + (day - dayIndex(s.clock.t)))); return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }); };

function Notice({ game }: { game: GameState }) {
  const act = useGameStore(s => s.money), f = game.fair!;
  const [plan] = useState(() => (f.plan?.go ? f.plan : bestPlan(game)));
  const [picks, setPicks] = useState<EntryId[]>(plan.entries), [stay, setStay] = useState(plan.stay);
  const rows = entryRows(game), missing = missingRows(game);
  // only the answers that differ: when the truck is small, "everybody" and "one stays" can be the same party
  const keep: Array<{ stay: number; going: number; home: number }> = [];
  for (let k = 0; k <= 3; k++) { const p = partyOf(game, k, picks), h = p.home.filter(x => !x.kid).length; if (p.going.some(x => !x.kid) && !keep.some(x => x.going === p.going.length && x.home === h)) keep.push({ stay: k, going: p.going.length, home: h }); }
  const now = partyOf(game, stay, picks), sel = keep.find(k => k.going === now.going.length) ?? keep[0];
  const p = { go: true, entries: picks, stay }, cost = planCost(game, p), why = planProblem(game, p), days = f.at! - dayIndex(game.clock.t);
  const toggle = (id: EntryId) => setPicks(x => (x.includes(id) ? x.filter(y => y !== id) : x.length < MAX_ENTRIES ? [...x, id] : x));
  return (
    <Frame id="fair-notice" title="The county fair" sub={`Saturday, ${dateOf(game, f.at!)}, in ${pluralize(days, 'day')}. ${f.back ? `The first in ${pluralize(f.back, 'year')}: the board found the bunting and is asking everyone who can to come.` : 'Go, and show what the place makes, or stay home. The sheet can be changed until the day.'}`}>
      <div style={head}>Enter up to {MAX_ENTRIES} ({picks.length} picked{rows.length > 6 ? `, ${rows.length} to choose from: scroll the list` : ''})</div>
      {rows.length === 0 && <div style={small}>Nothing on the place is ready to show this year. You can still go and look.</div>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, maxHeight: 268, overflowY: rows.length > 6 ? 'scroll' : 'auto' }}>
        {rows.map(r => {
          const on = picks.includes(r.id), can = on || picks.length < MAX_ENTRIES, d = ENTRIES[r.id];
          return (
            <button key={r.id} role="checkbox" aria-checked={on} disabled={!can} style={row(can, on)} onClick={() => toggle(r.id)} title={`${d.uses ? `Uses ${d.uses}` : 'It comes home with you'}. Entry fee ${usd(d.cls === 'stock' ? FEE.stock : FEE.small)}.`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><b>{on ? '☑' : '☐'} {d.name}</b><span style={{ fontSize: 12, color: r.guess === 'strong' ? TONE.good : r.guess === 'fair' ? '#e6dcb8' : TONE.warn, whiteSpace: 'nowrap' }}>{GUESS_WORD[r.guess]}</span></div>
              <div style={small}>{r.maker.first}, {SKILL_NAME[d.skill]} {Math.floor(levelFor(game, r.maker, d.skill))}; {r.why}</div>
              <div style={small}>To beat: {r.beat.name}. {d.uses ? `Uses ${d.uses}.` : 'Comes home.'}</div>
            </button>
          );
        })}
      </div>
      {missing.length > 0 && <div style={{ ...small, marginTop: 5 }}>Another year: {listText(missing.slice(0, 3).map(id => `${ENTRIES[id].name.toLowerCase()} (${ENTRIES[id].needs})`))}.</div>}
      <div style={head}>Who keeps the place</div>
      <div style={{ display: 'flex', gap: 6 }}>
        {keep.map(k => <button key={k.stay} role="radio" aria-checked={k === sel} style={{ ...row(true, k === sel), width: 'auto', flex: 1 }} onClick={() => setStay(k.stay)}><b>{k.going} go</b><span style={small}>, {k.home === 0 ? 'nobody stays' : `${k.home} grown ${k.home === 1 ? 'person stays' : 'people stay'}`}</span></button>)}
      </div>
      <div style={{ ...small, margin: '5px 0 0', color: now.home.some(x => !x.kid) ? undefined : TONE.warn, opacity: 1 }}>{watchLine(game, stay, picks)} {carryLine(game, stay, picks)}</div>
      <div style={{ ...small, margin: '8px 0' }}>Prizes: blue {usd(PRIZE.small[1])}, red {usd(PRIZE.small[2])}, white {usd(PRIZE.small[3])}; animals {usd(PRIZE.stock[1])}, {usd(PRIZE.stock[2])}, {usd(PRIZE.stock[3])}. Gate {usd(GATE_USD)} a head. A day out, a ribbon and a good name are what it is for.</div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button style={{ ...row(!why), flex: 1.4 }} disabled={!!why} title={why ?? undefined} data-testid="fair-go" onClick={() => act(d => answerNotice(d, p))}>
          <div style={{ fontWeight: 600 }}>{picks.length ? `Go, with ${pluralize(picks.length, 'entry', 'entries')}` : 'Go and look'}</div>
          <div style={{ marginTop: 3 }}><span style={chip}>{usd(cost.usd)} on the day</span>{cost.liters > 0 && <span style={chip}>{gallonsText(cost.liters)} of gas</span>}</div>
          {why && <div style={{ fontSize: 12, marginTop: 3, color: '#e0a090' }}>{cap(why)}.</div>}
        </button>
        <button style={{ ...row(true), flex: 1 }} data-testid="fair-stay" onClick={() => act(d => answerNotice(d, { go: false, entries: [], stay: 0 }))}>
          <div style={{ fontWeight: 600 }}>Stay home this year</div>
          <div style={small}>Costs nothing. No harm done.</div>
        </button>
      </div>
      <div style={{ fontSize: 12, opacity: 0.7, marginTop: 7 }}>The clock waits for you.</div>
    </Frame>
  );
}

function StopCard({ game }: { game: GameState }) {
  const act = useGameStore(s => s.money), f = game.fair!;
  return (
    <Frame id="fair-stop" title="Eleven o'clock at the fairgrounds" sub={f.out!.judged.length ? `The judges have the ${f.out!.judged.length === 1 ? 'entry' : 'entries'} until evening. There is an afternoon to spend.` : 'There is an afternoon to spend.'}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
        {stopOptions(game).map(o => (
          <button key={o.id} style={row(!o.why)} disabled={!!o.why} title={o.why ?? undefined} onClick={() => act(d => answerStop(d, o.id))}>
            <div style={{ fontWeight: 600 }}>{o.label}</div>
            <div style={small}>{o.detail}</div>
            {o.why && <div style={{ fontSize: 12, marginTop: 3, color: '#e0a090' }}>Not possible: {o.why}.</div>}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 12, opacity: 0.7, marginTop: 8 }}>The clock waits for you.</div>
    </Frame>
  );
}

const kindOf = (j: Judged): RibbonKind | null => (j.best ? 'best' : j.place === 1 ? 'blue' : j.place === 2 ? 'red' : j.place === 3 ? 'white' : null);
function FairResultBody({ r, game }: { r: FairResult; game: GameState }) {
  const carrier = (x: FairResult) => game.people.find(p => x.went.includes(p.id) && !p.kid)?.first ?? 'The family';
  return (
    <>
      {r.lines[0] && r.back && <div style={{ margin: '8px 0', lineHeight: 1.4 }}>{r.lines[0]}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
        {r.entries.map(j => {
          const k = kindOf(j), ahead = j.field.filter(x => x.score > j.score), next = j.field.find(x => x.score <= j.score);
          return (
            <div key={j.id} style={{ display: 'flex', gap: 14, alignItems: 'center', background: 'rgba(255,255,255,0.05)', borderRadius: 8, padding: '8px 12px' }}>
              <div style={{ width: 58, textAlign: 'center', flex: 'none' }}>{k ? <Rosette kind={k} size={52} /> : <span style={{ fontSize: 12, opacity: 0.75 }}>No ribbon</span>}</div>
              <div>
                <div style={{ fontWeight: 600 }}>{cap(possessive(j.name))} {ENTRIES[j.id].noun.replace(/^the /, '')}: {j.best ? 'blue ribbon, best of show' : RIBBON_WORD[j.place]}</div>
                <div style={small}>{r.went.includes(j.pid) ? '' : `${carrier(r)} took it in for ${j.name}. `}The judge gave it {j.score} of 100. {ahead.length ? `Ahead of it: ${listText(ahead.slice(0, 3).map(x => `${x.name} (${x.score})`))}.` : next ? `Next was ${next.name} with ${next.score}.` : ''}</div>
              </div>
            </div>
          );
        })}
        {r.entries.length === 0 && <div style={small}>Nothing was entered. They went to look.</div>}
      </div>
      {r.lines.slice(r.back ? 1 : 0).filter(l => !/^Premiums/.test(l)).map(l => <div key={l} style={{ marginTop: 7, lineHeight: 1.4 }}>{l}</div>)}
      <div style={{ ...small, marginTop: 9 }}>Prizes {usd(r.won)}{r.sold ? `, the table ${usd(r.sold)}` : ''}; gate and fees {usd(r.paid)}. The day came to {usd(r.won + r.sold - r.paid)}.</div>
    </>
  );
}
function ResultCard({ game }: { game: GameState }) {
  const act = useGameStore(s => s.money), r = game.fair!.last!, won = r.entries.filter(j => j.place).length;
  return (
    <Frame id="fair-result" title={r.back ? 'The fair, after all this time' : 'Home from the fair'} sub={`${pluralize(r.went.length, 'person')} went, ${pluralize(r.home.length, 'person')} kept the place.`}>
      <FairResultBody r={r} game={game} />
      <button style={{ ...row(true), marginTop: 10, textAlign: 'center', fontWeight: 600 }} data-testid="fair-close" onClick={() => act(d => { closeResult(d); return null; })}>{won ? `${homeOf(game) ? 'Hang' : 'Keep'} the ${won === 1 ? 'ribbon' : 'ribbons'} ${homeOf(game) ? 'in the house' : 'for the house to come'}` : 'Put the truck away'}</button>
    </Frame>
  );
}

export function FairCard() {
  const game = useGameStore(s => s.game), c = game.fair?.card;
  if (c?.stage === 'notice' && game.fair!.at !== undefined) return <Notice key={game.fair!.year} game={game} />;
  if (c?.stage === 'stop' && game.fair!.out) return <StopCard game={game} />;
  if (c?.stage === 'result' && game.fair!.last) return <ResultCard game={game} />;
  return null;
}
