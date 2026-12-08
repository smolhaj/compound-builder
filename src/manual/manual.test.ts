import { describe, expect, it } from 'vitest';
import { GENERATORS, LATE, buildManual, markerClose, markerOpen, searchManual, usedGenerators } from './build';
import { GLOSSARY, PROSE } from './prose';
import { MATERIALS } from '../sim/materials';
import { SHELVES } from '../sim/shelves';
import { BLURB } from '../sim/disasterBlurbs';
import { DISASTERS } from '../sim/disaster';
import { REGIONS } from '../sim/regions';
import { catalogEntries } from '../sim/buildCatalog';
import { STANCE } from '../ui/stanceText';
import { MODES } from '../sim/startModes';
import { CHIP_ORDER } from '../sim/topBarPlan';
import { CHIP_MEANING } from './gen/hud';
import { OTHER_KEYS } from './keys';
import { parseMd } from './md';

/** The generated file and the sources the key table points at, as text (Vite raw imports: no Node types needed in the app project). */
const DOCS = import.meta.glob<string>('/docs/MANUAL.md', { query: '?raw', import: 'default', eager: true });
const SOURCES = import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default' });
const readDoc = (): string | null => DOCS['/docs/MANUAL.md'] ?? null;

const FIX = 'run `npm run manual` to regenerate docs/MANUAL.md';
const manual = buildManual();

describe('docs/MANUAL.md', () => {
  it(`is up to date (${FIX})`, () => {
    const onDisk = readDoc();
    if (onDisk === null) throw new Error(`docs/MANUAL.md is missing: ${FIX}`);
    if (onDisk !== manual.markdown) {
      const a: string[] = onDisk.split('\n'), b: string[] = manual.markdown.split('\n');
      const i = a.findIndex((l, k) => l !== b[k]);
      throw new Error(`docs/MANUAL.md is stale (first difference at line ${i + 1}: file has "${(a[i] ?? '').slice(0, 80)}", the game says "${(b[i] ?? '').slice(0, 80)}"). ${FIX}.`);
    }
  });
  it(`has every generated section, marked (${FIX})`, () => {
    const onDisk = readDoc() ?? '';
    for (const name of new Set(usedGenerators())) {
      expect(onDisk, `generated section "${name}" is missing from docs/MANUAL.md: ${FIX}`).toContain(markerOpen(name));
      expect(onDisk, `generated section "${name}" has no closing marker: ${FIX}`).toContain(markerClose(name));
    }
  });
  it('registers every generator it uses, and uses every generator it registers', () => {
    const used = new Set(usedGenerators());
    for (const n of used) expect([...Object.keys(GENERATORS), ...Object.keys(LATE)], n).toContain(n);
    for (const n of [...Object.keys(GENERATORS), ...Object.keys(LATE)]) expect(used.has(n), `generator "${n}" is not used by any section`).toBe(true);
  });
  it('has no empty generated block, no "undefined" or NaN, and no metric unit in the text', () => {
    for (const s of manual.sections) {
      expect(s.md.length, s.id).toBeGreaterThan(200);
      expect(s.md, s.id).not.toMatch(/undefined|NaN|\[object/);
    }
    for (const [n, g] of Object.entries(GENERATORS)) expect(g().trim().length, n).toBeGreaterThan(20);
    const metric = /(?:\d|\))\s?(?:km|kg|mm|cm|ml|m²|m³|kcal|°C)(?![A-Za-z0-9_²³])|\b(?:meters|metres|liters?|litres?|kilometers?|kilograms?|Celsius|kcal)\b/;
    expect(manual.markdown.replace(/\b9mm\b/g, '').match(metric)?.[0] ?? null).toBeNull();
  });
  it('prose sections have unique ids and each is reachable from the contents', () => {
    expect(new Set(PROSE.map(s => s.id)).size).toBe(PROSE.length);
    for (const s of PROSE) expect(manual.markdown).toContain(`## ${s.title}`);
  });
});

describe('every player-facing thing has a description', () => {
  it('every good for sale has a name and a unit that says what one is', () => {
    const shelved = new Set(Object.values(SHELVES).flat());
    for (const m of Object.values(MATERIALS)) {
      if (m.price == null) continue;
      expect(m.name.trim().length, m.id).toBeGreaterThan(1);
      expect(m.unit.trim().length, `${m.id} has no unit text`).toBeGreaterThan(2);
    }
    // anything for sale appears in the manual, on a shelf or in the other-goods table
    for (const m of Object.values(MATERIALS)) if (m.price != null && shelved.has(m.id)) expect(manual.markdown, m.id).toContain(`| ${m.name} |`);
  });
  it('every disaster has a blurb and a definition; every mode has a line', () => {
    for (const [k, b] of Object.entries(BLURB)) { expect(b.length, k).toBeGreaterThan(30); expect(DISASTERS[k as keyof typeof DISASTERS], `${k} has no definition`).toBeTruthy(); }
    for (const [, n, b] of MODES) { expect(n.length).toBeGreaterThan(1); expect(b.length, n).toBeGreaterThan(20); }
  });
  it('every region, build piece, gate choice and top-bar chip is described', () => {
    for (const r of Object.values(REGIONS)) expect(r.blurb.length, r.id).toBeGreaterThan(20);
    for (const e of catalogEntries()) expect(e.blurb.trim().length, `${e.key} has no description`).toBeGreaterThan(10);
    for (const [k, [n, t]] of Object.entries(STANCE)) { expect(n.length, k).toBeGreaterThan(1); expect(t.length, k).toBeGreaterThan(10); }
    for (const c of CHIP_ORDER) expect(CHIP_MEANING[c].length, c).toBeGreaterThan(20);
  });
  it('the glossary has unique terms in alphabetical order', () => {
    const terms = GLOSSARY.map(g => g[0]);
    expect(new Set(terms).size).toBe(terms.length);
    expect([...terms].sort((a, b) => a.localeCompare(b))).toEqual(terms);
    for (const [, m] of GLOSSARY) expect(m.length).toBeGreaterThan(15);
  });
});

