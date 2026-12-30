/**
 * CatRenderer: the family's cats as instanced procedural quadrupeds (wildlife/models/cats.ts), walking to the spot catGoals picks along the same routes the
 * dogs use (`ctx.via`), then sitting or lying there. One batch, one model; no shadow casters (perf rule). Mirrors DogRenderer, trimmed (no guard post, no bark).
 */
import * as THREE from 'three';
import { CAT_COATS, catAge, livingCats, type Cat } from '../../sim/catCare';
import { AnimalBatches } from '../livestock/animalBatches';
import { UNIT, type Quality } from '../livestock/LivestockRenderer';
import { easeLean } from '../livestock/standLean';
import { curledId } from '../wildlife/models/curled';
import { wildModelOf } from '../wildlife/wildModels';
import { dayIndex, type GameState } from '../../sim/state';
import { catGoal, type CatCtx } from './catGoals';
import type { Stance } from './dogGoals';
import { stepToward, isStop, type Mover } from '../paths/deckWalk';
import type { Wp } from '../paths/linkRoute';

const CAP = 8;
const TROT = 0.55;

interface Agent { x: number; z: number; rot: number; phase: number; stance: Stance; lie: number; sit: number; moving: boolean; dist?: number; via?: Wp[]; viaFor?: { x: number; z: number }; y?: number | null; lean?: [number, number]; /** Curled up on its own bed, at this height. */ bedY?: number; wait?: number; retry?: number }
export interface PreviewCat { cat: Cat; x: number; z: number; rot: number; stance: Stance; moving?: boolean; phase?: number }

export class CatRenderer {
  private readonly _batches: AnimalBatches;
  private readonly _agents = new Map<string, Agent>();
  private _time = 0;
  private _lastClock = -1;
  private _drawn: Array<{ id: string; y: number; scale: number }> = [];
  private _cam: { x: number; y: number; z: number } | null = null;

  constructor(scene: THREE.Scene) { this._batches = new AnimalBatches(scene, CAP, 'cats', wildModelOf); }
  setQuality(q: Quality): void { this._batches.setQuality(q); }
  setCamera(x: number, y: number, z: number): void { this._cam = { x, y, z }; }
  positions(): Array<{ id: string; x: number; z: number; y: number | null }> { return [...this._agents.entries()].map(([id, a]) => ({ id, x: a.x, z: a.z, y: a.y ?? null })); }
  poseOf(id: string): { x: number; z: number; rot: number; stance: Stance } | null { const a = this._agents.get(id); return a ? { x: a.x, z: a.z, rot: a.rot, stance: a.stance } : null; }
  drawn(): ReadonlyArray<{ id: string; y: number; scale: number }> { return this._drawn; }
  drawCalls(): number { return this._batches.drawCalls(); }

  update(dt: number, game: GameState, hour: number, clock: number, ctx: CatCtx, ground: (x: number, z: number) => number, speedK: number): void {
    this._time += dt;
    const jumped = this._lastClock >= 0 && Math.abs(clock - this._lastClock) > 0.05;
    this._lastClock = clock;
    const day = dayIndex(game.clock.t);
    const cats = livingCats(game).slice(0, CAP);
    const live = new Set(cats.map(c => c.id));
    for (const k of [...this._agents.keys()]) if (!live.has(k)) this._agents.delete(k);
    this._batches.begin(); this._drawn = [];
    cats.forEach((c, i) => {
      const goal = catGoal(c, hour, day, ctx, clock);
      let a = this._agents.get(c.id);
      if (!a) { a = { x: goal.x, z: goal.z, rot: goal.face ?? 0, phase: i * 1.7, stance: goal.stance, lie: goal.stance === 'lie' ? 1 : 0, sit: goal.stance === 'sit' ? 1 : 0, moving: false }; this._agents.set(c.id, a); }
      if (!a.via) a.via = [];
      if (a.y === undefined) a.y = null;
      if (isStop(a.via[0])) { a.retry = (a.retry ?? 0) - dt; if (a.retry <= 0) { a.viaFor = undefined; a.retry = 3; } }
      if (ctx.via && a.y === null && (!a.viaFor || Math.hypot(a.viaFor.x - goal.x, a.viaFor.z - goal.z) > 0.5)) { a.viaFor = { x: goal.x, z: goal.z }; a.via = [...ctx.via(a.x, a.z, goal.x, goal.z)]; }
      while (a.via!.length && a.via[0][2] === undefined && a.via[0][3] === undefined && Math.hypot(a.via[0][0] - a.x, a.via[0][1] - a.z) < 0.1) a.via!.shift();
      const leg = a.via![0], gx = leg ? leg[0] : goal.x, gz = leg ? leg[1] : goal.z;
      const dx = gx - a.x, dz = gz - a.z, dist = leg ? Math.hypot(goal.x - a.x, goal.z - a.z) : Math.hypot(dx, dz), legD = Math.hypot(dx, dz);
      let moving = false;
      const px0 = a.x, pz0 = a.z;
      if ((a.wait ?? 0) > 0) { a.wait = Math.max(0, a.wait! - dt * Math.max(1, speedK)); if (a.wait === 0) a.via!.shift(); }
      else if (dist > 0.04 || (leg && a.via!.length > 1)) {
        if ((dist > 30 && !a.via!.length) || jumped) { a.x = goal.x; a.z = goal.z; a.via = []; a.y = null; }
        else {
          const v = TROT * Math.max(1, Math.min(3, speedK));
          if (leg && (leg[2] !== undefined || leg[3] !== undefined || a.y !== null)) {
            const st = stepToward(a as Mover, leg, v * dt, ground);
            moving = st.moved > 1e-6;
            if (st.arrived && !isStop(leg)) { if (leg[3] && ctx.doorWait) { const w = ctx.doorWait(leg[3], a.x, a.z); if (w > 0) a.wait = w; } if (!a.wait) a.via!.shift(); }
          } else {
            const step = Math.min(Math.max(legD - 0.02, 0.001), v * dt);
            a.x += dx / (legD || 1) * step; a.z += dz / (legD || 1) * step; moving = true;
          }
          const want = Math.atan2(dx, dz);
          a.rot += Math.atan2(Math.sin(want - a.rot), Math.cos(want - a.rot)) * Math.min(1, dt * 9);
        }
      } else if (goal.face !== null) a.rot += Math.atan2(Math.sin(goal.face - a.rot), Math.cos(goal.face - a.rot)) * Math.min(1, dt * 4);
      const stance: Stance = moving ? 'stand' : goal.stance;
      a.stance = stance;
      a.bedY = !moving && goal.bedY !== undefined && Math.hypot(goal.x - a.x, goal.z - a.z) < 0.08 ? goal.bedY : undefined;
      const k = Math.min(1, dt * 5);
      a.lie += ((stance === 'lie' ? 1 : 0) - a.lie) * k;
      a.sit += ((stance === 'sit' ? 1 : 0) - a.sit) * k;
      if (moving) a.phase += Math.hypot(a.x - px0, a.z - pz0) * Math.PI * 2 / (Math.max(0.03, wildModelOf('cat').stride * UNIT));
      a.dist = dist; a.moving = moving;
      this._draw(c, a, ground, day);
    });
    this._batches.flush(this._time);
  }

