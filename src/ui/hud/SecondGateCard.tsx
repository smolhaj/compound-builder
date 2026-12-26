/**
 * "A second gate on the side road": shown only on a corner lot, under the first drive. It says what a second gate gives and what it costs
 * before the price, shows a few places along the side line (hover draws the drive), and once the gate stands offers to close it up again.
 * Numbers and rules from sim/secondGate.ts.
 */
import { useEffect, useMemo, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { CLOSE_USD, secondGateOptions, sideWord, suggestedSide } from '../../sim/secondGate';
import { cornerSide, entrance2Range } from '../../sim/sideRoad';
import { countyWorks } from '../../sim/paperwork';
import { setSidePreview } from '../../game/roadPreview';
import { DIM, TONE, btn, usd } from './style';
import { pluralize } from '../../sim/words';
import { lengthText } from '../../sim/units';
import { PARCEL_SIZE } from '../../game/parcel/parcelTerrain';

export function SecondGateCard() {
  const game = useGameStore(s => s.game), order = useGameStore(s => s.orderSecondGate), close = useGameStore(s => s.closeSecondGate);
  const [open, setOpen] = useState(false), [msg, setMsg] = useState<string | null>(null), [sure, setSure] = useState(false);
  const e = game.site.entrance2, can = !!cornerSide(game.site) && !!entrance2Range(game.site), works = countyWorks(game);
  // (each place is a road plan: made when the card is opened, and again only when what it has to go round changes)
  const laid = game.structures.map(s => `${s.id}${s.x},${s.z},${s.rot}`).join(';');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const options = useMemo(() => (open && can && !e ? secondGateOptions(game) : []), [open, can, e, laid, works, game.seed, game.site.id]);
  useEffect(() => () => setSidePreview(null), []);
  if (!can) return null;
  const word = sideWord(game.site);
  if (!game.site.improvements.drive) return <div style={{ color: DIM, fontSize: 12, marginTop: 4 }}>Corner lot: once the drive is in, you can open a second gate on the {word} road.</div>;
  if (e && e.due !== null) return <div data-testid="second-gate" style={{ color: DIM, fontSize: 12, marginTop: 4 }}>Second gate on the {word} road: ready in {pluralize(Math.max(1, Math.ceil(e.due - game.clock.t)), 'day')}.</div>;
  if (e) return (
    <div data-testid="second-gate" style={{ marginTop: 4 }}>
      <div style={{ color: DIM, fontSize: 12, lineHeight: 1.35 }}>A second gate stands on the {word} road. Half as many people again pass the place, and a raid may come this way: put a tower over each gate and bollards at each.</div>
      <button style={{ ...btn(sure), marginTop: 4 }} title={`Rip the second drive and take its gates out of the walls (${usd(CLOSE_USD)}). Opening it again costs the full price.`}
        onClick={() => { if (!sure) { setSure(true); return; } setSure(false); const why = close(); setMsg(why ? `Not now: ${why}.` : null); }}>{sure ? `Close it up for ${usd(CLOSE_USD)}?` : 'Close up the second gate'}</button>
      {msg && <div style={{ color: DIM, fontSize: 12 }}>{msg}</div>}
    </div>
  );
  const best = suggestedSide(options);
  return (
    <div data-testid="second-gate" style={{ marginTop: 4 }}>
      <button style={btn(open)} onClick={() => { setOpen(!open); setMsg(null); setSidePreview(null); }}>{open ? 'Hide the second gate' : `Open a second gate on the ${word} road`}</button>
      {open && (
        <div style={{ marginTop: 4, display: 'grid', gap: 5 }} onMouseLeave={() => setSidePreview(null)}>
          <div style={{ color: DIM, fontSize: 12, lineHeight: 1.35 }}>Deliveries and visitors take the nearer gate. The cost: half as many people again pass your line, and raiders can come by this road too. With two gates to watch you see a crew later, until a tower stands over the gate it uses, and each gate needs its own bollards.</div>
          {options.map((o, i) => (
            <div key={o.x} onMouseEnter={() => setSidePreview(o.problem ? null : o.plan.plan.pts.map(p => [p.x, p.z] as [number, number]))} style={{ padding: '5px 7px', borderRadius: 6, background: 'rgba(255,255,255,0.05)', border: i === best ? `1px solid ${TONE.good}` : '1px solid transparent' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                {o.problem ? <span style={{ color: DIM }}>No drive here: {o.problem}</span> : <span><b>{usd(o.usd)}</b> <span style={{ color: DIM }}>· {pluralize(o.days, 'day')} · {lengthText((PARCEL_SIZE - o.x) * 6)} from the corner</span></span>}
                {i === best && <span style={{ color: TONE.good, fontSize: 12 }}>Suggested</span>}
              </div>
              {!o.problem && <div style={{ color: DIM, fontSize: 12, lineHeight: 1.35, marginTop: 2 }}>{o.note}.</div>}
              {!o.problem && <button style={{ ...btn(i === best && game.money >= o.usd), marginTop: 4 }} disabled={game.money < o.usd} title={game.money < o.usd ? 'not enough money' : 'The crew starts at once'}
                onClick={() => { const why = order(o.x); setMsg(why ? `Not now: ${why}.` : null); if (!why) setSidePreview(null); }}>Build it here</button>}
            </div>
          ))}
          {msg && <div style={{ color: DIM, fontSize: 12 }}>{msg}</div>}
        </div>
      )}
    </div>
  );
}
