// @vitest-environment node
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadAllPieces } from '../lazyPiece';
import { renderToStaticMarkup } from 'react-dom/server';
import { useGameStore } from '../../store/gameStore';
import { newGame } from '../../sim/state';
import { planStructure } from '../../sim/construction';
import { BLUEPRINTS } from '../../sim/blueprints';
import { planRun } from '../../sim/perimeter';
import { setFocus } from '../../sim/priority';
import { DogsPanel } from '../DogsPanel';
import { adoptDog } from '../../sim/pets';
import { BuildMenu } from './BuildMenu';
import { ProjectsTab } from './ProjectsTab';
import { TerrainLegendChip } from '../Hud';
import { useWorldStore } from '../../store/worldStore';
// These cases exercise the Classic panels; layout A is the default since 2026-11-18.
Object.assign(useWorldStore.getInitialState(), { layout: 'classic' });
import { ShopWindow } from '../ShopWindow';
import { FarmPanel } from '../FarmPanel';
import { FarmTab } from '../FarmTab';
import { WeekenderPanel } from '../WeekenderPanel';
import { CommsPlanCard } from '../CommsPlanCard';
import { agreePlan } from '../../sim/commsPlan';
import { newWeekend } from '../../sim/weekender';
import { pondOf } from '../../sim/farm';
import { useFeelStore } from '../../store/feelStore';

beforeAll(async () => { await loadAllPieces(); });   // (the drawers' panels load when first opened; a string render cannot wait for them)

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const withGame = (mut: (g: ReturnType<typeof newGame>) => void) => {
  const g = newGame(11); g.structures = []; g.perimeter = []; g.site = { ...g.site, gwDepth: 65 };
  mut(g);
  // server rendering reads the store's initial snapshot, so set it there
  Object.assign(useGameStore.getInitialState(), { game: g, tool: null, selected: null });
};

/** Folded groups render closed by default; the tests that read their contents open them (the fold state is remembered in localStorage). */
const withFoldsOpen = <T,>(fn: () => T): T => {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => '1', setItem: () => undefined }, configurable: true });
  try { return fn(); } finally { if (prev) Object.defineProperty(globalThis, 'localStorage', prev); else delete (globalThis as Record<string, unknown>).localStorage; }
};