  /** Draw cats exactly as given (QA). */
  preview(items: PreviewCat[], ground: (x: number, z: number) => number = () => 0, day = 365 * 3): void {
    this._batches.begin(); this._drawn = [];
    for (const it of items.slice(0, CAP)) {
      const a: Agent = { x: it.x, z: it.z, rot: it.rot, phase: it.phase ?? 0, stance: it.stance, lie: it.stance === 'lie' ? 1 : 0, sit: it.stance === 'sit' ? 1 : 0, moving: !!it.moving };
      this._draw(it.cat, a, ground, day + it.cat.born);
    }
    this._batches.flush(this._time);
  }

  private _draw(c: Cat, a: Agent, ground: (x: number, z: number) => number, day: number): void {
    const age = catAge(c, day), grow = age < 0.5 ? 0.55 + 0.45 * Math.max(0, age) / 0.5 : 1;
    const seed = Math.abs((c.born * 0.37 + c.tone * 0.11) % 1);
    const gy = a.y ?? ground(a.x, a.z), model = wildModelOf('cat');
    const tier = this._batches.tier(), cam = this._cam;
    const dd = cam ? Math.hypot(a.x - cam.x, gy - cam.y, a.z - cam.z) : 0, li = dd < tier.at[0] ? 0 : dd < tier.at[1] ? 1 : 2;
    if (a.bedY !== undefined) {
      this._batches.put({ id: curledId('cat'), breed: c.tone % CAT_COATS.length, x: a.x, y: a.bedY, z: a.z, rot: a.rot, phase: 0, gait: 0, graze: 0, seed, tone: seed, size: grow, li, noShadow: true });
      this._drawn.push({ id: c.id, y: a.bedY, scale: grow * UNIT * (model.spec.breeds[c.tone % CAT_COATS.length]?.size ?? 1) });
      return;
    }
    a.lean = a.y === null || a.y === undefined ? easeLean(a.lean, ground, a.x, a.z, 0.04, 0.2) : [0, 0];
    this._batches.put({
      lean: a.lean,
      id: 'cat', breed: c.tone % CAT_COATS.length, x: a.x, y: gy, z: a.z, rot: a.rot, phase: a.phase, gait: a.moving ? 1 : 0, graze: a.sit * (1 - a.lie), seed, tone: seed,
      size: grow, lie: a.lie, alert: 0, wag: c.mood > 60 ? 1 : 0.2, li,
      nx: (ground(a.x - 0.05, a.z) - ground(a.x + 0.05, a.z)) / 0.1, nz: (ground(a.x, a.z - 0.05) - ground(a.x, a.z + 0.05)) / 0.1,
    });
    this._drawn.push({ id: c.id, y: gy, scale: grow * UNIT * (model.spec.breeds[c.tone % CAT_COATS.length]?.size ?? 1) });
  }

  dispose(): void { this._batches.dispose(); }
}
