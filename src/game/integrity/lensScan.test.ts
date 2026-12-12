import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { lensScan } from './lensScan';

function cam(): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(50, 1.6, 0.05, 100);
  c.position.set(0, 1, 0); c.lookAt(0, 1, -5); c.updateMatrixWorld(true);
  return c;
}

describe('lensScan', () => {
  it('names a thin post in front of the lens and skips what is behind or hidden', () => {
    const scene = new THREE.Scene();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.5, 0.05), new THREE.MeshBasicMaterial()); post.name = 'stray_post'; post.position.set(0.1, 1, -1.5);
    const behind = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()); behind.name = 'behind'; behind.position.set(0, 1, 4);
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()); hidden.name = 'hidden'; hidden.position.set(0, 1, -2); hidden.visible = false;
    scene.add(post, behind, hidden);
    const hits = lensScan(scene, cam());
    expect(hits.map(h => h.name.split(' ')[0])).toEqual(['stray_post']);
    expect(hits[0].aspect).toBeLessThan(0.2);
    expect(hits[0].dist).toBeCloseTo(1.475, 1);
  });

  it('splits a merged mesh so one near piece is named, not the whole world box', () => {
    const scene = new THREE.Scene();
    const a = new THREE.BoxGeometry(0.05, 1, 0.05).translate(0, 1, -1.5), b = new THREE.BoxGeometry(0.05, 1, 0.05).translate(60, 1, -50);
    const merged = new THREE.Mesh(mergeTwo(a, b), new THREE.MeshBasicMaterial()); merged.name = 'merged';
    scene.add(merged);
    const hits = lensScan(scene, cam(), { maxDist: 5 });
    expect(hits).toHaveLength(1);
    expect(hits[0].size[0]).toBeLessThan(0.2);
  });
});

function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pa = a.getAttribute('position'), pb = b.getAttribute('position');
  const pos = new Float32Array((pa.count + pb.count) * 3); pos.set(pa.array as Float32Array, 0); pos.set(pb.array as Float32Array, pa.count * 3);
  const ia = a.getIndex()!, ib = b.getIndex()!;
  const idx = [...Array.from(ia.array), ...Array.from(ib.array).map(i => i + pa.count)];
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}
