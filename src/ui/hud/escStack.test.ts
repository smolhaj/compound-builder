import { describe, expect, it } from 'vitest';
import { ESC_ORDER, ESC_WINDOW_SELECTOR, NO_ESC, escOnPointerRelease, escOwns, escTop, escTopOf, rememberEscTop, searchEsc } from './escStack';

describe('esc stack', () => {
  it('is empty when nothing is up', () => expect(escTop(NO_ESC)).toBeNull());
  it('closes one thing per press, in order', () => {
    const all = { tool: true, overlay: true, window: true, camera: true, view: true, drawer: true };
    const seen: string[] = [];
    let s = { ...all };
    for (let i = 0; i < 8; i++) { const l = escTop(s); if (!l) break; seen.push(l); s = { ...s, [l]: false }; }
    expect(seen).toEqual([...ESC_ORDER]);
    expect(seen).toEqual(['tool', 'overlay', 'window', 'camera', 'view', 'drawer']);
  });
  it('a tool, a window or a decision keeps the drawer open', () => {
    for (const l of ['tool', 'overlay', 'window', 'camera'] as const) expect(escTop({ ...NO_ESC, drawer: true, [l]: true })).toBe(l);
    expect(escTop({ ...NO_ESC, drawer: true })).toBe('drawer');
  });
  it('the stack owns the drawer and the View box only', () => {
    expect(ESC_ORDER.filter(escOwns)).toEqual(['view', 'drawer']);
  });
  it('remembers the layer decided for one press, so a later listener does not act on what just closed', () => {
    const press = {}, other = {};
    expect(escTopOf(press)).toBeUndefined();   // Classic layout: no stack listener saw it
    rememberEscTop(press, 'window');
    rememberEscTop(other, 'camera');
    expect(escTopOf(press)).toBe('window');
    expect(escTopOf(other)).toBe('camera');
  });
  it('counts the self-closing menus and the photo viewer as windows', () => {
    for (const id of ['top-menu-panel', 'top-overflow-menu', 'bar-popover', 'save-menu-panel', 'save-slots-dialog', 'photo-viewer']) expect(ESC_WINDOW_SELECTOR).toContain(`"${id}"`);
  });
  it('a mouse release in Walk (the first Esc) leaves the camera only when nothing sits above it', () => {
    expect(escOnPointerRelease({ ...NO_ESC, camera: true })).toBe('leave-camera');
    expect(escOnPointerRelease({ ...NO_ESC, camera: true, drawer: true })).toBe('leave-camera');
    expect(escOnPointerRelease({ ...NO_ESC, camera: true, window: true })).toBe('none');
    expect(escOnPointerRelease({ ...NO_ESC, camera: true, tool: true })).toBe('none');
    expect(escOnPointerRelease(NO_ESC)).toBe('none');
  });
});

describe('Esc in a drawer search box', () => {
  it('clears the text first, then closes: two presses after typing, one with an empty box', () => {
    expect(searchEsc('wall')).toBe('clear');
    expect(searchEsc('')).toBe('close');
  });
});
