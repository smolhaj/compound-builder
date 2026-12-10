/**
 * A deep copy of plain save-shaped data (objects, arrays, numbers, strings, booleans, null, undefined).
 * Several times faster than structuredClone on a GameState, which `step` copies on every sub-step.
 * It is only a safe stand-in when the data has no shared references, no holes in arrays and no Map, Set, Date,
 * typed array or class instance: `findCloneHazards` (tested) walks a state and reports each. Anything it does not
 * recognize falls back to structuredClone, so an odd value is still copied correctly (shared references inside it aside).
 */
export function fastClone<T>(v: T): T {
  return cl(v) as T;
}

function cl(v: unknown): unknown {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) {
    const n = v.length;
    const out = new Array(n);
    for (let i = 0; i < n; i++) { const x = v[i]; out[i] = x === null || typeof x !== 'object' ? x : cl(x); }
    return out;
  }
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return structuredClone(v);
  const out: Record<string, unknown> = {};
  for (const k in v as Record<string, unknown>) {
    const x = (v as Record<string, unknown>)[k];
    out[k] = x === null || typeof x !== 'object' ? x : cl(x);
  }
  return out;
}

/** What would make fastClone differ from structuredClone on `root`: shared references, array holes, non-plain objects, accessors. */
export function findCloneHazards(root: unknown): string[] {
  const seen = new Map<object, string>();
  const out: string[] = [];
  const walk = (v: unknown, path: string): void => {
    if (v === null || typeof v !== 'object') return;
    const prev = seen.get(v);
    if (prev !== undefined) { out.push(`shared: ${path} is also ${prev}`); return; }
    seen.set(v, path);
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) { if (!(i in v)) out.push(`hole: ${path}[${i}]`); else walk(v[i], `${path}[${i}]`); }
      return;
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) { out.push(`non-plain: ${path} (${v.constructor?.name})`); return; }
    for (const k of Object.getOwnPropertyNames(v)) {
      const d = Object.getOwnPropertyDescriptor(v, k)!;
      if (d.get || d.set) { out.push(`accessor: ${path}.${k}`); continue; }
      walk(d.value, `${path}.${k}`);
    }
    if (Object.getOwnPropertySymbols(v).length) out.push(`symbols: ${path}`);
  };
  walk(root, '$');
  return out;
}
