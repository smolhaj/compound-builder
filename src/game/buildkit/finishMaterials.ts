/** Wall and roof finishes (sim/finishes.ts) to the kit's shared materials, and a swatch of each for the placing card and the catalog. */
import { kitMaterial, type KitMaterialId } from './materials';

export const WALL_MAT: Record<string, KitMaterialId> = { board_batten: 'board_batten', lap: 'timber_lap', painted_lap: 'lap_white', log: 'log_wall', stone: 'fieldstone', cut_stone: 'ashlar', stucco: 'stucco', shake: 'shake', steel_rust: 'shell_rust', steel_forest: 'shell_forest', steel_navy: 'shell_navy', steel_grey: 'shell_grey' };
export const ROOF_MAT: Record<string, KitMaterialId> = { standing_seam: 'metal_roof', asphalt: 'shingle', shake: 'shake', sod: 'sod' };

const _sw = new Map<string, string>();
/** A small picture of a material (its own procedural texture) as a data URL, or null with no DOM (server render, tests). */
export function swatchOf(id: KitMaterialId): string | null {
  if (typeof document === 'undefined') return null;
  const hit = _sw.get(id);
  if (hit) return hit;
  try {
    const img = kitMaterial(id).map?.image as CanvasImageSource | undefined;
    if (!img) return null;
    const c = document.createElement('canvas');
    c.width = c.height = 56;
    const g = c.getContext('2d');
    if (!g) return null;
    g.drawImage(img, 0, 0, 56, 56);
    const url = c.toDataURL('image/png');
    _sw.set(id, url);
    return url;
  } catch { return null; }
}
