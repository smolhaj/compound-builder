import { describe, expect, it } from 'vitest';

const FILES = import.meta.glob<string>('/src/ui/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

describe('style shorthands', () => {
  // React warns (and can mis-style on a re-render) when a style object sets the `font` shorthand next to fontSize / fontWeight / lineHeight
  // and one of the longhands later comes or goes. Buttons that should inherit the page font spell the longhands out instead.
  it("no HUD style uses font: 'inherit'", () => {
    const hits = Object.entries(FILES).filter(([f]) => !/\.test\./.test(f)).flatMap(([f, text]) => text.split('\n').map((l, i) => (/\bfont: ?'inherit'/.test(l) ? `${f}:${i + 1}` : '')).filter(Boolean));
    expect(hits).toEqual([]);
  });
});
