import { describe, expect, it } from 'vitest';
import { CROPS, CROP_SLOTS, cropColor, cropSlotsFor, REGION_CROPS, type Rgb } from './cropCalendar';

const green = (c: Rgb) => c[1] > c[0] + 0.05 && c[1] > c[2] + 0.1;
const tan = (c: Rgb) => c[0] > 0.42 && c[0] >= c[1] - 0.02;
const white = (c: Rgb) => Math.min(...c) > 0.6;

describe('cropCalendar', () => {
  it('every region fills the shader slots with cumulative shares ending at 1', () => {
    for (const kind of Object.keys(REGION_CROPS) as Array<keyof typeof REGION_CROPS>) {
      const s = cropSlotsFor(kind, 200);
      expect(s.colors).toHaveLength(CROP_SLOTS);
      expect(s.cum).toHaveLength(CROP_SLOTS);
      expect(s.cum[CROP_SLOTS - 1]).toBe(1);
      for (let i = 1; i < CROP_SLOTS; i++) expect(s.cum[i]).toBeGreaterThanOrEqual(s.cum[i - 1]);
    }
  });

  it('corn belt: green canopy in July, dry tan at harvest, black soil at planting', () => {
    expect(green(cropColor(CROPS.corn, 205))).toBe(true);
    expect(tan(cropColor(CROPS.corn, 280))).toBe(true);
    const plant = cropColor(CROPS.corn, 122);
    expect(Math.max(...plant)).toBeLessThan(0.25);
    expect(green(cropColor(CROPS.soy, 215))).toBe(true);
    // soybeans turn yellow before the corn is dry
    const soySep = cropColor(CROPS.soy, 256);
    expect(soySep[0]).toBeGreaterThan(0.45);
  });

  it('regional signatures: cotton white in early October, grass seed gold in July and green in January', () => {
    expect(white(cropColor(CROPS.cotton, 280))).toBe(true);
    expect(tan(cropColor(CROPS.grassSeed, 185))).toBe(true);
    expect(green(cropColor(CROPS.grassSeed, 15))).toBe(true);
    expect(green(cropColor(CROPS.alfalfa, 190))).toBe(true);
    expect(tan(cropColor(CROPS.rangePasture, 230))).toBe(true);
  });

  it('summer fallow is disced brown soil, not a pale gray-cream block beside the wheat', () => {
    const lum = (c: number[]) => 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2];
    for (const doy of [150, 195, 225]) {
      const f = cropColor(CROPS.fallow, doy);
      expect(lum(f)).toBeLessThan(0.32);
      expect(f[0] - f[2]).toBeGreaterThan(0.12);   // warm, not gray
    }
  });

  it('plains prairie is a tawny olive in July, not the pale cream of the shared range pasture', () => {
    const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const prairie = cropColor(CROPS.prairie, 196), range = cropColor(CROPS.rangePasture, 196);
    expect(lum(prairie)).toBeLessThan(lum(range) * 0.85);
    expect(prairie[0]).toBeGreaterThan(prairie[2] * 2);   // warm, not gray
    expect(cropSlotsFor('plains', 196).crops).toContain('prairie');
    expect(cropSlotsFor('plains', 196).crops).not.toContain('rangePasture');
    expect(cropSlotsFor('mountain', 196).crops).toContain('rangePasture');   // other regions keep theirs
  });
  it('wraps smoothly around the new year', () => {
    for (const keys of Object.values(CROPS)) {
      const a = cropColor(keys, 365), b = cropColor(keys, 1);
      for (let i = 0; i < 3; i++) expect(Math.abs(a[i] - b[i])).toBeLessThan(0.05);
    }
  });
});

describe('cropTexture (farmland 83)', () => {
  it('gives every crop a field-work kind the terrain shader reads', async () => {
    const { cropTexture } = await import('./cropCalendar');
    for (const id of Object.keys(CROPS) as Array<keyof typeof CROPS>) expect([0, 1, 2, 3, 4]).toContain(cropTexture(id));
    expect(cropTexture('hay')).toBe(1);
    expect(cropTexture('corn')).toBe(2);
    expect(cropTexture('rangePasture')).toBe(3);
    expect(cropTexture('fallow')).toBe(4);
  });
});
