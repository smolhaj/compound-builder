import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BattleRenderer, SCOUT_PRONE_SECS } from './BattleRenderer';
import type { Battle } from '../../sim/battleTypes';
import { captionForPoses } from '../../sim/captionPose';

const look = { style: 'scouts', role: 'scout', torch: false, tone: 0 };
const probe = (night: boolean): Battle => ({
  night, duration: 40,
  units: [{ id: 'h0', side: 'home', x: 0, z: 0, post: 'open' }, { id: 'r0', side: 'raider', x: 0, z: 8, post: 'open', low: true, look }, { id: 'r1', side: 'raider', x: 2, z: 8, post: 'open', low: true, look }],
  events: [{ t: 0, kind: 'cover', unit: 'r1', x: 2, z: 5 }, { t: 40, kind: 'end', result: 'fled' }],
} as unknown as Battle);

describe('the scouts in the lead-in are drawn as the caption says', () => {
  const LIE = 'Two men lie flat at the edge of the field. One has a pair of binoculars.';
  it('by night both lie flat from the first frame, also the one who is sent off at time 0', () => {
    const r = new BattleRenderer(new THREE.Scene(), () => 0, () => []);
    r.holdNext = true; r.play(probe(true));
    expect(r.crewPostures()).toBeNull();          // (nobody drawn yet)
    for (let i = 0; i < 30; i++) { r.update(1 / 30); expect(r.crewPostures(), `frame ${i}`).toEqual(['flat', 'flat']); }
    expect(captionForPoses(LIE, r.crewPostures())).toBe(LIE);
    r.hold = false; r.update(1 / 30);
    expect(r.crewPostures()).toEqual(['flat', 'moving']);
    for (let i = 0; i < 30 * (SCOUT_PRONE_SECS + 8); i++) r.update(1 / 30);
    expect(r.crewPostures()).toEqual(['low', 'low']);
    r.dispose();
  });
  it('by day they are down on a knee and the caption never says they lie', () => {
    const r = new BattleRenderer(new THREE.Scene(), () => 0, () => []);
    r.holdNext = true; r.play(probe(false)); r.update(1 / 30);
    expect(r.crewPostures()).toEqual(['low', 'low']);
    expect(captionForPoses(LIE, r.crewPostures())).toMatch(/^Two men crouch/);
    r.dispose();
  });
  it('a man lying flat has his head toward the way he faces', () => {
    const r = new BattleRenderer(new THREE.Scene(), () => 0, () => []);
    r.holdNext = true; r.play(probe(true)); r.update(1 / 30);
    const layer = (r as unknown as { _layer: { stagedMatrix(i: number): Float32Array } })._layer, m = new THREE.Matrix4().fromArray(layer.stagedMatrix(1));
    const head = new THREE.Vector3(0, 0.5, 0).applyMatrix4(m), feet = new THREE.Vector3(0, 0, 0).applyMatrix4(m), chest = new THREE.Vector3(0, 0.4, 0.05).applyMatrix4(m);
    expect(head.z).toBeLessThan(feet.z - 0.2);   // the house is at z = 0, he lies at z = 8
    expect(chest.y).toBeLessThan(feet.y); expect(feet.y).toBeLessThan(0.05);
    r.dispose();
  });
  it('a crowd bigger than the figure layer still gets its caption: those past the last figure have no say', () => {
    const b = probe(true), r = new BattleRenderer(new THREE.Scene(), () => 0, () => []);
    b.units = [b.units[0], ...Array.from({ length: 90 }, (_, i) => ({ id: `c${i}`, side: 'raider' as const, x: i % 10, z: 8 + Math.floor(i / 10), post: 'open' as const }))]; b.events = b.events.slice(1);
    r.holdNext = true; r.play(b); expect(r.crewPostures()).toBeNull();
    r.update(1 / 30);
    expect(r.crewPostures()?.length).toBeGreaterThan(40);
    r.dispose();
  });
});
