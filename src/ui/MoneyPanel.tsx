/**
 * The season's repair work and the threat chain's ask (sim/moneySinks.ts, sim/threatChains.ts): what the place cost to keep this season,
 * the hours it left on the roster, "Hire help" (money against labor) and the choices a chain puts to the family.
 */
import { useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { askOf } from '../sim/threatChains';
import { hireCost, hireProblem, sinksOf } from '../sim/moneySinks';
import { buyoutProblem, buyoutQuote, freightProblem, freightQuote, mercHireProblem, mercQuote, wealthOf } from '../sim/lastResort';
import { openCaptives } from '../sim/rescue';
import { fuelIndex, ammoIndex } from '../sim/priceDrift';
import { Hint, Note, Row } from './hud/common';
import { DIM, TONE, btn } from './hud/style';
import { pluralize } from '../sim/words';

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/** The waiting ask, with a button for each choice. Nothing when none waits. */
export function ChainAsk() {
  const g = useGameStore();
  const [said, setSaid] = useState<string | null>(null);
  const v = askOf(g.game);
  if (!v) return said ? <Note>{said}</Note> : null;
  return (
    <div data-testid="chain-ask" role="group" aria-label={v.title} style={{ border: `1px solid ${TONE.warn}`, borderRadius: 6, padding: '6px 8px', margin: '6px 0' }}>
      <div style={{ fontWeight: 600 }}>{v.title}</div>
      <div style={{ margin: '3px 0' }}>{v.text}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {v.options.map(o => <button key={o.id} style={{ ...btn(o.id !== v.def), textAlign: 'left' }} disabled={o.usd > g.game.money} title={o.hint} onClick={() => setSaid(g.answerChain(o.id))}>{o.label}{o.usd > g.game.money ? ' (cannot afford)' : ''}<span style={{ color: DIM, fontSize: 12 }}> {o.hint}</span></button>)}
      </div>
      <div style={{ color: DIM, fontSize: 12, marginTop: 3 }}>{v.daysLeft} {v.daysLeft === 1 ? 'day' : 'days'} to decide. Silence is an answer: {v.options.find(o => o.id === v.def)?.label.toLowerCase()}.</div>
    </div>
  );
}

/** Cash into survival at punishing prices, once the ordinary ways are gone (sim/lastResort.ts). Shown only when something can be bought or has been. */
export function LastResort() {
  const g = useGameStore();
  const game = g.game, w = wealthOf(game);
  const freight = freightProblem(game), merc = mercHireProblem(game);
  const caps = openCaptives(game).filter(c => c.known !== 'dead' && !w.bought.includes(c.pid));
  const live = !freight || !merc || caps.length > 0 || w.spent > 0;
  if (!live) return null;
  const name = (pid: string) => game.people.find(p => p.id === pid)?.first ?? 'them';
  return (
    <div data-testid="last-resort">
      <Hint more="When the shops, the bank and the agencies are gone, money still buys a way out, at a steep price: a convoy of canned food, a month of hired guns, a broker for a person a crew is holding. Each has a cap, and a broker can fail.">Last resorts: cash for survival, at a steep price.</Hint>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 3 }}>
        <span style={{ color: DIM }}>Food convoy (30 days)</span>
        <button style={btn(!freight)} disabled={!!freight} title={freight ?? `A hauler brings a month of canned food in ${6} days`} onClick={() => g.buyFreight()}>{usd(freightQuote(game))}</button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 3 }}>
        <span style={{ color: DIM }}>Hired gun (30 days)</span>
        <button style={btn(!merc)} disabled={!!merc} title={merc ?? 'A contract guard on the gate for a month, paid up front'} onClick={() => g.hireMerc()}>{usd(mercQuote(game))}</button>
      </div>
      {caps.map(c => { const why = buyoutProblem(game, c.pid); return (
        <div key={c.pid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 3 }}>
          <span style={{ color: DIM }}>Broker for {name(c.pid)}</span>
          <button style={btn(!why)} disabled={!!why} title={why ?? 'One try. If it fails the money is gone and the crew will not deal again.'} onClick={() => g.buyOutCaptive(c.pid)}>{usd(buyoutQuote(game, c.pid))}</button>
        </div>); })}
    </div>
  );
}

/** The repair-season rows for the Paperwork panel. */
export function SeasonWork() {
  const g = useGameStore();
  const game = g.game, k = sinksOf(game), why = hireProblem(game);
  const day = Math.floor(game.clock.t);
  const fuel = fuelIndex(game.seed, day), ammo = ammoIndex(game.seed, day);
  return (
    <div data-testid="season-work">
      {k.last
        ? <Row label="Last repair bill" value={`${usd(k.last.parts)} (${usd(k.last.paid)} paid)`} title="Parts for roofs, siding, systems and vehicles, and fence lines on land beyond the home forty, billed at the start of each season from the second year. Capped at a tenth of the savings; the rest is done by hand." />
        : <Hint more="From the second year, the place wants parts at the start of each season: roofs, siding and systems, vehicle parts, and fence lines on land beyond the home forty. It also leaves hours of work on the roster. Pay for the work to be hired out, or do it yourselves.">Repair bills start in the second year.</Hint>}
      {k.owed > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 3 }}>
        <span style={{ color: DIM }}>Season work owed: about {pluralize(Math.round(k.owed), 'hour')}</span>
        <button style={btn(!why)} disabled={!!why} title={why ?? `A contractor takes it off the roster: ${usd(hireCost(game))}`} onClick={() => g.hireHelp()}>Hire help ({usd(hireCost(game))})</button>
      </div>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 3 }}>
        <span style={{ color: DIM }}>Hire help each season: {k.auto ? 'on' : 'off'}</span>
        <button style={btn()} title="Hires the season's work out by itself once the savings cover it four times over" onClick={() => g.setAutoHire(!k.auto)}>{k.auto ? 'Turn off' : 'Turn on'}</button>
      </div>
      {k.toll > 0 && <Row label="Standing toll" value={`${usd(k.toll)}/yr`} title="The fee agreed with the warlord's envoy. Billed each fall." />}
      {Math.abs(fuel - 1) > 0.02 || Math.abs(ammo - 1) > 0.02 ? <Row label="Fuel and ammo" value={`fuel ${fuel >= 1 ? 'up' : 'down'} ${Math.round(Math.abs(fuel - 1) * 100)}%, ammo ${ammo >= 1 ? 'up' : 'down'} ${Math.round(Math.abs(ammo - 1) * 100)}%`} title="The going rate drifts year to year against the start; fuel is also part of every delivered order's price." /> : null}
    </div>
  );
}
