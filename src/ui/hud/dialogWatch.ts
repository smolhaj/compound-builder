/**
 * A hover card goes when a dialog opens: the pointer resting where it was is no reason to lie over what the player is asked (words175, a
 * tooltip over "What to do now" behind a visitor's card). It also goes with the control it belongs to, which sends no "pointer left" when it is taken away.
 */
export const dialogsUp = (): number => document.querySelectorAll('[role="dialog"],[role="alertdialog"]').length;

/** Calls `close` when one more dialog opens or `host` leaves the page. Returns the way to stop watching. */
export function watchDialogs(host: () => Node | null | undefined, close: () => void): () => void {
  let n = dialogsUp();
  const mo = new MutationObserver(() => { const k = dialogsUp(), h = host(); if (k > n || (h && !h.isConnected)) close(); n = k; });
  mo.observe(document.body, { childList: true, subtree: true });
  return () => mo.disconnect();
}
