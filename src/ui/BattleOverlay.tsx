import { useBattleStore, type BattleLine } from '../store/battleStore';
import { useGameStore } from '../store/gameStore';
import { useWorldStore } from '../store/worldStore';
import { TOP_BAR } from './hud/drawerRegistry';
import type { Battle } from '../sim/battleTypes';

/** The speaker of a line: a resident's first name, or a raider (the leader called out). */
function speaker(b: Battle, people: ReadonlyArray<{ id: string; first: string }>, l: BattleLine): { name: string; home: boolean } | null {
  if (!l.who) return null;
  const u = b.units.find(x => x.id === l.who);
  if (!u) return null;
  if (u.side === 'raider') return { name: u.id === 'r0' ? 'Raider boss' : 'Raider', home: false };
  return { name: people.find(p => p.id === u.personId)?.first ?? 'Resident', home: true };
}

/** Banner while a raid plays: headline, the latest radio lines, a timeline and Skip. */
export function BattleOverlay() {
  const battle = useBattleStore(s => s.battle);
  const t = useBattleStore(s => s.t);
  const lines = useBattleStore(s => s.lines);
  const skip = useBattleStore(s => s.skip);
  const people = useGameStore(s => s.game.people);
  const scale = useWorldStore(w => w.uiScale);
  if (!battle) return null;
  if (battle.scene?.kind === 'questioning') {
    // the questioning of a prisoner in the yard: his name, the words under the picture (narration or a voice), and Skip; not a raid banner
    const l = lines.slice(-1)[0], who = l ? speaker(battle, people, l) : null, harsh = battle.scene.approach === 'harsh';
    return (
      <div data-testid="questioning-banner" style={{ position: 'fixed', top: TOP_BAR.top + TOP_BAR.h * scale + TOP_BAR.gap, left: '50%', transform: 'translateX(-50%)', width: 'min(560px, calc(100vw - 32px))', background: 'rgba(18,16,12,0.84)', color: '#f4eee4', borderRadius: 8, padding: '10px 14px', zIndex: 40, font: '14px/1.45 system-ui, sans-serif', boxShadow: '0 4px 18px rgba(0,0,0,0.45)', border: `1px solid ${harsh ? 'rgba(200,110,70,0.7)' : 'rgba(150,170,120,0.6)'}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ flex: 1, fontSize: 13, opacity: 0.85 }}>Questioning {battle.scene.name}{harsh ? ' (harsh)' : ''}</strong>
          <button onClick={skip} style={{ background: '#2e2a22', color: '#f4eee4', border: '1px solid #6b624f', borderRadius: 4, padding: '2px 10px', cursor: 'pointer' }}>Skip</button>
        </div>
        <div data-testid="questioning-line" style={{ marginTop: 6, minHeight: 22 }}>{l && <span>{who && <b style={{ color: who.home ? '#8cc8ff' : '#ffb089' }}>{who.home ? who.name : battle.scene.name.split(' ')[0]}: </b>}{l.text}</span>}</div>
      </div>
    );
  }
  const raiders = battle.units.filter(u => u.side === 'raider').length;
  const end = battle.events.find(e => e.kind === 'end');
  const done = end && t >= end.t;
  const head = done && end.kind === 'end' ? `Raid ${end.result}` : `Raid! ${raiders} at the gate`;
  const f = Math.min(1, t / Math.max(1, battle.duration));
  return (
    <div style={{ position: 'fixed', top: TOP_BAR.top + TOP_BAR.h * scale + TOP_BAR.gap, left: '50%', transform: 'translateX(-50%)', width: 'min(460px, calc(100vw - 32px))',
      background: 'rgba(20,10,10,0.82)', color: '#f4e9e4', borderRadius: 8, padding: '10px 14px', zIndex: 40,
      font: '13px/1.4 system-ui, sans-serif', boxShadow: '0 4px 18px rgba(0,0,0,0.45)', border: '1px solid rgba(220,60,50,0.6)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 10, height: 10, borderRadius: 5, background: done ? '#6c6' : '#e33', animation: done ? undefined : 'cbPulse 0.8s infinite' }} />
        <strong style={{ fontSize: 15, flex: 1 }}>{head}</strong>
        <button onClick={skip} style={{ background: '#3a2422', color: '#f4e9e4', border: '1px solid #8a4a44', borderRadius: 4, padding: '2px 10px', cursor: 'pointer' }}>Skip</button>
      </div>
      <div data-testid="raid-line" style={{ marginTop: 6, minHeight: 20 }}>
        {lines.slice(-1).map((l, i) => { const who = speaker(battle, people, l); return <div key={i}>{who && <b style={{ color: who.home ? '#8cc8ff' : '#ff7a6a' }}>{who.name}: </b>}<span style={{ fontStyle: who ? 'normal' : 'italic' }}>{who ? `“${l.text}”` : l.text}</span></div>; })}
      </div>
      <div style={{ height: 4, background: 'rgba(255,255,255,0.15)', borderRadius: 2, marginTop: 6 }}>
        <div style={{ height: 4, width: `${f * 100}%`, background: '#e05a4a', borderRadius: 2 }} />
      </div>
      <style>{'@keyframes cbPulse{0%,100%{opacity:1}50%{opacity:.25}}'}</style>
    </div>
  );
}