describe('the guided HUD (server-rendered)', () => {
  // (these check the Next-steps cards, which wait behind the first-hour goals card while it is up: fold it away first; the goals card has its own tests below)
  beforeEach(() => { Object.assign(useFeelStore.getInitialState(), { goalsClosed: 'dismissed' }); });
  afterEach(() => { Object.assign(useFeelStore.getInitialState(), { goalsClosed: null }); });
  it('greys the bunker rooms with a reason, highlights the next step and lists what the bunker needs', () => {
    withGame(() => undefined);
    const t = text(withFoldsOpen(() => renderToStaticMarkup(<BuildMenu />)));
    expect(t).toContain('needs a hatch or stairwell first');
    expect(t).toContain('The bunker needs, in order');
    expect(t).toContain('Get operational');
    expect(t).toContain('Next steps');
    expect(t).toContain('Long-term goals');
    expect(t).toContain('Enclose the compound');
    expect(t).toContain('A bunker underneath');
    expect(t).toMatch(/water is 213 ft down/i);
    expect(t).toContain('Wall my property');
    expect(t).toContain('Cheap in cash');
  });

  it('opens the bunker once there is a hatch', () => {
    withGame(g => { planStructure(g, 'bunker_hatch', 0, 0, 0); });
    const t = text(renderToStaticMarkup(<BuildMenu />));
    expect(t).not.toContain('needs a hatch or stairwell first');
  });

  it('shows the pace and the slow-going hint on the Projects tab', () => {
    withGame(g => {
      planStructure(g, 'timber_cabin', 0, 0, 0);
      const i = g.people.findIndex(p => !p.kid && !p.elder);
      g.people[i].job = { title: 'Clerk', wage: 120 } as never; g.personState[i].employed = true;
    });
    const t = text(renderToStaticMarkup(<ProjectsTab />));
    expect(t).toContain('At the family');
    expect(t).toMatch(/Slow going/);
  });

  it('the Shop marks what the plans lack as needed now and offers to order it', () => {
    withGame(g => { planStructure(g, 'timber_cabin', 0, 0, 0); });
    const t = text(renderToStaticMarkup(<ShopWindow />));
    expect(t).toContain('need ');
    expect(t).toContain('Order what the plans need');
    expect(t).toContain('Fencing');
  });

  it('prompts for firewood with an order button and a mark-trees button when the woodpile is bare', () => {
    withGame(g => { g.clock.startDoy = 330; g.stock.firewood = 0; planStructure(g, 'cottage', 5, 5, 0).stage = 99; });
    const t = text(withFoldsOpen(() => renderToStaticMarkup(<BuildMenu />)));
    expect(t).toContain('Firewood');
    expect(t).toMatch(/Order \d+ face cords? \(\$[\d,]+\)/);
    expect(t).toContain('Mark 10 trees');
    expect(t).toContain('Mark the 10 nearest trees');
  });

  it('lists a finished house that is not wired under "Finished, but not working yet", with what to do', () => {
    withGame(g => { g.utilities.grid = false; const st = planStructure(g, 'cottage', 5, 5, 0); st.stage = 99; st.finishedAt = 0; });
    const t = text(renderToStaticMarkup(<ProjectsTab />));
    expect(t).toContain('Finished, but not working yet');
    // (nothing makes power here: there is nothing to run a cable from, and a source within reach wires itself)
    expect(t).toContain('No power on the place yet');
    expect(t).toContain('Stake solar');
    expect(t).not.toContain('Lay the power cable');
  });

  it('starts the to-do line under a not-working-yet house with a capital (playthru 82)', () => {
    withGame(g => { g.utilities.grid = true; const st = planStructure(g, 'cottage', 5, 5, 0); st.stage = 99; st.finishedAt = 0; st.fixes = [{ part: 'wiring', cond: 'poor', hours: 10, done: 0, supplied: false } as never]; });
    const t = text(renderToStaticMarkup(<ProjectsTab />));
    expect(t).toContain('The old wiring is unsafe: rewire the house first');
    expect(t).not.toContain(' the old wiring is unsafe');
  });

  it('shows the work queue with "Work on this first" and the focused project marked', () => {
    withGame(g => { planStructure(g, 'cottage', 5, 5, 0); const r = planRun(g, 'split_rail', [[0, 0], [30, 0]], []); setFocus(g, r.id); });
    const t = text(renderToStaticMarkup(<ProjectsTab />));
    expect(t).toContain('Under way, in the order the family works');
    expect(t).toContain('Clear');
    expect(t).toContain('Work on this first');
  });

  it('warns a crew would stand idle when the materials are not on site', () => {
    withGame(g => { g.money = 200000; planStructure(g, 'cottage', 5, 5, 0).stage = 1; g.stock.lumber = 0; g.stock.hardware = 0; g.stock.concrete = 0; g.stock.roofing = 0; });
    const t = text(renderToStaticMarkup(<ProjectsTab />));
    expect(t).toContain('Still need 8 cubic yards of concrete');
    expect(t).toContain('Hire a crew anyway');
  });

  it('warns when the dogs need more care hours than the household has, and offers the puppies switch', () => {
    withGame(g => { for (let i = 0; i < 9; i++) adoptDog(g, { ageYears: 2, sex: i % 2 ? 'f' : 'm' }); });
    const html = renderToStaticMarkup(<DogsPanel game={useGameStore.getInitialState().game} />);
    const t = text(html);
    expect(t).toMatch(/Care takes about [\d.]+ h a day and the household can spare about/);
    expect(t).toContain('Allow puppies');
    expect(t).toContain('Fix ($220)');
  });

  it('offers the footpaths in the Build menu, and says what the walks need once the world has planned them', async () => {
    withGame(() => undefined);
    expect(text(renderToStaticMarkup(<BuildMenu />))).toContain('Footpaths');
    const { PathsPanel } = await import('./PathsPanel');
    const { useWorldStore } = await import('../../store/worldStore');
    // a planned network the world would publish: one busy walk, one to the hidden hatch
    Object.assign(useWorldStore.getInitialState(), { pathNet: { key: 'k', trails: [{ m: 40, laid: null }, { m: 20, laid: null }], edges: [
      { key: 'a~b', a: 'a', b: 'b', aName: 'old farmhouse', bName: 'barn', lenM: 40, uniqueM: 40, trips: 4, wear: 0.6, worn: 'dirt', laid: null, can: { gravel: true, stones: true, boards: true, paved: true }, hidden: false, trailIds: [0] },
      { key: 'a~h', a: 'a', b: 'h', aName: 'old farmhouse', bName: 'bunker hatch', lenM: 20, uniqueM: 20, trips: 0.1, wear: 0.2, worn: 'desire', laid: null, can: { gravel: false, stones: false, boards: false, paved: false }, hidden: true, trailIds: [1] },
    ] } });
    const t = text(renderToStaticMarkup(<PathsPanel startOpen />));
    expect(t).toContain('Footpaths');
    expect(t).toContain('Old farmhouse ↔ barn');
    expect(t).toContain('bare earth');
    // one walk is worth laying (the busy one); the hatch is never offered
    expect(t).toMatch(/Lay paths between my buildings: 1 walk, 131 ft of new gravel walk/);
    expect(t).toMatch(/All 1/);
    expect(t).not.toContain('bunker hatch');
    expect(t).toMatch(/Short: .*fieldstone/i);
  });

  it('the self-sufficient interior: the build menu lists the new pieces and the farm panel shows greenhouse, orchard, pond and yard', () => {
    withGame(g => {
      for (const [k, x] of [['greenhouse_heated', 10], ['orchard_grove', 20], ['pond', 30], ['equipment_yard', 40], ['workshop', 50]] as const) { const st = planStructure(g, k, x, 10, 0); st.stage = 5; st.finishedAt = -3000; }
      pondOf(g, g.structures.find(s => s.kind === 'pond')!.id).trout = 120;
      g.stock.trout_fry = 1;
    });
    const menu = text(withFoldsOpen(() => renderToStaticMarkup(<BuildMenu />)));
    for (const name of ['Heated greenhouse', 'Orchard grove', 'Pond', 'Sheep barn', 'Equipment yard', 'Solar farm (20 kW)', 'Battery container (60 kWh)', 'Reservoir']) expect(menu).toContain(name);
    expect(menu).toContain('Feed and power the compound');
    const farm = text(renderToStaticMarkup(<FarmPanel game={useGameStore.getInitialState().game} />));
    for (const s of ['Greenhouses', 'Heated greenhouse', 'Orchards', '48 trees', 'Pond', 'Stock trout', 'Harvest trout', 'Equipment bays', 'workshop bench']) expect(farm).toContain(s);
    expect(farm).not.toMatch(/\d\.\d{3,}/);
  });

  it('the Farm tab: calendar, fields with a crop each, the kitchen, and a food plan with no raw floats', () => {
    withGame(g => {
      for (const [k, x] of [['field', 10], ['field', 20], ['garden', 30], ['timber_cabin', 40], ['root_cellar', 50]] as const) { const st = planStructure(g, k, x, 10, 0); st.stage = 5; st.finishedAt = -300; }
      g.stock.seed = 2;
    });
    const game = useGameStore.getInitialState().game;
    const html = renderToStaticMarkup(<FarmTab game={game} />);
    expect(text(html)).toContain('The year');
    const fields = text(renderToStaticMarkup(<FarmTab game={game} />));
    expect(fields).toMatch(/Season/);
    expect(fields).not.toMatch(/\d\.\d{4,}/);
  });
  it('the weekender: the belt control and a month in numbers in the Family tab, the Weekend plan in Projects, the first-stage order as a Next step', () => {
    withGame(g => {
      g.lifestyle = 'weekend'; g.weekend = newWeekend(g.people, g.seed, g.site.miles);
      for (const ps of g.personState) ps.employed = true;
      planStructure(g, 'timber_cabin', 10, 10, 0);
      g.money = 40_000;
    });
    const game = useGameStore.getInitialState().game;
    const fam = text(renderToStaticMarkup(<WeekenderPanel />));
    expect(fam).toContain('Belt in town');
    expect(fam).toContain('A month in numbers');
    expect(fam).toContain('Tight');
    const proj = text(renderToStaticMarkup(<ProjectsTab />));
    expect(proj).toContain('Weekend plan');
    expect(proj).toMatch(/Order this stage/);
    const build = text(renderToStaticMarkup(<BuildMenu />));
    expect(build).toMatch(/Order the timber cabin/);
    expect(fam).not.toMatch(/\d\.\d{4,}/);
    void game;
  });

  it('the family plan card: offers to agree a plan, then lists the order and who is away', () => {
    withGame(g => { g.disaster.difficulty = 'standard'; });
    const none = text(renderToStaticMarkup(<CommsPlanCard />));
    expect(none).toContain('Agree on a plan');
    expect(none).toContain('no plan agreed');
    withGame(g => { agreePlan(g); });
    const set = text(renderToStaticMarkup(<CommsPlanCard />));
    expect(set).toContain('Family plan');
    expect(set).toContain('agreed');   // folded once agreed: the summary says so, the body is one tap away
    expect(set).not.toMatch(/\d\.\d{4,}/);
  });

  it('a renter sees the rent, not a sale', () => {
    withGame(g => {
      g.lifestyle = 'weekend'; g.weekend = newWeekend(g.people, g.seed, g.site.miles, 'rent');
    });
    const fam = text(renderToStaticMarkup(<WeekenderPanel />));
    expect(fam).toContain('The rented place in town');
    expect(fam).toMatch(/Rent \$[\d,]+ a month/);
    expect(fam).not.toContain('Sells for');
  });

  it('the Farm lives under Supplies: one row of right-hand tabs, a Stores | Farm switch, and a Next-step link that lands on the Farm', async () => {
    const { Hud } = await import('../Hud');
    (globalThis as unknown as { location: { search: string } }).location = { search: '' };
    withGame(g => { const st = planStructure(g, 'field', 10, 10, 0); st.stage = 5; st.finishedAt = -300; });
    Object.assign(useFeelStore.getInitialState(), { firstHourHud: false });   // (the first-hour tab hiding has its own test below)
    // the default: Family, with no tab called Farm beside Supplies
    Object.assign(useGameStore.getInitialState(), { hudFocus: null });
    const plain = text(renderToStaticMarkup(<Hud />));
    expect(plain).toContain('Supplies');
    expect(plain).not.toMatch(/Supplies\s+Farm\s+Utilities/);
    // a deep link to Supplies > Farm
    Object.assign(useGameStore.getInitialState(), { hudFocus: { right: 'supplies', supplies: 'farm' } });
    const farm = text(renderToStaticMarkup(<Hud />));
    expect(farm).toMatch(/Stores\s+Farm/);
    expect(farm).toContain('Season');
    expect(farm).toContain('Food plan');
    Object.assign(useGameStore.getInitialState(), { hudFocus: { right: 'supplies', supplies: 'stores' } });
    const stores = text(renderToStaticMarkup(<Hud />));
    expect(stores).toMatch(/Stores\s+Farm/);
    expect(stores).toContain('Stockpile');
    Object.assign(useGameStore.getInitialState(), { hudFocus: null });
  });
});

