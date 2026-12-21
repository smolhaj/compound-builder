/**
 * Finishes and furnishing in the HUD (docs/buildkit/buildkit-pass.md): a swatch picker for a piece's walls and roof
 * (sim/finishes.ts), the placing card that shows it while a house or outbuilding is armed, and the selected building's
 * Look and Furnishing section. A finish is only a look: it changes no price, strength or time.
 */
import { useGameStore } from '../../store/gameStore';
import { useWorldStore } from '../../store/worldStore';
import { ROOF_FINISHES, ROOF_ORDER, WALL_FINISHES, WALL_ORDER, finishWords, isFinishable, roofChoices, wallChoices, type Finish, type RoofFinish, type WallFinish } from '../../sim/finishes';
import { FURNISH_SETS, ROOM_KITS, SET_COMFORT, SET_COST, SET_DEF, furnishProblem, setsOf, takesSets } from '../../sim/furnishSets';
import { suggestedWords } from '../../sim/roomJobs';
import type { FurnishSet } from '../../sim/furnishSetDefs';
import { agesLook, ageOf, ageWords } from '../../sim/buildingAge';
import { KIT } from '../../game/buildkit/kit';
import { ROOF_MAT, WALL_MAT, swatchOf } from '../../game/buildkit/finishMaterials';
import { isFinished } from '../../sim/construction';
import { Note, Row, Section } from './common';
import { DIM, btn } from './style';
import { T, tv } from './tokens';

/** One swatch: wide enough for its first word ("Fieldstone", "Standing") at 12 px, the HUD's smallest type; the row wraps. */
const SW_W = 68, SW_H = 46;

