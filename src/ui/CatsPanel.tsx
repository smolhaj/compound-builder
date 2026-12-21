/**
 * Family → Dogs page, below the dogs: the cats (sim/catCare.ts). A line per cat: how it is, where it lives (house or barn), a vet button with the price, and
 * what the working cats do for the sacks (the mouse loss they cut).
 */
import type { CSSProperties, ReactNode } from 'react';
import { useGameStore } from '../store/gameStore';
import { dayIndex, type GameState } from '../sim/state';
import { CAT_COATS, CAT_TRAIT_TEXT, CATS, catAgeText, catBond, catCoat, catStage, catVetNeed, livingCats, miceFactor, setCatHome, vetCat, type Cat } from '../sim/catCare';
import { clinicOpen } from '../sim/pets';

const DIM = 'rgba(238,238,238,0.72)', LINE = 'rgba(255,255,255,0.14)';
const TONE = { good: '#a8d080', warn: '#f0c070', bad: '#f08060' } as const;
const btn = (on = false): CSSProperties => ({ padding: '3px 7px', borderRadius: 6, border: 0, cursor: 'pointer', background: on ? '#d8c9a0' : '#3a3d34', color: on ? '#1c1d18' : '#eee', fontSize: 12 });
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

function CatRow({ game, c }: { game: GameState; c: Cat }) {
  const money = useGameStore(s => s.money);
  const day = dayIndex(game.clock.t), need = catVetNeed(c, day), st = catStage(c, day);
  const b = catBond(c), who = b.id ? game.people.find(p => p.id === b.id) : null;
  const coat = CAT_COATS[c.tone % CAT_COATS.length];
  const bad = c.hunger > 60 || c.health < 40;
  const price = clinicOpen(game) ? ` ($${CATS.FEE.exam}+)` : '';
  return <div style={{ padding: '5px 0', borderBottom: `1px solid ${LINE}` }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
      <span title={CAT_TRAIT_TEXT[c.trait]}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 5, background: hex(coat.body), border: `2px solid ${hex(coat.trim)}`, marginRight: 6, verticalAlign: -1 }} /><b>{c.name}</b></span>
      <span style={{ color: bad ? TONE.bad : c.mood >= 65 ? TONE.good : DIM }}>{bad ? 'unwell' : c.mood >= 65 ? 'purring' : 'content'}</span>
    </div>
    <div style={{ color: DIM, fontSize: 12 }}>{catCoat(c)} cat, {c.sex === 'f' ? 'female' : 'male'}, {catAgeText(c, day)}{st === 'kitten' ? ' (kitten)' : st === 'old' ? ' (old)' : ''} · {c.trait} · {c.home === 'barn' ? 'lives in the barn' : 'lives in the house'}{who ? ` · ${who.first}'s favorite` : ''}</div>
    {(bad || need || c.chronic) && <div style={{ fontSize: 12, color: bad ? TONE.bad : TONE.warn, marginTop: 2 }}>{[c.hunger > 60 ? 'hungry' : '', c.health < 40 ? 'unwell' : '', need ? `vet: ${need}` : ''].filter(Boolean).join(' · ')}</div>}
    <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
      <button style={btn(!!need)} title={need ? `Treat, vaccinate, worm: ${need}. A clinic bill while the town is open; otherwise a dose of the vet kit or the medicine shelf.` : 'Nothing needed now'} onClick={() => money(g => vetCat(g, c.id))}>Vet{price}</button>
      <button style={btn()} title={c.home === 'barn' ? 'Bring it into the house: safer, a house cat mouses less (0.7 of a barn cat).' : 'Let it live in the barn: it mouses best there, and it runs more risks (fights, owls, the road).'} onClick={() => money(g => setCatHome(g, c.id, c.home === 'barn' ? 'house' : 'barn'))}>{c.home === 'barn' ? 'Bring inside' : 'To the barn'}</button>
    </div>
  </div>;
}

export function CatsPanel({ game }: { game: GameState }): ReactNode {
  const openShop = useGameStore(s => s.openShop);
  const cats = livingCats(game);
  const h3: CSSProperties = { margin: '8px 0 4px', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, opacity: 0.65, fontWeight: 600 };
  if (!cats.length) return <div style={{ marginBottom: 10 }}>
    <div style={h3}>Cats</div>
    <div style={{ color: DIM, fontSize: 12, lineHeight: 1.5 }}>No cats. A cat keeps mice off the sacks, the seed and the feed ($45 in the shop), and needs a vet and a bag of kibble a year.</div>
    <button style={{ ...btn(), marginTop: 4 }} onClick={() => openShop(true, 'household')}>Find a cat in the shop (Medical & household)</button>
  </div>;
  const cut = Math.round((1 - miceFactor(game)) * 100);
  return <div style={{ marginBottom: 10 }}>
    <div style={h3}>Cats ({cats.length})</div>
    <div style={{ fontSize: 12, color: DIM }} title="Working cats (grown, well, fed) cut the mouse losses in the sacks, seed, fresh food and feed: one by about a third, two by half, three by 58 percent.">Mouse losses cut by {cut}% · {game.stock.kibble > 0.01 ? `${Math.floor(game.stock.kibble * 63000 / CATS.KCAL / cats.length)} days of kibble` : 'eats the family\'s scraps'}</div>
    {cats.map(c => <CatRow key={c.id} game={game} c={c} />)}
  </div>;
}