describe('modal layering', () => {
  const z = (html: string) => Number(/z-index:(\d+)/.exec(html)?.[1] ?? 0);
  it('a pending gate card and the report card sit above the Shop window (a decision must never hide behind a modal)', async () => {
    const { GateCard } = await import('../GateCard');
    const { ReportCard } = await import('../ReportCard');
    withGame(g => { g.gate.pending = { id: 'e1', kind: 'break_in', day: 1, title: 'Someone is in the house', dossier: [], size: 2, armed: false, strength: 10, wants: {}, stances: ['call_911', 'shout', 'confront'] } as never; });
    const gate = renderToStaticMarkup(<GateCard />);
    expect(gate).toContain('Someone is in the house');
    const shop = renderToStaticMarkup(<ShopWindow />);
    expect(z(gate)).toBeGreaterThan(z(shop));
    withGame(g => { g.ending = { kind: 'wipe', day: 400, continued: false } as never; });
    const rep = renderToStaticMarkup(<ReportCard />);
    if (rep) expect(z(rep)).toBeGreaterThan(z(shop));
  });
});

describe('decision cards beside an open drawer', () => {
  it('a card docks in the free part of the screen while a drawer is open and stays centered otherwise', async () => {
    const { cardDock, drawerWidth, EDGE } = await import('./drawerRegistry');
    expect(cardDock(1280, 1, false)).toBeNull();
    const d = cardDock(1280, 1, true)!;
    expect(d.left + Math.min(520, d.maxWidth) / 2).toBeLessThanOrEqual(1280 - EDGE - drawerWidth(1280));   // the card's right edge stays left of the drawer
    expect(d.left - Math.min(520, d.maxWidth) / 2).toBeGreaterThanOrEqual(16 + 320);   // and clear of the What-to-do card on the left (playthru 82)
    const narrow = cardDock(1100, 1, true)!, free = 1100 - 2 * EDGE - drawerWidth(1100);
    expect(narrow.left).toBe(Math.round(EDGE + free / 2));   // too narrow to dock beside both: old rule (centered in the free part)
  });
  it('the Shop will not open while a decision is up, and closes itself when one arrives', async () => {
    const { decisionPending } = await import('../../sim/felt/state');
    const base = newGame(11), held = structuredClone(base);
    held.gate.pending = { id: 'e1', kind: 'break_in', day: 1, title: 'x', dossier: [], size: 2, armed: false, strength: 10, wants: {}, stances: ['shout'] } as never;
    useGameStore.setState({ game: base, shopOpen: false, cutscene: null });
    useGameStore.getState().openShop(true);
    expect(useGameStore.getState().shopOpen).toBe(true);
    useGameStore.getState().openShop(false);
    useGameStore.setState({ game: held });
    expect(decisionPending(held)).toBe(true);
    useGameStore.getState().openShop(true);
    expect(useGameStore.getState().shopOpen).toBe(false);
    useGameStore.setState({ game: base });
  });
});

