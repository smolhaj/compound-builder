/**
 * Family → Family plan (sim/commsPlan.ts): where the family meets and how it reaches its absent people. One folded card:
 * a button to agree the defaults, two rally points, the contact order with up and down buttons, who is away and whether
 * they can be reached, and what the plan would do if it hit now. Standard only.
 */
import { awayForSeason } from '../sim/familyChoices';
import { useGameStore } from '../store/gameStore';
import { isStandard } from '../sim/schoolCore';
import {
  agreePlan, awayRoster, COMMS, FAR_LABEL, farName, farOk, methodStatus, MODE_NAME, moveSlot, NEAR_LABEL, NEAR_NAME, setContact, setFar, setNear, SLOT_NAME, wouldDo,
  type FarPoint, type NearPoint,
} from '../sim/commsPlan';
import { Group, Note, Row } from './hud/common';
import { btn, DIM, TONE } from './hud/style';

const NEARS: NearPoint[] = ['gate', 'house', 'road'];
const FARS: FarPoint[] = ['town_house', 'neighbor', 'cache', 'none'];

export function CommsPlanCard() {
  const g = useGameStore();
  const game = g.game, plan = game.commsPlan;
  if (!isStandard(game) || game.people.length < 2) return null;
  const miles = game.weekend?.mode === 'split' ? game.weekend.driveMiles : 12;
  const away = awayRoster(game);
  const say = wouldDo(game, miles);
  const bad = away.filter(a => a.standing !== 'reachable').length;
  const extra = !plan ? 'no plan agreed' : bad ? `${bad} out of touch` : away.length ? 'all reachable' : 'agreed';
  const act = (op: (d: typeof game) => string | null) => g.daily(op);
  return <Group id="comms-plan" title="Family plan" extra={extra} defaultOpen={!plan}>
    {!plan
      ? <>
        <Note>Nobody has agreed where to meet or how to reach each other. If it hits while someone is away, they will only try a phone call, and gathering takes longer and the road home is rougher.</Note>
        <button style={{ ...btn(), width: '100%', marginBottom: 3 }} title="Meet at the gate, a far place if there is one, call first, then radio, then a note, then send a runner" onClick={() => act(d => agreePlan(d))}>Agree on a plan</button>
      </>
      : <>
        <Row label="Meet near" value={<span style={{ display: 'flex', gap: 3 }}>{NEARS.map(n => <button key={n} style={btn(plan.near === n)} title={`Everyone heads for ${NEAR_NAME[n]}; a note is left there`} onClick={() => act(d => setNear(d, n))}>{NEAR_LABEL[n].replace('The ', '')}</button>)}</span>} />
        <div style={{ color: DIM, fontSize: 12, margin: '2px 0' }}>Meet far (if the place is not safe)</div>
        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', marginBottom: 3 }}>
          {FARS.map(f => <button key={f} style={{ ...btn(plan.far === f), opacity: f !== 'none' && !farOk(game, f) ? 0.45 : 1 }} disabled={f !== 'none' && !farOk(game, f)} title={f === 'none' ? 'No far place agreed' : farOk(game, f) ? farName(game, f) : 'Not available right now'} onClick={() => act(d => setFar(d, f))}>{FAR_LABEL[f]}</button>)}
        </div>
        <div style={{ color: DIM, fontSize: 12, margin: '2px 0' }}>Reach each other, in order</div>
        {plan.order.map((m, i) => {
          const st = methodStatus(game, m, miles);
          return <div key={m} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '1px 0' }} title={st.why}>
            <span style={{ color: DIM, width: 84, flex: 'none' }}>{SLOT_NAME[i]}</span>
            <span style={{ flex: 1 }}>{MODE_NAME[m]} <span style={{ color: st.ok ? TONE.good : TONE.warn, fontSize: 12 }}>{st.ok ? 'works now' : st.why}</span></span>
            <button style={{ ...btn(), padding: '0 6px', opacity: i === 0 ? 0.4 : 1 }} disabled={i === 0} aria-label={`Move ${MODE_NAME[m]} up`} onClick={() => act(d => moveSlot(d, i, -1))}>▲</button>
            <button style={{ ...btn(), padding: '0 6px', opacity: i === plan.order.length - 1 ? 0.4 : 1 }} disabled={i === plan.order.length - 1} aria-label={`Move ${MODE_NAME[m]} down`} onClick={() => act(d => moveSlot(d, i, 1))}>▼</button>
          </div>;
        })}
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '4px 0', cursor: 'pointer' }} title={`A relative out of the area that everyone calls. Calls get through on a jammed line (phone track ${COMMS.PHONE_CELL_CONTACT} instead of ${COMMS.PHONE_CELL}), and they relay word of the roads.`}>
          <input type="checkbox" checked={plan.contact} onChange={e => act(d => setContact(d, e.target.checked))} /> An out-of-area contact everyone calls
        </label>
      </>}
    <div style={{ color: DIM, fontSize: 12, margin: '4px 0 1px' }}>Who is away</div>
    {away.length === 0
      ? <Note>{awayForSeason(game).length ? `Everyone else is on the place. ${awayForSeason(game).map(p => p.first).join(' and ')} ${awayForSeason(game).length > 1 ? 'are' : 'is'} away for a season, and is driven home the day trouble comes.` : 'Everyone is on the place.'}</Note>
      : away.map(a => <Row key={a.id} label={<span>{a.name} <span style={{ opacity: 0.7 }}>· {a.where}</span></span>} value={<span style={{ color: a.standing === 'reachable' ? TONE.good : a.standing === 'overdue' ? TONE.bad : TONE.warn }}>{a.standing}{a.via ? ` (${MODE_NAME[a.via].toLowerCase()})` : ''}</span>} title={a.note} />)}
    <Note>If it hit now, with people {miles} miles out: {say.now}. With the phones down: {say.dark}.</Note>
  </Group>;
}