describe('keys', () => {
  it('every non-drawer key is still handled where the manual says', async () => {
    for (const k of OTHER_KEYS) {
      const load = SOURCES[`/${k.file}`];
      expect(load, `${k.file} does not exist`).toBeTruthy();
      expect(await load(), `${k.keys} (${k.file})`).toContain(k.token);
    }
  });
});

describe('markdown and search', () => {
  it('parses tables, lists, headings and paragraphs, dropping the markers', () => {
    const b = parseMd('<!-- gen:x -->\n### Head\n\nA para\nover two lines.\n\n- one\n- two\n\n| A | B |\n| --- | --- |\n| 1 | 2 \\| 3 |\n<!-- /gen:x -->');
    expect(b).toEqual([{ t: 'h3', text: 'Head' }, { t: 'p', text: 'A para over two lines.' }, { t: 'ul', items: ['one', 'two'] }, { t: 'table', head: ['A', 'B'], rows: [['1', '2 | 3']] }]);
  });
  it('finds a good, a disaster and a key by a plain word', () => {
    expect(searchManual(manual.sections, 'tornado').length).toBeGreaterThan(0);
    expect(searchManual(manual.sections, 'hand-dug well').some(h => h.section === 'build' || h.section === 'pillars')).toBe(true);
    expect(searchManual(manual.sections, 'Field Guide').length).toBeGreaterThan(0);
    expect(searchManual(manual.sections, 'zzzzqqq')).toEqual([]);
    expect(searchManual(manual.sections, '')).toEqual([]);
  });
});

import { PAGES } from '../ui/hud/subPages';
import { DRAWERS } from '../ui/hud/drawerRegistry';
import { WHERE } from './gen/guide';
import { SHELF_TABS } from '../sim/shelves';
import { STANCE as STANCES } from '../ui/stanceText';
import { stanceGroups } from './gen/raids';
import { GUNS } from '../sim/armory';
import { COURSES } from '../sim/courses';
import { JOB_POOL } from '../sim/family';
import { ANIMALS } from '../sim/livestock';
import { CROP_IDS } from '../sim/crops';
import { DISHES } from '../sim/kitchen';
import { SKILL_IDS } from '../sim/family';
import { SKILL_NAME } from '../sim/skills';
import { ROOM_BEDS } from '../sim/dome/bunker';
import { KIT } from '../game/buildkit/kit';