describe('the first-hour HUD', () => {
  it('shows Family only to begin with, with a Show all tabs switch; the switch brings every tab back', async () => {
    const { Hud } = await import('../Hud');
    (globalThis as unknown as { location: { search: string } }).location = { search: '' };
    withGame(() => undefined);
    Object.assign(useGameStore.getInitialState(), { hudFocus: null });
    Object.assign(useFeelStore.getInitialState(), { firstHourHud: true, showAll: false, revealed: ['family'], fresh: [] });
    const first = renderToStaticMarkup(<Hud />);
    expect(first).toContain('data-tab="family"');
    expect(text(first)).toContain('Show all tabs');
    for (const t of ['supplies', 'utilities', 'land', 'defense', 'outside', 'chronicle']) expect(first).not.toContain(`data-tab="${t}"`);
    // a revealed tab carries a "new" dot; everything shows with the switch on
    Object.assign(useFeelStore.getInitialState(), { revealed: ['family', 'defense'], fresh: ['defense'] });
    const withNew = renderToStaticMarkup(<Hud />);
    expect(withNew).toContain('data-tab="defense"');
    expect(withNew).toContain('data-testid="new-defense"');
    Object.assign(useFeelStore.getInitialState(), { showAll: true });
    const all = renderToStaticMarkup(<Hud />);
    for (const t of ['family', 'supplies', 'utilities', 'land', 'defense', 'outside', 'chronicle']) expect(all).toContain(`data-tab="${t}"`);
    expect(text(all)).toContain('Hide unused tabs');
    Object.assign(useFeelStore.getInitialState(), { firstHourHud: false, showAll: false, revealed: ['family'], fresh: [] });
  });

  it('opens Long-term goals in the first hour once the first-hour goals are folded away, and folds them after', () => {
    // (one list at a time: while the guided goals card is up, the long-term goals wait)
    Object.assign(useFeelStore.getInitialState(), { goalsClosed: null });
    withGame(() => undefined);
    expect(text(renderToStaticMarkup(<BuildMenu />))).toMatch(/Why this matters|Lay out a starter compound/);
    expect(text(renderToStaticMarkup(<BuildMenu />))).toMatch(/▸ Long-term goals/);
    Object.assign(useFeelStore.getInitialState(), { goalsClosed: 'dismissed' });
    try { localStorage.removeItem('cb.fold.longterm'); } catch { /* none */ }
    expect(text(renderToStaticMarkup(<BuildMenu />))).toMatch(/▾ Long-term goals/);
    withGame(g => { g.clock.t = 200; });
    expect(text(renderToStaticMarkup(<BuildMenu />))).toMatch(/▸ Long-term goals/);
    Object.assign(useFeelStore.getInitialState(), { goalsClosed: null });
  });
});

