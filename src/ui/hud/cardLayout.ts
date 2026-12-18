import type { CSSProperties } from 'react';
import { T, tv } from './tokens';

export const CARD_W = 288;
export const cardStyle: CSSProperties = {
  width: CARD_W, boxSizing: 'border-box', padding: `${T.space[3]}px`, background: tv.color('panelSolid'), color: tv.color('text'),
  border: `1px solid ${T.color.lineStrong}`, borderRadius: tv.radius('panel'), boxShadow: tv.shadow(2), fontSize: tv.font('sm'), lineHeight: T.lineHeight.body,
  display: 'flex', flexDirection: 'column', gap: T.space[2], whiteSpace: 'normal', textAlign: 'left', fontWeight: T.weight.regular,
};

/** Left shift (px, in the host's own units) that keeps a card of width `w` whose natural left is `left` inside [margin, vw - margin]. Pure. */
export function cardShift(left: number, w: number, vw: number, margin = 8): number {
  if (left < margin) return margin - left;
  if (left + w > vw - margin) return vw - margin - (left + w);
  return 0;
}


export const LONG_PRESS_MS = 450;
/** A finger that moves this far (px) is scrolling, not pressing. */
export const PRESS_SLOP = 10;

/**
 * Where a portaled card of `w` by `h` (screen px) goes next to an anchor rect, inside the window and never over the anchor (the cursor is on it; a card on the
 * content the cursor is about to move to is what people hate). A small anchor (a chip, a number) gets the card below it, or above when there is no room; a wide or tall
 * one (a row, a bar) gets it beside it, to the right when there is room, else to the left, since below a row is the next row. When nothing fits clear of the
 * anchor the card goes where it overlaps the anchor least. Pure.
 */
export function tipPlace(a: { left: number; right: number; top: number; bottom: number }, w: number, h: number, vw: number, vh: number, gap = 6, margin = 8, up = false): { left: number; top: number } {
  const cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
  const cx = cl((a.left + a.right) / 2 - w / 2, margin, vw - margin - w);
  const below = { left: cx, top: a.bottom + gap }, above = { left: cx, top: a.top - gap - h };
  const right = { left: a.right + gap, top: cl(a.top, margin, vh - margin - h) }, left = { left: a.left - gap - w, top: cl(a.top, margin, vh - margin - h) };
  const big = a.right - a.left >= 220 || a.bottom - a.top >= 44;
  const order = big ? [right, left, up ? above : below, up ? below : above] : up ? [above, below, right, left] : [below, above, right, left];
  const inside = (p: { left: number; top: number }) => p.left >= margin && p.top >= margin && p.left + w <= vw - margin && p.top + h <= vh - margin;
  const hit = (p: { left: number; top: number }) => Math.max(0, Math.min(p.left + w, a.right) - Math.max(p.left, a.left)) * Math.max(0, Math.min(p.top + h, a.bottom) - Math.max(p.top, a.top));
  const fit = order.find(inside);
  if (fit) return fit;
  // none fits whole: clamp each into the window and take the one that covers the anchor least (the first on a tie)
  const clamped = order.map(p => ({ left: cl(p.left, margin, vw - margin - w), top: cl(p.top, margin, vh - margin - h) }));
  return clamped.reduce((best, p) => (hit(p) < hit(best) ? p : best), clamped[0]);
}

/** Put a portaled card next to its anchor by writing its style directly (no state, so no extra render), then show it. */
export function placeCard(anchor: Element, box: HTMLElement, up = false): void {
  const a = anchor.getBoundingClientRect(), r = box.getBoundingClientRect();
  const p = tipPlace(a, r.width, r.height, window.innerWidth, window.innerHeight, 6, 8, up);
  box.style.left = `${p.left}px`; box.style.top = `${p.top}px`; box.style.visibility = 'visible';
}

/** The nearest titled element under a target that is not part of a hover card, or null. */
export const titled = (t: EventTarget | null): HTMLElement | null => {
  const el = (t as Element | null)?.closest?.('[title]') as HTMLElement | null;
  if (!el || el.closest('[data-hover-card],[data-testid="build-card"]') || el.tagName === 'CANVAS' || el.closest('canvas')) return null;
  return (el.getAttribute('title') ?? '').trim() ? el : null;
};
