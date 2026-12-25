/**
 * Supplies → Pantry: the stores item by item (sim/pantry.ts), how many days
 * of each, what's close to its date, what the family is eating and what
 * the diet is doing to them.
 */
import type { ReactNode } from 'react';
import type { GameState } from '../sim/state';
import { dietEffects, eatingLine, FOOD, foodMany, pantryRows, type FoodItemId, type PantryRow } from '../sim/pantry';
import { needOf } from '../sim/needs';
import { daysCapped } from '../sim/words';
import { Hint } from './hud/common';

const DIM = 'rgba(238,238,238,0.72)';
const TONE = { good: '#a8d080', warn: '#f0c070', bad: '#f08060' } as const;
const h3 = { margin: '0 0 4px', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, opacity: 0.65, fontWeight: 600 } as const;

/** The unit a row is counted in. */
function unitWord(id: FoodItemId, n: number): string {
  const it = FOOD[id], one = Math.abs(n - 1) < 0.05;
  const w = id === 'home_canned' ? 'case' : id === 'honey' || id === 'oil' ? 'jug' : it.prop === 'bucket' ? 'bucket' : it.prop === 'can10' ? (id === 'coffee' ? 'can' : '#10 can') : it.prop === 'sack' || it.prop === 'bag' ? (id === 'smoked_meat' ? 'bundle' : 'bag') : it.prop === 'pack' ? 'box' : 'case';
  return one ? w : w + (/[sx]$/.test(w) ? 'es' : 's');
}
const amount = (r: PantryRow) => `${r.units >= 10 ? Math.round(r.units) : r.units >= 1 ? r.units.toFixed(1).replace(/\.0$/, '') : r.units.toFixed(2)} ${unitWord(r.id, r.units)}`;
const span = (d: number) => !isFinite(d) ? '—' : d >= 365 ? `${(d / 365).toFixed(d >= 3650 ? 0 : 1)} yr` : d >= 60 ? `${Math.round(d / 30)} mo` : `${Math.max(0, Math.round(d))} d`;

export function PantryPanel({ game }: { game: GameState }): ReactNode {
  const need = game.people.reduce((a, p, i) => a + (game.personState[i]?.needs?.died == null ? needOf(p) : 0), 0);
  const rows = pantryRows(game, need);
  const fromStores = game.food?.fromStores ?? true;
  const diet = dietEffects(game, fromStores);
  const soon = rows.filter(r => r.tone !== 'good');
  return <div style={{ marginBottom: 10 }}>
    <div style={h3}>Pantry</div>
    <div style={{ fontSize: 12, lineHeight: 1.35, margin: '0 0 4px' }}><span style={{ color: DIM }}>What we're eating:</span> {eatingLine(game)}</div>
    {rows.length === 0 && <div style={{ fontSize: 12, color: DIM }}>No food stored. Buy food in the shop (Food tab).</div>}
    {rows.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 72px 40px auto', columnGap: 8, rowGap: 1, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
      <span style={{ color: DIM }}>item</span><span style={{ color: DIM, textAlign: 'right' }}>have</span><span style={{ color: DIM, textAlign: 'right' }}>days</span><span style={{ color: DIM, textAlign: 'right' }}>keeps</span>
      {rows.map(r => <PantryLine key={r.id} r={r} />)}
    </div>}
    {soon.length > 0 && <Hint tone={soon.some(r => r.tone === 'bad') ? 'bad' : 'warn'} more={game.disaster.tracks.stores >= 0.5 ? 'Long-expired food gets thrown out and bought fresh while the stores sell; rotating keeps it young.' : 'Old food is still food: it gives less, and now and then makes someone sick.'}>
      {soon.slice(0, 3).map(r => `${FOOD[r.id].name.split(',')[0]} ${r.left <= 0 ? `${foodMany(r.id) ? 'are past their' : 'is past its'} date${r.value < 0.995 ? ` (worth ${Math.round(r.value * 100)}%)` : ' (still good)'}` : `${foodMany(r.id) ? 'have' : 'has'} ${span(r.left)} left`}`).join('; ')}.</Hint>}
    {(() => { const old = rows.filter(r => r.left <= 0 && FOOD[r.id].kcal > 0); return old.length > 0 && <div style={{ fontSize: 12, color: DIM }}>Past date: {(Math.round(old.reduce((a, r) => a + r.kcal, 0) / 1000) * 1000).toLocaleString('en-US')} Calories{old.some(r => r.value < 0.995) ? `, worth about ${(Math.round(old.reduce((a, r) => a + r.kcal * r.value, 0) / 1000) * 1000).toLocaleString('en-US')}` : ', all still good'}.</div>; })()}
    {diet.notes.length > 0 && <Hint tone={diet.notes.some(n => n.tone === 'bad') ? 'bad' : diet.notes.some(n => n.tone === 'warn') ? 'warn' : undefined} more={diet.notes.map((n, i) => <div key={i} style={{ margin: '2px 0', color: n.tone === 'good' ? DIM : TONE[n.tone] }}>{n.text}</div>)}>{diet.notes[0].text.length > 80 ? diet.notes[0].text.slice(0, 78).replace(/[ ,;:]+\S*$/, '') + '…' : diet.notes[0].text}{diet.notes.length > 1 ? ` (+${diet.notes.length - 1})` : ''}</Hint>}
  </div>;
}

function PantryLine({ r }: { r: PantryRow }) {
  const it = FOOD[r.id];
  return <>
    <span title={it.unit} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.name.split(',')[0]}</span>
    <span style={{ textAlign: 'right' }}>{amount(r)}</span>
    <span style={{ textAlign: 'right', color: DIM }}>{it.kcal > 0 ? daysCapped(r.days) : r.days < 1e5 ? daysCapped(r.days) : '—'}</span>
    <span style={{ textAlign: 'right', color: TONE[r.tone], whiteSpace: 'nowrap' }} title={r.left <= 0 ? 'Past its best-by date: still edible, worth less, a small risk of food poisoning' : undefined}>{r.left <= 0 ? `${span(-r.left)} over · ${Math.round(r.value * 100)}%` : span(r.left)}</span>
  </>;
}
