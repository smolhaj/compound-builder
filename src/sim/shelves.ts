/**
 * The Shop's shelves: every raw material the family can buy, grouped the
 * way they are used (Building, Fencing, Bunker, Water, Power, Food, ...).
 * The Supplies tab no longer has its own long dropdown: everything is
 * bought here. A material may sit on more than one shelf (wire is both
 * fencing and building). Pure (tested).
 */
import type { MaterialId } from './materials';
import { BUGOUT_GOODS, HARDEN_GOODS, KIT_GOODS, WATCH_GOODS } from './gear';

export type ShelfTab = 'build' | 'fencing' | 'bunker' | 'water' | 'power' | 'food' | 'household' | 'learning' | 'fuel' | 'defense' | 'enclosure';

export const SHELF_TABS: ReadonlyArray<[ShelfTab, string]> = [
  ['build', 'Building'], ['fencing', 'Fencing'], ['bunker', 'Bunker'], ['water', 'Water'], ['power', 'Power'], ['food', 'Food & farm'], ['household', 'Medical & household'], ['learning', 'Courses & evenings'], ['fuel', 'Fuel & hire'], ['defense', 'Kit & security'], ['enclosure', 'Domes'],
];

/** The domed compound's kits (sim/dome/): ordered by the dome's stage bills; each is a contractor's kit with its erectors. */
export const DOME_GOODS: MaterialId[] = ['dome_earthbag', 'dome_geodesic_kit', 'dome_glass_kit', 'dome_arcology_kit', 'dome_geodesic_panels', 'dome_glass_panels', 'dome_arcology_panels', 'dome_air_plant', 'dome_airlock', 'dome_fitout', 'dome_dig', 'dome_rock', 'dome_shoring', 'dome_dewater', 'dome_skirtwork', 'concrete', 'rebar'];

export const SHELVES: Record<ShelfTab, MaterialId[]> = {
  enclosure: DOME_GOODS,
  build: ['lumber', 'fieldstone', 'concrete', 'roofing', 'hardware', 'wire', 'seedlings', 'greenhouse_kit', 'greenhouse_pro_kit', 'tunnel_kit_small', 'tunnel_kit_high', 'poly_film', 'aqua_kit', 'fruit_trees', 'modular_unit'],
  fencing: ['wire', 'hardware', 'lumber', 'seedlings', 'container', 'rebar', 'concrete', 'cable', 'roofing'],
  bunker: ['rebar', 'membrane', 'container', 'blast_door', 'blast_valve', 'nbc_filter', 'filter_set', 'culvert', 'egress_hatch', 'passage_hatch', 'lead_sheet', 'faraday_mesh', 'bunker_works'],
  water: ['water_jugs', 'ibc_tote', 'water_trailer', 'water_filter', 'water_bleach', 'ro_system', 'softener', 'greywater', 'hand_pump', 'spring_box', 'pipe', 'fixtures', 'pump', 'drilling', 'tank', 'septic_tank'],
  power: ['solar_panel', 'battery', 'inverter', 'generator', 'cable', 'hydro_set', 'penstock', 'wind_turbine', 'tilt_tower'],
  food: ['seed', 'seed_heirloom', 'seed_cover', 'manure', 'lids', 'lids_reuse', 'canner', 'dehydrator', 'crocks', 'grain_mill', 'fishing_gear', 'snares', 'trap_line', 'smoker', 'goat', 'cow', 'pig', 'sow', 'boar', 'steer', 'sheep', 'rabbit', 'hay', 'feed', 'vet_kit', 'cheese_kit', 'bee_nuc', 'hive_supplies', 'maple_taps', 'trout_fry', 'crayfish_stock', 'fish_feed', 'tilapia_fry', 'jon_boat', 'skiff'],
  household: ['meds', 'potassium_iodide', 'geiger_counter', 'antibiotics', 'splints', 'ors', 'dental_kit', 'midwife_kit', 'medical_books', 'clinic_suite', 'hygiene', 'traps', 'tent', 'sleeping_bag', 'kibble', 'dogbed', 'doghouse', 'cat', 'reading_glasses', 'cane'],
  learning: ['games', 'game_pieces', 'instrument', 'guitar_strings', 'music_player', 'batteries', 'novels', 'paperbacks_bag', 'toys', 'picture_books', 'manuals', 'course_firstaid', 'course_ham', 'course_engines', 'course_welding', 'course_carpentry', 'course_wiring', 'course_gardening', 'course_husbandry', 'course_canning', 'course_hunter'],
  fuel: ['fuel', 'vehicle_parts', 'stabilizer', 'firewood', 'excavator', 'plow', 'gun_safe', 'gun_cleaning'],
  defense: [...KIT_GOODS, ...WATCH_GOODS, ...HARDEN_GOODS, ...BUGOUT_GOODS],
};

/** Shelves that hold something the plans still lack, with how many materials. */
export function shelvesNeeding(need: Partial<Record<MaterialId, number>>): Partial<Record<ShelfTab, number>> {
  const out: Partial<Record<ShelfTab, number>> = {};
  for (const [tab] of SHELF_TABS) {
    const n = SHELVES[tab].filter(m => (need[m] ?? 0) > 0).length;
    if (n) out[tab] = n;
  }
  return out;
}
