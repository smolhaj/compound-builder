/** The county fair on the Farm season page: what is on the sheet, and the ribbons the place has won (sim/countyFair.ts). */
import type { GameState } from '../sim/state';
import { dayIndex } from '../sim/state';
import { useGameStore } from '../store/gameStore';
import { reopenNotice, type Ribbon } from '../sim/countyFair';
import { ENTRIES } from '../sim/fairEntries';
import { listText, pluralize, possessive } from '../sim/words';
import { Group, Note } from './hud/common';
import { btn, DIM } from './hud/style';
import { Rosette } from './felt/Rosette';

const line = (r: Ribbon) => `${r.year}: ${possessive(r.name)} ${ENTRIES[r.entry].noun.replace(/^the /, '')}${r.best ? ', best of show' : ''}`;
export function FairSection({ game }: { game: GameState }) {
  const act = useGameStore(s => s.money), f = game.fair;
  if (!f || (f.at === undefined && !f.ribbons.length && !f.went)) return null;
  const days = f.at !== undefined ? f.at - dayIndex(game.clock.t) : null, rs = [...f.ribbons].reverse(), n = (p: 1 | 2 | 3) => f.ribbons.filter(r => r.place === p).length;
  return <Group id="fair" title="County fair" extra={days !== null ? (days > 0 ? `in ${pluralize(days, 'day')}` : 'today') : `${pluralize(f.ribbons.length, 'ribbon')}`}>
    {days !== null && !f.out && <>
      <div style={{ fontSize: 12.5 }}>{f.plan?.go ? `Going${f.plan.entries.length ? `, with ${listText(f.plan.entries.map(id => ENTRIES[id].name.toLowerCase()))}` : ' to look'}.` : 'Staying home this year.'}</div>
      <button style={{ ...btn(), margin: '4px 0' }} onClick={() => act(d => reopenNotice(d))}>{f.plan?.go ? 'Change the sheet' : 'Go after all'}</button>
    </>}
    {rs.length > 0 ? <>
      <div style={{ fontSize: 12, color: DIM, margin: '4px 0' }}>{n(1)} blue, {n(2)} red, {n(3)} white, from {pluralize(f.went, 'fair')}. They hang in the biggest house.</div>
      {rs.slice(0, 8).map((r, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5 }}><Rosette kind={r.best ? 'best' : r.place === 1 ? 'blue' : r.place === 2 ? 'red' : 'white'} size={16} />{line(r)}</div>)}
    </> : f.went > 0 && <Note>No ribbons yet. A better hand, fresher jars and a bred line of animals are what the judge looks for.</Note>}
  </Group>;
}
