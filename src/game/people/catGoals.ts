/**
 * Where each cat is and what it is doing (pure; tested). A barn cat sleeps in the barn at night (in the hay by the door), sits on the porch rail or by
 * the barn door in the morning and the evening, and lies in the sun between; with no barn it uses the house door. A house cat sleeps on a seat, a sofa or
 * a bed, by the stove in the evening, and sits at the porch by day. A cat does not follow people and does not stand a post.
 */
import { catAge, type Cat } from '../../sim/catCare';
import type { DogCtx, Stance } from './dogGoals';
import { stovePlace } from './ritualGoals';

export interface CatCtx extends DogCtx {
  /** The barn the barn cats live in (center, rot, size), or null. */
  barn: { x: number; z: number; rot: number; w: number; d: number } | null;
}
export interface CatGoal { x: number; z: number; stance: Stance; face: number | null; frisky: boolean; /** Curled up on its cushion, at this height. */ bedY?: number }

const hash = (s: string, k: number): number => { let h = 2166136261 ^ k; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 10000) / 10000; };
const local = (b: { x: number; z: number; rot: number }, lx: number, lz: number) => { const c = Math.cos(b.rot), s = Math.sin(b.rot); return { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c }; };

export function catGoal(c: Cat, hour: number, day: number, ctx: CatCtx, clock: number): CatGoal {
  const night = hour >= 21 || hour < 6, evening = hour >= 19 && hour < 21, kit = catAge(c, day) < 0.5;
  const house = ctx.home;
  const dawn = (hour >= 6 && hour < 9) || (hour >= 17 && hour < 19);
  if (c.home === 'barn' && ctx.barn) {
    const b = ctx.barn;
    if (night) { const p = local(b, (hash(c.id, 1) - 0.5) * b.w * 0.5, (hash(c.id, 2) - 0.5) * b.d * 0.5); return { ...p, stance: 'lie', face: null, frisky: false }; }
    // by the door side of the barn: a sitting spot in the morning and evening, a sunny lying spot between, a new one every few game hours
    const k = Math.floor(clock / 0.12 + hash(c.id, 3) * 40), a = hash(c.id + k, 4) * 6.28, r = Math.max(b.w, b.d) / 2 + 0.12 + 0.12 * hash(c.id + k, 5);
    return { x: b.x + Math.cos(a) * r, z: b.z + Math.sin(a) * r, stance: dawn ? 'sit' : 'lie', face: null, frisky: kit };
  }
  { const bed = ctx.beds?.cat; if (bed?.id === c.id && (night || evening) && !ctx.raided) return { x: bed.x, z: bed.z, stance: 'lie', face: bed.rot, frisky: false, bedY: bed.y }; }
  if (house?.seats?.length && (night || evening)) {
    const sp = evening ? stovePlace(house, Math.floor(hash(c.id, 8) * 4)) : null;
    if (sp) return { x: sp.x, z: sp.z, stance: 'lie', face: house.rot + Math.PI / 2, frisky: false };
    const seat = house.seats[Math.floor(hash(c.id, 7) * house.seats.length)];
    return { ...local(house, seat[0], seat[1]), stance: 'lie', face: null, frisky: false };
  }
  if (house && !night) {
    // the porch side of the house by day: sit when the light is low, lie in the sun
    const k = Math.floor(clock / 0.12 + hash(c.id, 3) * 40), a = hash(c.id + k, 4) * 6.28, r = Math.max(house.w, house.d) / 2 + 0.12 + 0.1 * hash(c.id + k, 5);
    return { x: house.x + Math.cos(a) * r, z: house.z + Math.sin(a) * r, stance: dawn ? 'sit' : 'lie', face: null, frisky: kit };
  }
  const around = house ? { x: house.x, z: house.z } : ctx.camp;
  return { x: around.x + 0.35, z: around.z + 0.3, stance: 'lie', face: null, frisky: false };
}
