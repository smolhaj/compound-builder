import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { catGoal, type CatCtx } from './catGoals';
import { dogGoal, type DogCtx } from './dogGoals';
import { DogRenderer } from './DogRenderer';
import { adoptDog, type Dog } from '../../sim/pets';
import { newGame } from '../../sim/state';
import type { Cat } from '../../sim/catCare';
import { LODS } from '../livestock/animalKit';
import { wildModelOf } from '../wildlife/wildModels';

const dog = (o: Partial<Dog> = {}): Dog => ({ id: 'd1', name: 'Rex', breed: 'hound', tone: 1, sex: 'm', trait: 'loyal', born: -900, health: 90, hunger: 5, thirst: 0, mood: 80, play: 50, exercise: 50, training: 40, bonds: {}, guard: false, died: null, ...o }) as unknown as Dog;
const cat = { id: 'c1', name: 'Tom', tone: 2, home: 'house', born: -900, mood: 70, died: null } as unknown as Cat;
const bed = (id: string) => ({ id, x: 2, y: 0.3, z: 1, rot: 0.4 });
const ctx: DogCtx = { home: { x: 2, z: 1, rot: 0, w: 2, d: 2, seats: [[0, 0, 0, 1]] }, camp: { x: 0, z: 0 }, gate: { x: 9, z: 0 }, yard: { x: 3, z: 0 }, atGate: false, person: () => null, calm: 1, beds: { dog: bed('d1'), cat: bed('c1') } };

describe('the house dog and cat on their own beds', () => {
  it('are there in the evening and at night, only the one whose bed it is, and out by day', () => {
    for (const h of [20, 23, 3]) { expect(dogGoal(dog(), 0, h, 100, ctx, 1).bedY, `dog ${h}`).toBe(0.3); expect(catGoal(cat, h, 100, ctx as CatCtx, 1).bedY, `cat ${h}`).toBe(0.3); }
    expect(dogGoal(dog(), 0, 12, 100, ctx, 1).bedY).toBeUndefined();
    expect(dogGoal(dog({ id: 'd2' }), 1, 23, 100, ctx, 1).bedY).toBeUndefined();
    expect(dogGoal(dog({ guard: true }), 0, 23, 100, ctx, 1).bedY).toBeUndefined();
    expect(dogGoal(dog(), 0, 23, 100, { ...ctx, raided: true }, 1).bedY).toBeUndefined();
  });
  it('draws one dog, curled up in its breed and coat, at the height of the bed', () => {
    const g = newGame(1), d = adoptDog(g, { ageYears: 3 }), scene = new THREE.Scene(), r = new DogRenderer(scene);
    const c = { ...ctx, beds: { dog: bed(d.id) } };
    for (let i = 0; i < 5; i++) r.update(0.1, g, 23, 0.96, c, () => 0, 1);
    expect(r.drawn()).toHaveLength(1); expect(r.drawn()[0].y).toBe(0.3);
    const seen = scene.children.filter(o => o.visible && (o as THREE.InstancedMesh).count > 0).map(o => o.name);
    expect(seen).toHaveLength(1); expect(seen[0]).toContain(`curl_dog_${d.breed}`);
    r.dispose();
  });
  it('every breed curls up into a bed: low, round, on the ground, its own coats kept', () => {
    for (const id of ['dog_lab', 'dog_shepherd', 'dog_hound', 'dog_collie', 'dog_terrier', 'dog_mutt', 'cat']) for (const l of [LODS[1], LODS[3]]) {
      const m = wildModelOf(`curl_${id}`), g = m.build(l), b = g.boundingBox!;
      expect(m.spec.breeds.length).toBe(wildModelOf(id).spec.breeds.length);
      expect(b.max.x - b.min.x).toBeLessThan(0.72); expect(b.max.y).toBeLessThan(0.3); expect(b.min.y).toBeGreaterThan(-0.03); expect(b.min.y).toBeLessThan(0.03);
      g.dispose();
    }
  });
});
