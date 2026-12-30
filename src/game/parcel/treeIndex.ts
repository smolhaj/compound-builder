/**
 * The parcel's trees by id. Low draws a third of the trees but must still answer for one that was marked or felled on a higher tier, so the full-density plan stands
 * behind the drawn one; it is planned the first time a tree outside the drawn set is asked for (holding it from the start cost 1.2 MB and a second plan at every replant).
 * The map itself is made on the first question.
 */
import type { ParcelTree } from './parcelTrees';

export class TreeIndex {
  private _map: Map<number, ParcelTree> | null = null;
  private readonly _drawn: readonly ParcelTree[];
  private _full: (() => ParcelTree[]) | null;
  constructor(drawn: readonly ParcelTree[], full?: () => ParcelTree[]) { this._drawn = drawn; this._full = full ?? null; }

  get(id: number): ParcelTree | undefined {
    this._map ??= new Map(this._drawn.map(t => [t.id, t]));
    return this._map.get(id) ?? (this._full ? this._everything().get(id) : undefined);
  }

  /** Every tree of the full plan, in planting order. */
  entries(): IterableIterator<[number, ParcelTree]> { return this._everything().entries(); }

  private _everything(): Map<number, ParcelTree> {
    if (this._full) { this._map = new Map(this._full().map(t => [t.id, t])); this._full = null; }
    return this._map ??= new Map(this._drawn.map(t => [t.id, t]));
  }
}
