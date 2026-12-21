/**
 * The reserve of transient point lights (raid flashes, fire glows, lanterns and the alarm; the tunnel bulbs).
 * three.js counts every VISIBLE point light of the scene into each lit program's key, and runs all of them for
 * every lit fragment. So the transient lights are a fixed set of slots, always in the scene and always visible
 * (at zero intensity when idle): the count never changes, no lit program recompiles when a fight starts, and the
 * count is small. Consumers lease slots; a higher priority steals from a lower one (a raid takes the tunnel's).
 */
import * as THREE from 'three';

export const RESERVE_SLOTS = 9;

export class LightReserve {
  private static readonly _of = new WeakMap<THREE.Object3D, LightReserve>();
  /** The one reserve of a scene (made on first ask). */
  static of(scene: THREE.Object3D): LightReserve {
    let r = LightReserve._of.get(scene);
    if (!r) { r = new LightReserve(scene); LightReserve._of.set(scene, r); }
    return r;
  }

  readonly slots: THREE.PointLight[] = [];
  private readonly _owner: Array<{ id: string; prio: number } | null> = [];

  constructor(scene: THREE.Object3D, n = RESERVE_SLOTS) {
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight(0xffc070, 0, 4, 2);
      l.castShadow = false; l.name = 'reserve_light';
      this.slots.push(l); this._owner.push(null); scene.add(l);
    }
  }

  /** The owner's slots, topped up to `n` from free slots (and, with a higher priority, from lower owners'). */
  lease(id: string, n: number, prio = 0): THREE.PointLight[] {
    const mine = () => this.slots.filter((_, i) => this._owner[i]?.id === id);
    let have = mine();
    for (let i = 0; i < this.slots.length && have.length < n; i++) {
      const o = this._owner[i];
      if (o && o.id === id) continue;
      if (o && o.prio >= prio) continue;
      if (o) this.slots[i].intensity = 0;
      this._owner[i] = { id, prio }; have = mine();
    }
    return have.slice(0, n);
  }

  release(id: string): void {
    this.slots.forEach((l, i) => { if (this._owner[i]?.id === id) { this._owner[i] = null; l.intensity = 0; l.distance = 4; l.color.setHex(0xffc070); } });
  }

  /** The point lights the renderer would count (visible, in the scene graph). */
  static countVisible(root: THREE.Object3D): number {
    let n = 0;
    root.traverseVisible(o => { if ((o as THREE.PointLight).isPointLight) n++; });
    return n;
  }
}