describe('the first-hour goals card (server-rendered)', () => {
  it('shows one goal, the count, the primary button and the why link; Next steps wait behind it', () => {
    Object.assign(useFeelStore.getInitialState(), { goalsClosed: null });
    withGame(() => undefined);
    const t = text(renderToStaticMarkup(<BuildMenu />));
    expect(t).toMatch(/Get operational\s*\d of 5/);   // (the checklist's own count: the same five chips)
    expect(t).toContain('A roof for the family');
    expect(t).toMatch(/Lay out a starter compound|tent/);
    expect(t).toContain('Why this matters');
    expect(t).not.toContain('Next steps');   // (nothing urgent yet: one list, not two)
  });
  it('folds to a single quiet row when hidden, with a way back', () => {
    Object.assign(useFeelStore.getInitialState(), { goalsClosed: 'dismissed' });
    withGame(() => undefined);
    const t = text(renderToStaticMarkup(<BuildMenu />));
    expect(t).toContain('Show goals');
    expect(t).not.toContain('Why this matters');
    Object.assign(useFeelStore.getInitialState(), { goalsClosed: null });
  });
  it('an under-sized home is a "bed for everyone" goal, with the other basics listed beside it', () => {
    Object.assign(useFeelStore.getInitialState(), { goalsClosed: null });
    withGame(g => {
      g.money = 900_000;
      const st = planStructure(g, 'timber_cabin', 0, 0, 0); st.stage = 99; st.finishedAt = 0;
      while (g.people.length < 5) { const p = structuredClone(g.people[0]); p.id = 'x' + g.people.length; g.people.push(p); g.personState.push(structuredClone(g.personState[0])); }
    });
    const t = text(renderToStaticMarkup(<BuildMenu />));
    expect(t).toContain('A bed for everyone');
    expect(t).toMatch(/1 without a bed/);
    expect(t).toContain('Also open');
    expect(t).toMatch(/Water: .*well/i);
    expect(t).toMatch(/Food: .*garden/i);
  });
  it('the "Also open" heading wraps in the narrow panel instead of being cut off (playtest 3: it read "START ANY OF THES")', () => {
    Object.assign(useFeelStore.getInitialState(), { goalsClosed: null });
    withGame(g => {
      g.money = 900_000;
      const st = planStructure(g, 'timber_cabin', 0, 0, 0); st.stage = 99; st.finishedAt = 0;
      while (g.people.length < 5) { const p = structuredClone(g.people[0]); p.id = 'x' + g.people.length; g.people.push(p); g.personState.push(structuredClone(g.personState[0])); }
    });
    const html = renderToStaticMarkup(<BuildMenu />);
    const m = /<div style="([^"]*)">Also open: start any of these now<\/div>/.exec(html);
    expect(m).not.toBeNull();
    expect(m![1]).toContain('white-space:normal');
    expect(m![1]).not.toContain('white-space:nowrap');
  });
});

