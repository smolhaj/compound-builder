/**
 * A hover card goes when a dialog opens: the pointer resting where it was is no reason to lie over what the player is asked (words175, a
 * tooltip over "What to do now" behind a visitor's card). It also goes with the control it belongs to, which sends no "pointer left" when it is taken away.
 */
/** The dialogs on the page that ask something. By element, not by count: a goal toast going as a card came left the count the same. */
export const dialogsUp = (): Set<Element> => new Set(document.querySelectorAll('[role="dialog"]:not([aria-modal="false"]),[role="alertdialog"]'));
/** Has a dialog opened since `was`? */
export const dialogSince = (was: ReadonlySet<Element>): boolean => [...dialogsUp()].some(d => !was.has(d));

/** Calls `close` when a dialog opens or `host` leaves the page. Returns the way to stop watching. */
export function watchDialogs(host: () => Node | null | undefined, close: () => void): () => void {
  const was = dialogsUp();
  const mo = new MutationObserver(() => { const h = host(); if ((h && !h.isConnected) || dialogSince(was)) close(); });
  mo.observe(document.body, { childList: true, subtree: true });
  return () => mo.disconnect();
}
