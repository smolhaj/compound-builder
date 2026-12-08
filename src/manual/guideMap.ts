/**
 * Hints for the Field Guide's index (see entries.ts) for entries that were written before the hints existed. A new system does not
 * need to be listed here: write the same hints as comments inside its own entry. Each `ref` is `section-id/Heading`, or a heading
 * that is unique. A test fails when a ref does not resolve, so a renamed heading cannot silently drop out of the index.
 * `when` keys: a drawer id, `drawer/page` (ui/hud/subPages.ts) or `building:kit-id`.
 */
export interface Seed { ref: string; need?: string[]; see?: string[]; when?: string[] }

export const SEEDS: readonly Seed[] = [
  { ref: 'pillars/Water', need: ['my water is bad', 'we are running out of water', 'the well ran dry', 'how do I get water'], see: ['staff-hiding/Radiation, thirst and cold'], when: ['utilities/water'] },
  { ref: 'pillars/Food', need: ['we are running out of food', 'the food is going bad', 'everyone is hungry', 'how much food do I need'], see: ['farm/Keeping food', 'family/Spend it now and the pantry warning'], when: ['supplies/plan', 'supplies/stores'] },
  { ref: 'pillars/Power', need: ['the power is out', 'the batteries ran out at night', 'how do I get power'], when: ['utilities/power'] },
  { ref: 'pillars/Defense', need: ['how safe are we', 'what does the defense score mean'], see: ['raids/At the gate'], when: ['defense/score'] },
  { ref: 'staff-hiding/Radiation, thirst and cold', need: ['someone is freezing', 'we are cold', 'someone is thirsty', 'radiation sickness', 'the firewood is low'], see: ['pillars/Water', 'pillars/Power'], when: ['utilities/heat'] },
  { ref: 'shop/Medical & household', need: ['someone has a fever', 'someone is hurt', 'someone is sick', 'we need medicine', 'a wound will not heal'], see: ['staff-hiding/Radiation, thirst and cold'], when: ['family/medical', 'building:clinic'] },
  { ref: 'raids/At the gate', need: ['strangers are at the gate', 'someone asks to come in', 'a crew is at the door'], see: ['raids/Terms at a parley', 'Vetting arrivals'] },
  { ref: 'raids/Orders in the fight', need: ['we are being attacked', 'how do I win a raid', 'what do the orders do'], see: ['raids/Watching a raid'], when: ['defense/checks'] },
  { ref: 'staff-hiding/Hired guards', need: ['I need guards', 'my guards keep quitting'], see: ['staff-hiding/Insiders and background checks'], when: ['defense/staff'] },
  { ref: 'staff-hiding/Insiders and background checks', need: ['someone is leaking our layout', 'I do not trust a new hire'], see: ['Vetting arrivals'] },
  { ref: 'neighbors-trade/Swap days', need: ['I want to trade', 'a neighbor wants a favor', 'what can I sell'], see: ['neighbors-trade/Favors and debts', 'neighbors-trade/Seasonal prices'], when: ['outside/neighbors'] },
  { ref: 'neighbors-trade/Favors and debts', need: ['a neighbor is angry with us', 'we owe a neighbor'], see: ['neighbors-trade/Debts that turn bitter'] },
  { ref: 'shop/Money (the Money tab)', need: ['we are out of money', 'how do I earn money'], see: ['family/Jobs'], when: ['family/work'] },
  { ref: 'family/Skills', need: ['who should do what', 'how do I learn a skill', 'nobody here knows how'], see: ['family/Courses'], when: ['family/people', 'family/classes'] },
  { ref: 'threats/Weather', need: ['a storm is coming', 'the weather turned bad'], see: ['threats/The disasters'] },
  { ref: 'farm/Field crops', need: ['what do I plant', 'the harvest failed'], see: ['farm/Seed, soil and rotation'], when: ['supplies/fields'] },
  { ref: 'farm/Livestock', need: ['I want animals', 'an animal died'], when: ['supplies/animals'] },
  { ref: 'first-hour/Do these in order', need: ['I just started and do not know what to do', 'what do I do first'], see: ['first-hour/Read the goal card'] },
  { ref: 'hud/Views and cameras', need: ['I cannot see inside the house', 'how do I move the camera'] },
  { ref: 'hud/Keys', need: ['what is the key for this', 'is there a shortcut'] },
  { ref: 'hud/Settings and saving', need: ['how do I save', 'the game runs slowly'] },
  { ref: 'dome/Air and water', need: ['the dome air is bad'], when: ['utilities/dome'] },
  { ref: 'starting/Buying more land', need: ['I want more land'], when: ['land/next'] },
];