describe('the Projects tab never says nothing is under way beside a stuck repair', () => {
  it('lists the stuck repair, wrapped (no truncation) with the order button, and a crew job', () => {
    withGame(g => {
      const st = planStructure(g, 'farmhouse', 0, 0, 0); st.pre = true; st.finishedAt = 0; st.stage = BLUEPRINTS.farmhouse.stages.length;
      st.fixes = [{ part: 'roof', cond: 'poor', done: 0, hours: 40, supplied: false }];
      g.money = 300_000; g.stalls = { [`f:${st.id}:roof`]: { since: g.clock.t - 32 } };
      const cab = planStructure(g, 'timber_cabin', 8, 8, 0);
      g.crews = [{ id: 'c1', target: cab.id, hiredAt: 0, hours: 12, paid: 720 }];
    });
    const html = renderToStaticMarkup(<ProjectsTab />), t = text(html);
    expect(t).not.toContain('Nothing under way');
    expect(t).toContain('Stuck and crew jobs');
    expect(t).toMatch(/has waited 32 days for/);
    expect(t).toMatch(/Order it, \$/);
    expect(t).toContain('Crew on the');
    expect(html).not.toMatch(/text-overflow:\s*ellipsis/);
  });
  it('the stuck Next-steps card is shown whole, not cut to two lines', () => {
    Object.assign(useFeelStore.getInitialState(), { goalsClosed: 'dismissed' });
    withGame(g => {
      const st = planStructure(g, 'farmhouse', 0, 0, 0); st.pre = true; st.finishedAt = 0; st.stage = BLUEPRINTS.farmhouse.stages.length;
      st.fixes = [{ part: 'roof', cond: 'poor', done: 0, hours: 40, supplied: false }];
      g.money = 300_000; g.stalls = { [`f:${st.id}:roof`]: { since: g.clock.t - 32 } };
    });
    const html = renderToStaticMarkup(<BuildMenu />);
    const card = html.slice(html.indexOf('has waited 32 days') - 400, html.indexOf('has waited 32 days') + 400);
    expect(card).not.toContain('-webkit-line-clamp');
    Object.assign(useFeelStore.getInitialState(), { goalsClosed: null });
  });
});

describe('terrain overlays say what their colors mean', () => {
  it('shows a legend line for the Sun overlay (and nothing when the overlay is off)', () => {
    Object.assign(useWorldStore.getInitialState(), { terrainMode: 'off' });
    expect(renderToStaticMarkup(<TerrainLegendChip />)).toBe('');
    Object.assign(useWorldStore.getInitialState(), { terrainMode: 'sun' });
    const t = text(renderToStaticMarkup(<TerrainLegendChip />));
    expect(t).toMatch(/Sun:.*south-facing.*north-facing/);
    Object.assign(useWorldStore.getInitialState(), { terrainMode: 'off' });
  });
});
