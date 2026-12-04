/**
 * Last-resort logging: an error or a rejected promise nobody caught is written to the console with a tag
 * (and kept in a short ring for the recover screen), never thrown at the player. Install once at boot.
 */
export interface LoggedError { at: number; kind: 'error' | 'rejection'; message: string }
const ring: LoggedError[] = [];
const MAX = 20;

export function recentErrors(): readonly LoggedError[] { return ring; }

function msg(x: unknown): string {
  if (x instanceof Error) return x.stack?.split('\n').slice(0, 3).join(' | ') || x.message;
  try { return typeof x === 'string' ? x : JSON.stringify(x) ?? String(x); } catch { return String(x); }
}

function note(kind: LoggedError['kind'], x: unknown): void {
  ring.push({ at: Date.now(), kind, message: msg(x) });
  if (ring.length > MAX) ring.shift();
  console.error(`[cb] unhandled ${kind}:`, x);
}

export function installGlobalErrors(): () => void {
  const onErr = (e: ErrorEvent) => note('error', e.error ?? e.message);
  const onRej = (e: PromiseRejectionEvent) => note('rejection', e.reason);
  window.addEventListener('error', onErr);
  window.addEventListener('unhandledrejection', onRej);
  return () => { window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onRej); };
}
