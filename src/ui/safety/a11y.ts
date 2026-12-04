/**
 * Icon-only buttons (a lone symbol or one letter) get an aria-label from their title, so a screen reader
 * says "Skip the tips" instead of "multiplication sign". Runs on DOM changes; never touches a button that
 * already has a name of its own.
 */
export function installIconLabels(root: HTMLElement = document.body): () => void {
  const fix = (el: Element) => {
    if (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')) return;
    const title = el.getAttribute('title');
    if (title && (el.textContent ?? '').trim().length <= 2) el.setAttribute('aria-label', title);
  };
  const scan = (n: ParentNode) => n.querySelectorAll('button[title],[role="button"][title]').forEach(fix);
  let queued = false;
  const mo = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; scan(root); });
  });
  scan(root);
  mo.observe(root, { childList: true, subtree: true });
  return () => mo.disconnect();
}
