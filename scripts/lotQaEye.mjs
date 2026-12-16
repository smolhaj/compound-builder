/**
 * Lot QA eye-frame picker, shared by sitingShots.mjs and lotShots.mjs. QA tooling only: no game code.
 * `pickEye` is serialized into the page (page.evaluate), so it must stay self-contained: no imports, no closures over module scope.
 *
 * It chooses the camera spot by LINE OF SIGHT, not by tree clearance alone: a candidate ring round the target is scored on how far the
 * ray from the eye to the person's head (and to the target) clears the terrain (a crest or a grass hump between them hides the person),
 * on the trunks near that ray, and on how close the person stands (a person at 3 u fills about 9 percent of the lens height; at 4 u, 5).
 * It returns the pose data and the figure spot; the caller places the figure and the camera. `hideTreesNear` (also page-side) rebuilds the
 * forest without the trunks within `r` of a segment, for the QA pose only (the sim's tree list is untouched; `restoreTrees` puts them back).
 */
export function pickEye(o) {
  const cb = window.__cb, w = cb.world, gr = (x, z) => w.groundAt(x, z), tc = (x, z) => w.treeClearance(x, z);
  const { tx, tz, creek = false, dists = [9, 11, 8, 13, 7], personDist = 3, eyeH = 0.34, personH = 0.26, targetH = 0.3 } = o;
  const x = tx, z = creek ? w.parcel.creek.zAt(tx) : tz;
  // the smallest height of the straight ray above the ground along the way (negative: the ground is in the way)
  const rayClear = (ex, ey, ez, px, py, pz, upto = 1) => {
    let m = 9; for (let t = 0.04; t <= upto; t += 0.04) { const qx = ex + (px - ex) * t, qz = ez + (pz - ez) * t, qy = ey + (py - ey) * t; m = Math.min(m, qy - gr(qx, qz)); }
    return m;
  };
  const cands = [];
  for (const d of dists) for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
    const [ex, ez] = w.openSpotNear(x + Math.cos(a) * d, z + Math.sin(a) * d, 2.2);
    const dd = Math.hypot(x - ex, z - ez); if (dd < 6.5) continue;   // (the target is a house centre: a nearer eye puts the person on its porch)
    const ux = (x - ex) / dd, uz = (z - ez) / dd;
    const [fx, fz] = w.openSpotNear(ex + ux * personDist, ez + uz * personDist, 0.8);
    const pd = Math.hypot(fx - ex, fz - ez); if (pd > personDist + 1.2 || pd < 1.4) continue;
    const ey = gr(ex, ez) + eyeH;
    const cp = rayClear(ex, ey, ez, fx, gr(fx, fz) + personH, fz), ct = rayClear(ex, ey, ez, x, gr(x, z) + targetH, z, 0.9);
    let line = Infinity; for (let t = 0.1; t < 0.9; t += 0.1) line = Math.min(line, tc(ex + (x - ex) * t, ez + (z - ez) * t));
    const southy = (ez - z) * 0.02 + (ex - x) * 0.01;   // a mild preference for the sunny south-east side
    const sc = Math.min(cp, 0.25) * 8 + Math.min(ct, 0.25) * 4 + Math.min(line, 3) + tc(ex, ez) * 0.3 + southy - Math.abs(pd - personDist) * 0.4 - Math.max(0, dd - 11) * 0.15;
    cands.push({ sc, ex, ez, fx, fz, cp, ct, pd, d: dd });
  }
  if (!cands.length) return null;
  // the top few are then ray-tested against the whole scene (buildings, vehicles, props, trunks) from the eye to the person's head and to the target: something solid in front of either costs the candidate
  cands.sort((a, b) => b.sc - a.sc);
  const T = cb.THREE, rc = new T.Raycaster(), org = new T.Vector3(), dir = new T.Vector3(); rc.camera = cb.ws.camera;
  const blocked = (ex, ey, ez, px, py, pz, margin = 0.35) => {
    org.set(ex, ey, ez); dir.set(px - ex, py - ey, pz - ez); const L = dir.length(); dir.normalize(); rc.set(org, dir); rc.far = L - margin;
    const hs = rc.intersectObjects(cb.ws.scene.children, true).filter(h => h.object.visible && h.object.type !== 'Sprite' && h.object.type !== 'Points' && h.object.type !== 'Line' && h.object.type !== 'LineSegments' && h.distance > 0.25);
    return hs.length;
  };
  let best = null, bestScore = -Infinity;
  for (const c of cands.slice(0, 10)) {
    const ey = gr(c.ex, c.ez) + eyeH, op = blocked(c.ex, ey, c.ez, c.fx, gr(c.fx, c.fz) + personH, c.fz), ot = blocked(c.ex, ey, c.ez, x, gr(x, z) + targetH + 0.1, z, 3.2);   // (the target is the house centre: stop the ray at its walls)
    // is anything solid over the person's spot (a roof, a porch, a crown)? a ray down from 6 u up must land on the ground there
    rc.set(org.set(c.fx, gr(c.fx, c.fz) + 6, c.fz), dir.set(0, -1, 0)); rc.far = 20;
    const dn = rc.intersectObjects(cb.ws.scene.children, true).filter(h => h.object.visible && !['Sprite', 'Points', 'Line', 'LineSegments'].includes(h.object.type));
    const over = dn.length && gr(c.fx, c.fz) + 6 - dn[0].distance > gr(c.fx, c.fz) + 0.5 ? 1 : 0;
    const sc = c.sc - 6 * Math.min(op, 1) - 3 * Math.min(ot, 1) - 8 * over;
    if (sc > bestScore) { bestScore = sc; best = { ...c, op, ot, over }; }
  }
  const { ex, ez, fx, fz } = best;
  return { ex, ey: gr(ex, ez) + eyeH, ez, fx, fz, fy: gr(fx, fz), x, z, gy: gr(x, z) + targetH, personClear: best.cp, targetClear: best.ct, personDist: best.pd, dist: best.d, blockedPerson: best.op, blockedTarget: best.ot, over: best.over };
}

