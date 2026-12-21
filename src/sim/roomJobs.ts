/**
 * What a home's rooms are for (docs/buildkit/room-kits.md): ranks the furnishing sets and room kits by the job this home is
 * doing, so "Furnish what fits" puts in the kitchen and the bunk room before a sitting room when the family is crowded, the
 * schoolroom corner when there are children and no schoolroom, the gun room only when the place owns guns, and so on.
 * Pure, read-only: it reads the state and changes nothing, and it adds no rule (price and comfort are the sets' own).
 */
import { KIT } from '../game/buildkit/kit';
import { ALL_SETS, SET_DEF, type FurnishSet } from './furnishSetDefs';
import { isFinished } from './construction';
import type { GameState, Structure } from './state';

const standing = (s: GameState, kinds: readonly string[]): boolean => s.structures.some(x => kinds.includes(x.kind) && isFinished(x));

/** How much this home wants each set: 0 = not suggested (the kit is still there to pick by hand). */
export function setWants(s: GameState, st: Pick<Structure, 'kind'>): Record<FurnishSet, number> {
  const sleeps = KIT[st.kind]?.sleeps ?? 0;
  const alive = s.people.filter((_, i) => s.personState[i]?.needs?.died == null);
  const kids = alive.filter(p => p.kid).length;
  const hurt = s.personState.some(p => p.needs && p.needs.died == null && (p.needs.health < 70 || (p.needs.hurt?.length ?? 0) > 0));
  const guns = s.armory?.guns?.length ?? 0;
  const w: Record<FurnishSet, number> = {
    dining: 4, bedroom: 5, sitting: 3, workroom: 2,
    kitchen: 6, bunks: alive.length > sleeps ? 8 : 1,
    school: kids > 0 && !standing(s, ['schoolroom']) ? 7 : 0,
    clinic: hurt ? 7 : standing(s, ['clinic']) ? 0 : 2,
    armory: guns > 0 ? 5 : 0,
    shop: standing(s, ['workshop', 'forge']) ? 0 : 3,
  };
  // what the house is: a guest house sleeps visitors, a farmhouse cooks for a crowd, mom's house sits
  if (st.kind === 'guest_house' || st.kind === 'cabin_village' || st.kind === 'modular_home') w.bunks += 2;
  if (st.kind === 'farmhouse') w.kitchen += 2;
  if (st.kind === 'moms_house') w.sitting += 2;
  return w;
}

/** The sets in the order this home would like them (the unwanted left out), ties in the list's own order. */
export function setOrderFor(s: GameState, st: Pick<Structure, 'kind'>): FurnishSet[] {
  const w = setWants(s, st);
  return ALL_SETS.filter(f => w[f] > 0).sort((a, b) => w[b] - w[a] || ALL_SETS.indexOf(a) - ALL_SETS.indexOf(b));
}

/** "Kitchen, bunk room, sick room": the top few, for the card. */
export function suggestedWords(s: GameState, st: Pick<Structure, 'kind'>, n = 3): string {
  return setOrderFor(s, st).slice(0, n).map(f => SET_DEF[f].name.toLowerCase()).join(', ');
}