describe('coverage: the second manual pass', () => {
  it('every where-index entry points at a real panel, page or shelf', () => {
    for (const w of WHERE) {
      if (w.shop) expect(SHELF_TABS.map(t => t[1]), w.what).toContain(w.shop);
      else if (w.drawer) {
        const d = DRAWERS.find(x => x.id === w.drawer);
        expect(d, w.what).toBeTruthy();
        if (w.page) expect(PAGES[d!.id]?.map(p => p.id), w.what).toContain(w.page);
      } else expect(w.other, w.what).toBeTruthy();
    }
    // every page of every drawer is findable from the manual's drawer-pages table
    for (const [, pages] of Object.entries(PAGES)) for (const p of pages!) expect(manual.markdown, p.label).toContain(p.label);
  });
  it('every gate choice is filed under exactly one situation and appears in the manual', () => {
    const g = stanceGroups();
    const all = Object.values(g).flat();
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe(Object.keys(STANCES).length);
    for (const [n] of Object.values(STANCES)) expect(manual.markdown, n).toContain(`| ${n} |`);
  });
  it('every gun, course, job, animal, crop, dish and skill is in the manual with a description', () => {
    for (const g of GUNS.filter(x => !x.contraband)) { expect(g.blurb.length, g.id).toBeGreaterThan(15); expect(manual.markdown, g.id).toContain(`| ${g.name} |`); }
    for (const c of Object.values(COURSES)) { expect(c.blurb.length, c.id).toBeGreaterThan(20); expect(manual.markdown, c.id).toContain(`| ${c.name} |`); }
    for (const j of JOB_POOL) { expect(j.good.length, j.id).toBeGreaterThan(15); expect(manual.markdown, j.id).toContain(`| ${j.title} |`); }
    for (const a of ANIMALS) expect(manual.markdown, a).toContain(`| ${a[0].toUpperCase()}${a.slice(1)} |`);
    for (const id of CROP_IDS) expect(manual.markdown, id).toMatch(/\| (Potatoes|Dry beans|Wheat|Resting) \|/);
    for (const d of DISHES) { expect(d.hint.length, d.id).toBeGreaterThan(5); expect(manual.markdown, d.id).toContain(`| ${d.name} |`); }
    for (const k of SKILL_IDS) expect(manual.markdown, k).toContain(`| ${SKILL_NAME[k]} |`);
  });
  it('every bunker room and dome plant has a name and the manual lists it', () => {
    for (const k of Object.keys(ROOM_BEDS)) { expect(KIT[k]?.name, k).toBeTruthy(); expect(manual.markdown, k).toContain(`| ${KIT[k].name} |`); }
  });
  it('the farm-year and survival topics each have an entry (pigs, haying, garden, orchard, greenhouse, bees, sugar bush, guards, vetting, stealth, road post, lockdown, radiation, thirst, cold)', () => {
    for (const h of ['### Pigs, breeding stock', '### Haying', '### The kitchen garden', '### Orchards', '### Greenhouses and tunnels', '### Bees', '### The sugar bush', '### Hired guards', '### Insiders and background checks', '### Keeping quiet', '### The road post', '### The gate in a raid', '### Radiation, thirst and cold']) expect(manual.markdown, h).toContain(h);
    for (const w of ['Apple', 'Cherry', 'Polytunnel', 'Heated greenhouse', 'Radiation sickness', 'Thirst', 'Cold', 'Vet new hires']) expect(manual.markdown, w).toContain(w);
  });
});

import { buildGuideIndex, contextEntries, findNeeds, splitEntries } from './entries';
import { LESSONS } from '../sim/lessons';

describe('the guide index: found by need, related, and in the game now', () => {
  const ix = buildGuideIndex(manual.sections);
  it('every hint points at a real entry (a renamed heading cannot silently drop out)', () => {
    expect(ix.problems).toEqual([]);
  });
  it('every ### block of the manual is an entry with a unique id, so a new system is found with no wiring', () => {
    expect(new Set(ix.entries.map(e => e.id)).size).toBe(ix.entries.length);
    const h3 = manual.sections.reduce((n, s) => n + s.md.split('\n').filter(l => l.startsWith('### ')).length, 0);
    expect(splitEntries(manual.sections).filter(e => e.title !== e.sectionTitle || e.md.trim()).length).toBeGreaterThanOrEqual(h3);
    for (const e of ix.entries) expect(searchManual(manual.sections, e.title.split(/\s+/)[0]).length, e.id).toBeGreaterThan(0);
  });
  it('a plain sentence finds its entry', () => {
    expect(findNeeds(ix, 'my water is bad')[0]?.entry.id).toBe('pillars/Water');
    expect(findNeeds(ix, 'someone has a fever')[0]?.entry.id).toBe('family/Sickness, wounds and medicine');
    expect(findNeeds(ix, 'we are running out of food')[0]?.entry.id).toBe('pillars/Food');
    expect(findNeeds(ix, 'zzzz qqqq')).toEqual([]);
  });
  it('the strip offers the entry for the page or the building in view', () => {
    expect(contextEntries(ix, { drawer: 'utilities', page: 'water' }).map(e => e.id)).toContain('pillars/Water');
    expect(contextEntries(ix, { building: 'clinic', buildingName: 'Clinic' }).map(e => e.id)).toContain('family/Sickness, wounds and medicine');
    expect(contextEntries(ix, {})).toEqual([]);
  });
  it('the need page and the lesson list are in the manual, and every lesson points at a real entry', () => {
    expect(manual.markdown).toContain('| If this is happening | Read |');
    for (const l of LESSONS) { expect(ix.resolve(l.entry), l.id).toBeTruthy(); expect(manual.markdown, l.id).toContain(`| ${l.title} |`); expect(l.fix.length, l.id).toBeGreaterThan(20); }
  });
  it('hints written inside an entry are read (need, see, when)', () => {
    const t = buildGuideIndex([{ id: 'x', title: 'X', about: 'a', md: '### One\n\ntext\n<!-- need: a thing is wrong | another thing -->\n<!-- see: Two -->\n<!-- when: family/medical -->\n\n### Two\n\nmore' }], []);
    const one = t.entries.find(e => e.title === 'One')!;
    expect(one.need).toEqual(['a thing is wrong', 'another thing']);
    expect(one.see).toEqual(['Two']);
    expect(one.when).toEqual(['family/medical']);
    expect(t.problems).toEqual([]);
    expect(buildGuideIndex([{ id: 'x', title: 'X', about: 'a', md: '### One\n<!-- see: Nowhere -->' }], []).problems.length).toBe(1);
  });
});
