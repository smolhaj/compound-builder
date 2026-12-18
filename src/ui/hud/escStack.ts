/**
 * One ordered close stack for Esc (docs/UX_AUDIT.md 11.5), pure. One press closes one thing: the topmost layer that is up.
 *   tool > overlay (a decision, the recap, the welcome card) > window (Board, Shop, new game, schedule, a menu) > camera mode > view box > drawer
 * Layers the stack `owns` it closes itself (the welcome card, the View box, the drawer); for the others the layer's own handler
 * does the closing, and the stack only makes sure nothing underneath closes on the same press.
 */
export type EscLayer = 'tool' | 'overlay' | 'window' | 'camera' | 'view' | 'drawer';
export const ESC_ORDER: readonly EscLayer[] = ['tool', 'overlay', 'window', 'camera', 'view', 'drawer'];
export type EscSnapshot = Record<EscLayer, boolean>;
export const NO_ESC: EscSnapshot = { tool: false, overlay: false, window: false, camera: false, view: false, drawer: false };

/** The layer this press belongs to, or null when nothing is up. */
export function escTop(s: EscSnapshot): EscLayer | null {
  return ESC_ORDER.find(l => s[l]) ?? null;
}
/** Whether the stack closes the layer itself (true) or leaves it to the layer's own Esc handler (false). */
export const escOwns = (l: EscLayer): boolean => l === 'view' || l === 'drawer';

/**
 * Markers of the windows that close themselves on Esc and are not store state (menus, popovers, the photo viewer). The stack treats any
 * of them being up as the `window` layer, so one press closes it and nothing underneath.
 */
export const ESC_WINDOW_SELECTOR = '[data-testid="top-menu-panel"],[data-testid="top-overflow-menu"],[data-testid="bar-popover"],[data-testid="quick-task-menu"],[data-testid="save-menu-panel"],[data-testid="save-slots-dialog"],[data-testid="photo-viewer"],[data-testid="keys-sheet"]';

/**
 * The layer each Esc press belongs to, decided once per keydown (first listener) and read by the others: a handler further down
 * (the camera) must not act on a layer that closed a moment earlier in the same press.
 */
const decided = new WeakMap<object, EscLayer | null>();
export function rememberEscTop(e: object, top: EscLayer | null): void { decided.set(e, top); }
/** The layer this press was decided for; `undefined` when no stack listener saw it (the Classic layout). */
export function escTopOf(e: object): EscLayer | null | undefined { return decided.get(e); }

/**
 * The browser eats the Esc press that releases the mouse in Walk / Fly (no keydown reaches the page), so the release itself stands for that press:
 * it leaves the camera mode only when the camera is the top layer (a tool, a card or a window would have taken the press first). One Esc, one thing.
 */
export function escOnPointerRelease(s: EscSnapshot): 'leave-camera' | 'none' {
  return escTop(s) === 'camera' ? 'leave-camera' : 'none';
}

/** Esc inside a drawer's search box: with text in it, clear the text; with none, close the drawer (two presses at most, not three). Pure. */
export const searchEsc = (query: string): 'clear' | 'close' => (query ? 'clear' : 'close');