/** Rebuild the forest without the trunks within `r` units of the segment a-b (QA only). Returns how many were hidden. */
export function hideTreesNear(o) {
  const w = window.__cb.world, { ax, az, bx, bz, r } = o;
  if (!w._qaAllTrees) w._qaAllTrees = w.treeSpecs;
  const dx = bx - ax, dz = bz - az, L2 = Math.max(dx * dx + dz * dz, 1e-6);
  const keep = w._qaAllTrees.filter(t => { const u = Math.max(0, Math.min(1, ((t.x - ax) * dx + (t.z - az) * dz) / L2)); return Math.hypot(t.x - (ax + dx * u), t.z - (az + dz * u)) > r + 0.5 * (t.scale ?? 1); });
  w.forest.build(keep, w._quality, w.regionWorld.trees.palettes);
  return w._qaAllTrees.length - keep.length;
}

export function restoreTrees() {
  const w = window.__cb.world; if (!w._qaAllTrees) return 0;
  w.forest.build(w._qaAllTrees, w._quality, w.regionWorld.trees.palettes); w._qaAllTrees = null; return 1;
}

/** Eye spot for a frame whose subject IS a person already in the world (lotShots): a ring 1.9 to 3.2 u round them, chosen by terrain and scene line of sight. */
export function pickEyeOn(o) {
  const cb = window.__cb, w = cb.world, gr = (x, z) => w.groundAt(x, z), { px, pz, dists = [2.0, 2.5, 3.0, 3.6], eyeH = 0.45, headH = 0.24 } = o;
  const T = cb.THREE, rc = new T.Raycaster(), org = new T.Vector3(), dir = new T.Vector3(), py = gr(px, pz) + headH; rc.camera = cb.ws.camera;
  let best = null, bs = -Infinity;
  for (const d of dists) for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
    const [ex, ez] = w.openSpotNear(px + Math.cos(a) * d, pz + Math.sin(a) * d, 0.8), dd = Math.hypot(ex - px, ez - pz);
    if (dd < 1.4 || dd > d + 1) continue;
    const ey = gr(ex, ez) + eyeH; let m = 9;
    for (let t = 0.05; t < 1; t += 0.05) m = Math.min(m, ey + (py - ey) * t - gr(ex + (px - ex) * t, ez + (pz - ez) * t));
    org.set(ex, ey, ez); dir.set(px - ex, py - ey, pz - ez); const L = dir.length(); dir.normalize(); rc.set(org, dir); rc.far = L - 0.3;
    const hit = rc.intersectObjects(cb.ws.scene.children, true).filter(h => h.object.visible && !['Sprite', 'Points', 'Line', 'LineSegments'].includes(h.object.type) && h.distance > 0.25).length;
    const sc = Math.min(m, 0.2) * 8 - Math.min(hit, 1) * 6 + Math.min(w.treeClearance(ex, ez), 2) * 0.5 - dd * 0.5 + (ez - pz) * 0.01;
    if (sc > bs) { bs = sc; best = { ex, ez, dist: dd, clear: m, hit }; }
  }
  return best;
}
