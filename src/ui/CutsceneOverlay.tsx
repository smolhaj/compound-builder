import { useState, type CSSProperties } from 'react';
import { useGameStore } from '../store/gameStore';
import { useBattleStore, LINE_SHOWN_SECONDS } from '../store/battleStore';
import { useCutsceneView } from '../store/cutsceneStore';
import { raiderLabel } from '../sim/raidSpeaker';
import { clockLabel, gapLabel } from '../sim/siege';
import { afterLabel } from '../sim/aftermathLabel';
import type { Battle } from '../sim/battleTypes';
import { STANCE } from './stanceText';
import { pluralize } from '../sim/words';
import { lightLabel } from '../game/battle/lightLabel';
import { RaidOrders } from './GateCard';
import { ORDERS, ORDER_HINT, ORDER_NAME } from '../sim/raidOrders';
import { lootLines } from '../sim/raidFacts';
import type { RaidBreakdown } from '../sim/raidBreakdown';

const BAR = 'clamp(54px, 12vh, 120px)';
const FONT = '"Iowan Old Style", "Palatino Linotype", Georgia, serif';

const bar: CSSProperties = { position: 'fixed', left: 0, right: 0, background: '#050504', zIndex: 38, pointerEvents: 'none' };
const label: CSSProperties = { fontSize: 12, letterSpacing: 2.2, textTransform: 'uppercase', opacity: 0.8, fontFamily: 'system-ui, sans-serif' };
const btn: CSSProperties = { background: 'rgba(30,26,22,0.9)', color: '#efe6d4', border: '1px solid rgba(239,230,212,0.35)', borderRadius: 4, padding: '5px 12px', cursor: 'pointer', font: '12.5px system-ui, sans-serif', pointerEvents: 'auto' };

/** The speaker of a line in the fight. */
function speaker(b: Battle | null, people: ReadonlyArray<{ id: string; first: string }>, who?: string): { name: string; home: boolean } | null {
  if (!who || !b) return null;
  const u = b.units.find(x => x.id === who);
  if (!u) return null;
  if (u.side === 'raider') return { name: raiderLabel(b, u.id), home: false };
  return { name: people.find(p => p.id === u.personId)?.first ?? 'Resident', home: true };
}

