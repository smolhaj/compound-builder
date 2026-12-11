import { describe, expect, it } from 'vitest';
import { lazyDataTexture } from './lazyTexels';

describe('lazyDataTexture', () => {
  it('builds at the first read, releases after the upload, and rebuilds for a second upload (a new GL context after a new game)', () => {
    let builds = 0;
    const tex = lazyDataTexture(2, 2, () => { builds++; return new Uint8Array(16).fill(7); });
    expect(builds).toBe(0);
    expect((tex.image.data as Uint8Array)[0]).toBe(7);
    expect(builds).toBe(1);
    tex.onUpdate?.(tex);                                      // what three calls once the GPU has the image
    expect(tex.onUpdate).toBeNull();
    const again = tex.image.data as Uint8Array;               // a second renderer uploads the same texture: it must get pixels, never null
    expect(again).toBeInstanceOf(Uint8Array);
    expect(again.length).toBe(16);
    expect(builds).toBe(2);
    expect(tex.onUpdate).toBeTypeOf('function');
  });
  it('a caller that writes null itself (the older release) is rebuilt on the next read as well', () => {
    const tex = lazyDataTexture(1, 1, () => new Uint8Array(4));
    void tex.image.data;
    (tex.image as { data: unknown }).data = null;
    expect(tex.image.data).toBeInstanceOf(Uint8Array);
  });
});
