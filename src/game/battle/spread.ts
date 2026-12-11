/**
 * Two people sent to the same spot (the diggers at one grave, mourners round one body) must not end up standing inside each other: a target within
 * `r` of another's target is moved to the nearest free point on a ring round it. Pure.
 */
export function spreadApart(c: { x: number; z: number }, others: ReadonlyArray<{ x: number; z: number }>, r = 0.1): { x: number; z: number } {
  const clash = (p: { x: number; z: number }) => others.some(o => Math.hypot(o.x - p.x, o.z - p.z) < r - 1e-9);
  if (!clash(c)) return c;
  const near = others.find(o => Math.hypot(o.x - c.x, o.z - c.z) < r) ?? others[0];
  const a0 = Math.atan2(c.z - near.z, c.x - near.x) || 0;
  for (let ring = 1; ring <= 3; ring++) for (let i = 0; i < 8; i++) {
    const a = a0 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 4);
    const p = { x: near.x + Math.cos(a) * r * ring * 1.05, z: near.z + Math.sin(a) * r * ring * 1.05 };
    if (!clash(p)) return p;
  }
  return c;
}
