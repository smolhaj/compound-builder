/**
 * UI loaded when it is first shown. The drawers, the shop and the raid cards are about 0.7 MB of code that a session holds in memory for good once it is in, and
 * the game starts without any of them on screen (docs/perf/lean182.md). A piece is one module (often a barrel of the panels of one drawer); `show('Name')` is a stand-in
 * component that draws the real one, at once when the module is in, so reopening a drawer never flashes. `load()` warms it: on the pointer reaching a button, or on
 * a warning that something is coming.
 */
import { createElement, useEffect, useSyncExternalStore, type ComponentType, type ReactNode } from 'react';

export interface Piece<M> {
  load(): Promise<void>;
  /** A stand-in for one component of the module; `waiting` is what stands there for the moment it takes to arrive. */
  show<K extends keyof M>(name: K, waiting?: ReactNode): M[K];
}

const all: Array<Piece<never>> = [];
/** Everything at once (tests that draw the HUD to a string; QA). */
export const loadAllPieces = (): Promise<unknown> => Promise.all(all.map(p => p.load()));

const RETRY_MS = 3000;

export function lazyPiece<M extends object>(imp: () => Promise<M>): Piece<M> {
  let mod: M | null = null, coming: Promise<void> | null = null;
  const subs = new Set<() => void>();
  const sub = (f: () => void): (() => void) => { subs.add(f); return () => { subs.delete(f); }; };
  const now = (): M | null => mod;
  const load = (): Promise<void> => coming ??= imp().then(m => { mod = m; subs.forEach(f => f()); }, err => {
    coming = null;
    console.warn('[cb] a panel did not load; trying again', err);
    if (subs.size) setTimeout(() => { if (subs.size) void load(); }, RETRY_MS);   // (only while something on screen waits for it)
  });
  const piece: Piece<M> = {
    load,
    show(name, waiting = null) {
      const Stand = (props: object): ReactNode => {
        const m = useSyncExternalStore(sub, now, now);
        useEffect(() => { if (!m) void load(); }, [m]);
        return m ? createElement(m[name] as ComponentType<object>, props) : waiting;
      };
      Stand.displayName = `Lazy(${String(name)})`;
      return Stand as unknown as M[typeof name];
    },
  };
  all.push(piece as unknown as Piece<never>);
  return piece;
}