function Swatch({ mat, label, on, onPick, testid }: { mat: string; label: string; on: boolean; onPick: () => void; testid: string }) {
  const url = swatchOf(mat as Parameters<typeof swatchOf>[0]);
  return <button type="button" data-testid={testid} aria-pressed={on} title={label} onMouseDown={e => e.preventDefault()} onClick={onPick}
    style={{ cursor: 'pointer', padding: 0, width: SW_W, height: SW_H, borderRadius: 6, border: `2px solid ${on ? '#d8c9a0' : 'rgba(255,255,255,0.18)'}`, background: url ? `center / cover url(${url})` : '#3a3d34', color: '#eee', fontSize: 12, lineHeight: 1.1, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', overflow: 'hidden' }}>
    <span style={{ background: 'rgba(10,10,8,0.72)', width: '100%', padding: '1px 0', fontSize: 12, whiteSpace: 'nowrap' }}>{label.split(/[ -]/)[0]}</span>
  </button>;
}

/** The two rows of swatches for one kind: walls, then roof. `None` is "as designed". */
export function FinishPicker({ kind, value, onChange }: { kind: string; value: Finish; onChange: (f: Finish) => void }) {
  const walls = wallChoices(kind), roofs = roofChoices(kind);
  const wallOf = (id: WallFinish) => WALL_MAT[id], roofOf = (id: RoofFinish) => ROOF_MAT[id];
  return <div data-testid="finish-picker" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    {walls.length > 0 && <div>
      <div style={{ color: DIM, fontSize: 12, marginBottom: 2 }}>Walls: {value.wall ? WALL_FINISHES[value.wall].name : 'as designed'}</div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        <button type="button" data-testid="finish-wall-none" aria-pressed={!value.wall} onMouseDown={e => e.preventDefault()} onClick={() => onChange({ ...value, wall: undefined })} style={{ ...btn(!value.wall), width: SW_W, height: SW_H, padding: 0, fontSize: 12, lineHeight: 1.1 }}>As designed</button>
        {WALL_ORDER.filter(w => walls.includes(w)).map(w => <Swatch key={w} testid={`finish-wall-${w}`} mat={wallOf(w)} label={WALL_FINISHES[w].name} on={value.wall === w} onPick={() => onChange({ ...value, wall: w })} />)}
      </div>
    </div>}
    {roofs.length > 0 && <div>
      <div style={{ color: DIM, fontSize: 12, marginBottom: 2 }}>Roof: {value.roof ? ROOF_FINISHES[value.roof].name : 'as designed'}</div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        <button type="button" data-testid="finish-roof-none" aria-pressed={!value.roof} onMouseDown={e => e.preventDefault()} onClick={() => onChange({ ...value, roof: undefined })} style={{ ...btn(!value.roof), width: SW_W, height: SW_H, padding: 0, fontSize: 12, lineHeight: 1.1 }}>As designed</button>
        {ROOF_ORDER.filter(r => roofs.includes(r)).map(r => <Swatch key={r} testid={`finish-roof-${r}`} mat={roofOf(r)} label={ROOF_FINISHES[r].name} on={value.roof === r} onPick={() => onChange({ ...value, roof: r })} />)}
      </div>
    </div>}
  </div>;
}

/** While a house or outbuilding is armed: choose its look before staking it. Low on the left like the dome card. */
export function FinishCard() {
  const tool = useGameStore(g => g.tool), pick = useGameStore(g => g.finishPick), setPick = useGameStore(g => g.setFinishPick);
  const scale = useWorldStore(w => w.uiScale), hidden = useWorldStore(w => w.hudHidden);
  const decisionUp = useGameStore(g => !!g.game.gate.pending);   // (playthru 82) the palette sat on top of a neighbors-at-the-door card (z 17 over its 12) and hid its text
  if (!tool || hidden || decisionUp || !isFinishable(tool)) return null;
  return <div data-testid="finish-card" role="group" aria-label="Look of the walls and roof" style={{ position: 'fixed', left: 12, bottom: 78 * scale, transform: `scale(${scale})`, transformOrigin: 'bottom left', zIndex: 17, width: 292,
    boxSizing: 'border-box', padding: T.space[3], background: 'rgba(20,22,18,0.95)', color: tv.color('text'), border: `1px solid ${T.color.lineStrong}`, borderRadius: tv.radius('panel'), boxShadow: tv.shadow(2),
    fontFamily: tv.font('family'), fontSize: tv.font('sm'), lineHeight: T.lineHeight.body, display: 'flex', flexDirection: 'column', gap: T.space[2] }}>
    <div style={{ fontSize: tv.font('title'), fontWeight: T.weight.semi }}>{KIT[tool].name}: walls and roof</div>
    <FinishPicker kind={tool} value={pick} onChange={setPick} />
    <div style={{ color: tv.color('dim'), fontSize: tv.font('fine') }}>A look only: the price, the hours and the strength do not change. You can change it later from the building. Click places it, R turns it.</div>
  </div>;
}

/** The selected building: its look, and (in a finished home) the furnishing sets. */
export function LookSection({ id }: { id: string }) {
  const game = useGameStore(g => g.game), setFinish = useGameStore(g => g.setFinish), furnishSet = useGameStore(g => g.furnishSet), furnishAll = useGameStore(g => g.furnishAll);
  const st = game.structures.find(s => s.id === id);
  if (!st) return null;
  const canLook = isFinishable(st.kind), canFurnish = takesSets(st.kind);
  if (!canLook && !canFurnish) return null;
  const have = new Set(setsOf(st));
  return <Section title="Look and furnishing">
    {agesLook(st.kind) && isFinished(st) && <Row label="Age" value={ageWords(ageOf(game, st))} />}
    {canLook && <>
      <Row label="Walls and roof" value={finishWords(st.finish) ?? 'as designed'} />
      <FinishPicker kind={st.kind} value={st.finish ?? {}} onChange={f => setFinish(st.id, f)} />
      <Note>A look only; changing it is free and changes no price or strength.</Note>
    </>}
    {canFurnish && (isFinished(st)
      ? <div data-testid="furnish-sets" style={{ marginTop: 6 }}>
          <div style={{ color: DIM, fontSize: 12 }}>Furnishing: beds and the stove come with the house; a set or a room kit adds the rest. One bundle of lumber each; each lifts the mood a tenth of a point (the main home, four at most).</div>
          {([...FURNISH_SETS, 'rooms', ...ROOM_KITS] as Array<FurnishSet | 'rooms'>).map(f => {
            if (f === 'rooms') return <div key="rooms" style={{ color: DIM, fontSize: 12, marginTop: 6 }}>Rooms by use: each with its own furniture, same price and mood as a set.</div>;
            const on = have.has(f), why = on ? null : furnishProblem(game, st, f);
            return <div key={f} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, padding: '2px 0' }}>
              <span title={SET_DEF[f].blurb}>{SET_DEF[f].name}{why && !on ? <span style={{ color: DIM, fontSize: 12 }}> ({why})</span> : null}</span>
              <button style={{ ...btn(on), opacity: why && !on ? 0.55 : 1 }} disabled={!!why && !on} data-testid={`furnish-${f}`} title={on ? 'Take it out (the lumber is not given back)' : `${SET_DEF[f].blurb} Costs ${SET_COST.lumber} bundle of lumber; +${SET_COMFORT} comfort`} onClick={() => furnishSet(st.id, f, !on)}>{on ? 'In: take out' : 'Put in'}</button>
            </div>;
          })}
          <div style={{ color: DIM, fontSize: 12, marginTop: 4 }} data-testid="furnish-suggest">This home suggests: {suggestedWords(game, st)}.</div>
          <button style={{ ...btn(), width: '100%', marginTop: 4 }} data-testid="furnish-all" onClick={() => furnishAll(st.id)}>Furnish what fits</button>
        </div>
      : <Note>Furnishing sets can go in once the house is finished.</Note>)}
  </Section>;
}