/** The raid cutscene's frame: letterbox bars, the clock, the narration, scene counter, skips, the gap card and the aftermath report. */
export function CutsceneOverlay() {
  const c = useGameStore(s => s.cutscene);
  const people = useGameStore(s => s.game.people);
  const view = useCutsceneView(s => s.view);
  const allLines = useBattleStore(s => s.lines);
  const bt = useBattleStore(s => s.t);
  const lines = allLines.filter(l => l.t === undefined || (!l.who && !!view?.wake) || bt - l.t < LINE_SHOWN_SECONDS);
  const battle = useBattleStore(s => s.battle);
  const skipScene = useCutsceneView(s => s.requestSkipScene);
  const skipAll = useCutsceneView(s => s.requestSkipAll);
  if (!c) return null;
  const playing = c.phase === 'playing' && view;
  const hour = playing ? view.hour : c.phase === 'aftermath' && c.plan ? (c.hour + c.plan.totalGame / 3600) % 24 : c.hour;
  const light = lightLabel(hour);
  const plan = c.plan;
  const multi = !!plan && plan.scenes.length > 1;
  const talking = !!view && (view.seg === 'fight' || (view.seg === 'tail' && !!view.wake) || !!view.lock);
  return (
    <>
      <div style={{ ...bar, top: 0, height: BAR, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 clamp(16px, 4vw, 48px)', color: '#efe6d4', fontFamily: FONT }}>
        <div>
          <div style={label} data-light={light}>{c.phase === 'prompt' ? light + ' · someone is at the gate' : c.phase === 'aftermath' ? 'After' : light}</div>
          <div style={{ fontSize: 'clamp(22px, 4.2vh, 38px)', letterSpacing: 1, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{clockLabel(hour)}</div>
        </div>
        {playing && (
          <div style={{ textAlign: 'center' }}>
            <div style={label}>{multi ? `Scene ${view.scene + 1} of ${view.scenes}` : 'The raid'}</div>
            <div style={{ fontSize: 'clamp(14px, 2.4vh, 20px)' }}>{view.sceneLabel}</div>
            {multi && view.scene > 0 && view.seg === 'lead' && plan && <div style={{ ...label, marginTop: 2 }}>{gapLabel(plan.scenes[view.scene].gap)}</div>}
          </div>
        )}
        {playing && (
          <div style={{ display: 'flex', gap: 8 }}>
            {multi && c.offer == null && <button style={btn} onClick={skipScene}>Skip scene</button>}
            <button style={btn} onClick={skipAll}>{multi ? 'Skip all' : 'Skip'}</button>
          </div>
        )}
      </div>
      <div style={{ ...bar, bottom: 0, height: BAR, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 clamp(16px, 8vw, 120px)', color: '#efe6d4', fontFamily: FONT, textAlign: 'center' }}>
        {c.phase === 'prompt' && <div style={{ fontSize: 'clamp(14px, 2.5vh, 21px)', fontStyle: 'italic', lineHeight: 1.35 }}>{c.narration}</div>}
        {playing && !talking && view.seg !== 'gap' && view.caption && <div style={{ fontSize: 'clamp(14px, 2.5vh, 21px)', fontStyle: 'italic', lineHeight: 1.35 }}>{view.caption}</div>}
        {playing && talking && lines.length === 0 && view.caption && <div style={{ fontSize: 'clamp(14px, 2.5vh, 21px)', fontStyle: 'italic', lineHeight: 1.35 }}>{view.caption}</div>}
        {playing && talking && lines.length > 0 && (
          <div style={{ fontSize: 'clamp(13px, 2.2vh, 19px)', lineHeight: 1.3 }}>
            {lines.slice(-2).map((l, i, a) => {
              const who = speaker(battle, people, l.who);
              return <div key={i} style={{ opacity: 0.55 + 0.45 * (i + 1) / a.length }}>{who && <b style={{ color: who.home ? '#9ccdf5' : '#ff8d7c', fontWeight: 600 }}>{who.name}: </b>}<span style={{ fontStyle: who ? 'normal' : 'italic' }}>{who ? `“${l.text}”` : l.text}</span></div>;
            })}
          </div>
        )}
      </div>
      {playing && view.seg === 'gap' && view.gap && c.offer == null && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 37, background: 'rgba(3,3,2,0.86)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', color: '#efe6d4', fontFamily: FONT, pointerEvents: 'none' }}>
          <div style={label}>{view.sceneLabel}</div>
          <div style={{ fontSize: 'clamp(28px, 6vh, 56px)', margin: '8px 0', letterSpacing: 0.5 }}>{view.gap}</div>
          <div style={{ fontSize: 'clamp(18px, 3.4vh, 30px)', fontVariantNumeric: 'tabular-nums', opacity: 0.85 }}>{clockLabel(view.hour)}</div>
        </div>
      )}
      {playing && view.seg === 'fight' && c.offer == null && plan && view.scene === plan.scenes.length - 1 && c.raid?.staged.gate.battle && <LiveOrders />}
      {c.phase === 'playing' && c.offer != null && <Offer />}
      {c.phase === 'aftermath' && c.report && <Report />}
    </>
  );
}

const card: CSSProperties = { position: 'fixed', right: 'clamp(12px, 3vw, 40px)', top: `calc(${BAR} + 14px)`, width: 'min(400px, calc(100vw - 24px))', maxHeight: `calc(100vh - 2 * ${BAR} - 28px)`, overflow: 'auto', background: 'rgba(16,14,11,0.94)', color: '#efe6d4', borderRadius: 4, padding: '16px 18px', zIndex: 40, fontFamily: FONT, boxShadow: '0 6px 28px rgba(0,0,0,0.6)', border: '1px solid rgba(239,230,212,0.2)' };

/** Between scenes of a siege: one chance to change what the family does. */
function Offer() {
  const c = useGameStore(s => s.cutscene)!;
  const pending = useGameStore(s => s.game.gate.pending);
  const mid = useGameStore(s => s.midStance);
  const view = useCutsceneView(s => s.view);
  const next = c.plan?.scenes[(c.offer ?? 0) + 1];
  const others = (pending?.stances ?? []).filter(st => st !== c.stance && st !== 'warn');
  return (
    <div style={card}>
      <div style={label}>Between scenes{view ? ` · ${clockLabel(view.hour)}` : ''}</div>
      <div style={{ fontSize: 20, fontWeight: 600, margin: '2px 0 6px' }}>They have pulled back</div>
      <div style={{ opacity: 0.85, fontSize: 14, lineHeight: 1.4, marginBottom: 10 }}>
        {next ? `${gapLabel(next.gap).replace(/ later$/, '')} of quiet, and then it will start again. ` : ''}You can change what the family does, once. Building and the shop stay locked.
      </div>
      <button style={{ ...btn, width: '100%', textAlign: 'left', background: '#d8c9a0', color: '#1c1d18', border: 0, padding: '9px 12px', marginBottom: 6 }} onClick={() => mid(null)}>
        <div style={{ fontWeight: 700 }}>Continue as you are</div>
        <div style={{ fontSize: 12, opacity: 0.75 }}>{STANCE[c.stance ?? 'defend'][0]}: {STANCE[c.stance ?? 'defend'][1]}</div>
      </button>
      <RaidOrders />
      {others.map(st => (
        <button key={st} style={{ ...btn, width: '100%', textAlign: 'left', padding: '8px 12px', marginBottom: 6 }} onClick={() => mid(st)}>
          <div style={{ fontWeight: 600 }}>Change to: {STANCE[st][0]}</div>
          <div style={{ fontSize: 12, opacity: 0.75 }}>{STANCE[st][1]}</div>
        </button>
      ))}
    </div>
  );
}

/** The report's detail, folded: rounds fired and the stray lines. */
function MoreLines({ rounds, lines }: { rounds: number; lines: string[] }) {
  const [open, setOpen] = useState(false);
  if (rounds <= 0 && lines.length === 0) return null;   // nothing to add: no empty "more" that only says 0 rounds
  return <div style={{ marginTop: 5, fontSize: 12.5 }}>
    <button onClick={() => setOpen(!open)} style={{ background: 'transparent', border: 0, padding: 0, color: '#d8c9a0', cursor: 'pointer', fontSize: 12.5, fontFamily: 'inherit' }}>{open ? '\u25BE less' : `\u25B8 more (${[rounds > 0 ? `${pluralize(rounds, 'round')} fired` : '', lines.length ? pluralize(lines.length, 'note') : ''].filter(Boolean).join(', ')})`}</button>
    {open && <div style={{ opacity: 0.8 }}>{rounds > 0 && <div style={{ marginTop: 4 }}>Rounds fired: {rounds}</div>}{lines.map((l, i) => <div key={i} style={{ marginTop: 4 }}>{l}</div>)}</div>}
  </div>;
}

/** The short report after the scenes: who was hurt, what was lost, who is left on the drive. */
function Report() {
  const c = useGameStore(s => s.cutscene)!;
  const hour = c.plan ? (c.hour + c.plan.totalGame / 3600) % 24 : c.hour;   // the clock the top bar reads in the aftermath
  const end = useGameStore(s => s.endCutscene);
  const r = c.report!;
  const tone = r.tone === 'good' ? '#a8d080' : r.tone === 'bad' ? '#f08070' : '#e8c880';
  const row = (k: string, v: string, hot = false) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '3px 0', borderBottom: '1px solid rgba(239,230,212,0.1)', fontSize: 13.5 }}><span style={{ opacity: 0.7 }}>{k}</span><span style={{ textAlign: 'right', color: hot ? '#f08070' : undefined }}>{v}</span></div>;
  const none = 'no one';
  return (
    <div style={card}>
      <div style={{ height: 3, background: tone, marginBottom: 12 }} />
      <div style={label}>{afterLabel(hour)}</div>
      <div style={{ fontSize: 22, fontWeight: 600, margin: '2px 0 6px' }}>{r.title}</div>
      <div style={{ opacity: 0.85, marginBottom: 8, fontSize: 13.5, lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }} title={r.text}>{r.text}</div>
      {row('Killed', r.killed.length ? r.killed.join(', ') : none, r.killed.length > 0)}
      {row('Taken', r.taken.length ? r.taken.join(', ') : none, r.taken.length > 0)}
      {row('Hurt', r.wounded.length ? r.wounded.join(', ') : none)}
      {row('Lost from your supplies', r.lost.length ? r.lost.map(([k, n]) => `${n} ${k}`).join(', ') : 'nothing')}
      {(r.damage?.length ?? 0) > 0 && row('Broken', r.damage.join(', '), true)}
      {(r.held?.length ?? 0) > 0 && row('Held at gunpoint', r.held!.join(', '))}
      {r.facts && r.facts.result !== 'repelled' && r.facts.result !== 'fled' && row('How far they got', r.facts.result === 'overrun' ? 'the houses fell' : 'the yard (the houses held)', true)}
      {r.facts?.breach && r.facts.linePassed && row('The line broke', `${r.facts.breach.method === 'ram' ? 'a truck' : r.facts.breach.method === 'charge' ? 'a charge' : 'a ladder'} at ${r.facts.breach.where ? (r.facts.breach.where.gate ? 'the gate' : 'the ' + r.facts.breach.where.kind.replace(/_/g, ' ')) : 'the line'}`)}
      {r.facts && r.facts.loot.length > 0 && row('Carried off', lootLines(r.facts.loot).join(', '), true)}
      {r.facts && r.facts.fires.length > 0 && row('Fires set', pluralize(r.facts.fires.length, 'fire'), true)}
      {r.facts && r.facts.fires.length > 0 && <FireButton />}
      {r.facts && r.facts.loss.people.spared > 0 && row('Spared', pluralize(r.facts.loss.people.spared, 'person', 'people'))}
      {r.facts?.hostages.length ? row('Hostages', pluralize(r.facts.hostages.length, 'person', 'people') + ' (you can get them back: radio, ransom or a rescue)', true) : null}
      {row('Raiders on the drive', r.raidersWounded + r.raidersDead + (r.raidersSurrendered ?? 0) ? [(r.raidersSurrendered ?? 0) > 0 ? `${r.raidersSurrendered} surrendered` : '', r.raidersWounded > 0 ? `${r.raidersWounded} wounded` : '', r.raidersDead > 0 ? `${r.raidersDead} dead` : ''].filter(Boolean).join(', ') : 'none left')}
      {r.breakdown && <Breakdown b={r.breakdown} />}
      <MoreLines rounds={r.rounds} lines={r.lines.filter(l => !/^Lost:|rounds fired\.$|more rounds went out/.test(l))} />
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
        <button style={{ ...btn, background: '#d8c9a0', color: '#1c1d18', border: 0, padding: '8px 16px', fontSize: 14 }} onClick={end}>{r.aftermath ? 'Check the drive' : 'Pick up the pieces'}</button>
      </div>
    </div>
  );
}

/** Why it went the way it did: one line per defense layer, held or failed (sim/raidBreakdown.ts). Open by default; the headline stays when folded. */
function Breakdown({ b }: { b: RaidBreakdown }) {
  const [open, setOpen] = useState(true);
  return (
    <div data-testid="raid-breakdown" style={{ margin: '8px 0 2px' }}>
      <button style={{ ...btn, width: '100%', textAlign: 'left', background: 'rgba(30,26,22,0.9)' }} data-testid="raid-breakdown-toggle" onClick={() => setOpen(o => !o)}>{open ? '▾' : '▸'} Why it went this way: {b.headline}</button>
      {open && <div style={{ marginTop: 6 }}>
        {b.lines.map((l, i) => <div key={i} data-testid={`breakdown-${l.layer}`} style={{ display: 'flex', gap: 8, padding: '3px 0', borderBottom: '1px solid rgba(239,230,212,0.1)', fontSize: 13, lineHeight: 1.3 }}>
          <span style={{ width: 62, flex: 'none', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, color: l.held ? '#a8d080' : '#f08070' }}>{l.held ? 'Held' : 'Failed'}</span>
          <span style={{ opacity: 0.9 }}>{l.text}</span>
        </div>)}
      </div>}
    </div>
  );
}

/** All hands on the fires the raid set (sim/raidFire.ts). */
function FireButton() {
  const fires = useGameStore(s => s.game.raidFires?.length ?? 0);
  const all = useGameStore(s => !!s.game.raidFires?.[0]?.allHands);
  const set = useGameStore(s => s.fireAllHands);
  if (!fires) return null;
  return <button style={{ ...btn, width: '100%', margin: '6px 0' }} data-testid="fire-all-hands" onClick={() => set(!all)}>{all ? 'Back to the usual share' : 'All hands on the fire'}</button>;
}

/** Orders on the live playhead (top right, just under the letterbox bar, clear of the scene label, the caption and the middle of the picture): three small buttons while the last fight plays. The fight is replanned from this second on (same seeded stream, so nothing already shown changes). */
function LiveOrders() {
  // (a fight at a dome nothing can breach has nothing to order: the household watches)
  const sealed = useBattleStore(s => !!s.battle?.sealed);
  const give = useGameStore(s => s.giveRaidOrderNow);
  const now = useGameStore(s => s.cutscene?.orders?.slice(-1)[0]?.order ?? 'hold');
  if (sealed) return null;
  return <div data-testid="live-orders" style={{ position: 'fixed', right: 'clamp(12px, 3vw, 40px)', top: `calc(${BAR} + 8px)`, zIndex: 39, display: 'flex', gap: 6, alignItems: 'center', background: 'rgba(16,14,11,0.82)', padding: '4px 8px', borderRadius: 6, pointerEvents: 'auto', whiteSpace: 'nowrap' }}>
    <span style={{ ...label, marginRight: 4 }}>Orders</span>
    {ORDERS.map(o => <button key={o} data-testid={`live-order-${o}`} title={ORDER_HINT[o]} onClick={() => give(o)} style={{ ...btn, background: o === now ? '#d8c9a0' : 'rgba(30,26,22,0.9)', color: o === now ? '#1c1d18' : '#efe6d4' }}>{ORDER_NAME[o]}</button>)}
  </div>;
}
