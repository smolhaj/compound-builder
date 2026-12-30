/**
 * The raid alarm's lamp: a red globe the size of a jar in a dark bracket on the wall of the house that faces the crew, and the small light it throws on that wall
 * and the ground under it. (It was a bare light in the middle of the house, 16 ft up: by day it burned a flat red disc through the roof.) By day it is a lamp
 * that blinks, no more; by night it reddens the yard by the door. No house, no lamp. Drawn only while a fight plays.
 */
import * as THREE from 'three';

/** A spot on an outside wall, and which way the wall faces. */
export interface WallSpot { x: number; y: number; z: number; nx: number; nz: number }

/** The globe's radius (u): about 4 in. */
export const LAMP_R = 0.017;
/** How far off the wall the light itself stands: nearer, and it burns a white-hot spot on the boards. */
const THROW = 0.34;
/** Peak strength and reach of the light, by day and by night. */
export const ALARM_LIGHT = { day: { k: 0.08, far: 1.2 }, night: { k: 0.7, far: 4 } } as const;

export class AlarmLamp {
  private _mesh: THREE.Group | null = null;
  private _globe: THREE.MeshBasicMaterial | null = null;
  private readonly _parent: THREE.Object3D;
  constructor(parent: THREE.Object3D) { this._parent = parent; }

  get up(): boolean { return this._mesh !== null; }

  /** Hang it (null: there is no wall to hang it on), and put the leased light in front of it. */
  hang(at: WallSpot | null, light: THREE.PointLight | null, night: boolean): void {
    this.take();
    if (!at) return;
    const g = new THREE.Group(), back = new THREE.BoxGeometry(0.03, 0.045, 0.012).translate(0, 0, 0.006);
    this._globe = new THREE.MeshBasicMaterial({ color: 0x4a0c0a });
    g.add(new THREE.Mesh(back, new THREE.MeshStandardMaterial({ color: 0x23241f, roughness: 0.7 })));
    g.add(new THREE.Mesh(new THREE.SphereGeometry(LAMP_R, 10, 8).translate(0, 0, 0.012 + LAMP_R), this._globe));
    g.name = 'alarm-lamp';
    g.position.set(at.x, at.y, at.z);
    g.rotation.y = Math.atan2(at.nx, at.nz);
    this._parent.add(g);
    this._mesh = g;
    if (light) { light.position.set(at.x + at.nx * THROW, at.y - 0.05, at.z + at.nz * THROW); light.distance = night ? ALARM_LIGHT.night.far : ALARM_LIGHT.day.far; }
  }

  /** One frame: `on` blinks it, off leaves the dark globe on the wall. */
  tick(time: number, on: boolean, light: THREE.PointLight | null, night: boolean): void {
    const k = on && this._mesh ? 0.5 + 0.5 * Math.sin(time * 9) : 0;
    this._globe?.color.setRGB(0.07 + 0.95 * k, 0.004 + 0.03 * k, 0.003 + 0.02 * k);
    if (light) light.intensity = k * (night ? ALARM_LIGHT.night.k : ALARM_LIGHT.day.k);
  }

  take(): void {
    if (!this._mesh) return;
    this._parent.remove(this._mesh);
    this._mesh.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    this._mesh = null; this._globe = null;
  }
}
