// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { lazyPiece } from './lazyPiece';

const Hello = ({ who }: { who: string }) => <b>hello {who}</b>;

describe('a panel that loads when it is first shown', () => {
  it('holds the place until the module is in, then draws at once, and asks for it only once', async () => {
    let asked = 0;
    const piece = lazyPiece(async () => { asked++; return { Hello }; });
    const Panel = piece.show('Hello', <i>opening</i>);
    expect(asked).toBe(0);
    expect(renderToStaticMarkup(<Panel who="you" />)).toBe('<i>opening</i>');
    await Promise.all([piece.load(), piece.load()]);
    expect(renderToStaticMarkup(<Panel who="you" />)).toBe('<b>hello you</b>');
    expect(asked).toBe(1);
  });
  it('a failed download is asked for again at the next opening', async () => {
    let n = 0;
    const piece = lazyPiece(async () => { if (n++ === 0) throw new Error('offline'); return { Hello }; });
    const warn = console.warn; console.warn = () => undefined;
    try { await piece.load(); } finally { console.warn = warn; }
    await piece.load();
    const Panel = piece.show('Hello');
    expect(renderToStaticMarkup(<Panel who="again" />)).toContain('again');
  });
});
