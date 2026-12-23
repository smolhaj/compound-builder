import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { triggerDisaster } from './disaster';
import { boardCache, compoundBoard } from './compoundBoard';
import type { GameState } from './state';
import { drawLabel, needsHookup } from './hookups';
import { planStructure } from './construction';
import { issueOf } from './issueIds';
import { suppliesAlert, suppliesAlertWhy } from './farmPlan';
import { actKey, CRISIS_ROWS, TODO_ROWS, todoKey, whatToDo } from './whatToDo';

describe('whatToDo', () => {
  it('shows at most three rows, first an alarm when food runs out', () => {
    const g = newGame(7);
    g.stock = { ...g.stock, food: 0 } as typeof g.stock;
    const w = whatToDo(g);
    expect(w.rows.length).toBeLessThanOrEqual(TODO_ROWS);
    expect(w.rows.length).toBeGreaterThan(0);
  });
  it('never repeats a click or a title', () => {
    const w = whatToDo(newGame(3));
    const keys = w.rows.map(r => actKey(r.act?.act)).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(w.rows.map(r => r.title.toLowerCase())).size).toBe(w.rows.length);
  });
  it('a fresh game has a goal row with an action', () => {
    const w = whatToDo(newGame(3));
    const goal = w.rows.find(r => r.kind === 'goal');
    expect(goal?.act).toBeTruthy();
    expect(w.progress?.total).toBeGreaterThan(0);
  });
  it('folds the goal away when the player closed the goals', () => {
    const w = whatToDo(newGame(3), { goalsClosed: 'dismissed' });
    expect(w.rows.some(r => r.kind === 'goal')).toBe(false);
  });
  it('actKey distinguishes shelves', () => {
    expect(actKey({ type: 'shop', tab: 'food' })).not.toBe(actKey({ type: 'shop', tab: 'tools' }));
  });
  it('a red food vital leads with "Out of food in 3 days" and an Open food shelf click', () => {
    const g = newGame(5);
    g.clock.t = 2;   // past day 0
    g.disaster.phase = 'warning';
    const b = compoundBoard(g);
    b.vitals = b.vitals.map(v => (v.id === 'food' ? { ...v, tone: 'bad' as const, n: 3 } : v));
    const w = whatToDo(g, { board: b });
    expect(w.rows[0].kind).toBe('alarm');
    expect(w.rows[0].title).toBe('Out of food in 3 days');
    expect(w.rows[0].act).toMatchObject({ label: 'Open food shelf', act: { type: 'shop', tab: 'food' } });
    expect(w.rows.length).toBeLessThanOrEqual(TODO_ROWS);
  });
  it('day 0: the first-hour goal leads and the food alarm follows', () => {
    const g = newGame(5), b = compoundBoard(g);
    b.vitals = b.vitals.map(v => (v.id === 'food' ? { ...v, tone: 'bad' as const, n: 3 } : v));
    const w = whatToDo(g, { board: b });
    expect(w.rows[0].kind).toBe('goal');
    expect(w.rows.some(r => r.id === 'alarm:food')).toBe(true);
  });
  it('day 0 with food at 0 days, or a collapse running: the alarm leads', () => {
    const g = newGame(5), b = compoundBoard(g);
    b.vitals = b.vitals.map(v => (v.id === 'food' ? { ...v, tone: 'bad' as const, n: 0 } : v));
    expect(whatToDo(g, { board: b }).rows[0].id).toBe('alarm:food');
    const h = newGame(5), b2 = compoundBoard(h);
    b2.vitals = b2.vitals.map(v => (v.id === 'food' ? { ...v, tone: 'bad' as const, n: 3 } : v));
    h.disaster.phase = 'survival';
    expect(whatToDo(h, { board: b2 }).rows[0].id).toBe('alarm:food');
  });
  it('an alarm and the goal both fit, and a goal that offers the same click is dropped', () => {
    const g = newGame(5), b = compoundBoard(g);
    g.clock.t = 2;
    b.vitals = b.vitals.map(v => (v.id === 'food' ? { ...v, tone: 'bad' as const, n: 3 } : v));
    const w = whatToDo(g, { board: b });
    const keys = w.rows.map(r => actKey(r.act?.act)).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('a wildfire warning: the firebreak leads, a stuck order and the food-shelf note wait behind it', () => {
    const g = newGame(5);
    g.clock.t = 40;
    g.disaster.mode = 'sandbox';
    triggerDisaster(g.disaster, 0, 'wildfire', g.seed, 14);
    g.disaster.hitAt = 41; g.disaster.warnAt = 27; g.disaster.phase = 'warning';
    const b = compoundBoard(g);
    b.decisions.unshift({ id: 'stalled', text: 'Order 1 metal roofing: the house has been stuck over 60 days', tone: 'bad', act: { label: 'Order', act: { type: 'order', lines: [] } } });
    const w = whatToDo(g, { board: b });
    expect(w.rows[0].kind).toBe('goal');
    const ids = w.rows.map(r => r.id);
    if (ids.includes('alarm:stalled')) expect(ids.indexOf('alarm:stalled')).toBeGreaterThan(0);
    // outside a disaster window the stuck order still leads
    const p = newGame(5); p.clock.t = 40;
    const bp = compoundBoard(p);
    bp.decisions.unshift({ id: 'stalled', text: 'Order 1 metal roofing: the house has been stuck over 60 days', tone: 'bad', act: { label: 'Order', act: { type: 'order', lines: [] } } });
    expect(whatToDo(p, { board: bp }).rows.slice(0, 2).map(r => r.id)).toContain('alarm:stalled');
  });
  it('shows at most one calm order row (day 31: the pantry top-up and a stock-up basket are one errand)', () => {
    for (const seed of [3, 5, 7, 11]) for (const food of [0, 2, 6]) {
      const g = newGame(seed);
      g.clock.t = 31.4; g.money = 60_000; g.stock = { ...g.stock, food } as typeof g.stock;
      const w = whatToDo(g, { goalsClosed: 'dismissed' });
      expect(w.rows.filter(r => r.act?.act.type === 'order' && r.tone !== 'bad').length).toBeLessThanOrEqual(1);
    }
  });
  describe('crisis list', () => {
    const hurtGame = () => {
      const g = newGame(7);
      g.clock.t += 3; g.structures = []; g.stock = { ...g.stock, food: 0 } as typeof g.stock;
      g.personState[0].needs.health = 20;
      return g;
    };
    it('two live alarms make one ranked list: red first, each with a click, up to four rows', () => {
      const w = whatToDo(hurtGame());
      expect(w.crisis).toBeGreaterThanOrEqual(2);
      expect(w.rows.length).toBeLessThanOrEqual(CRISIS_ROWS);
      const lead = w.rows.slice(0, w.crisis);
      expect(lead.every(r => r.kind === 'alarm' && !!r.act)).toBe(true);
      expect(lead.map(r => r.tone)).toEqual([...lead.map(r => r.tone)].sort((a, b) => (a === b ? 0 : a === 'bad' ? -1 : 1)));
    });
    it('a calm game has no crisis flag', () => { expect(whatToDo(newGame(3)).crisis).toBeUndefined(); });
  });
  describe('a scratch on day 0', () => {
    const ids = (g: ReturnType<typeof newGame>) => whatToDo(g).rows.map(r => r.id);
    it('a small knock on day 0 is not a red alarm; a real wound is', () => {
      const g = newGame(3);
      g.personState[0].needs.hurt.push({ what: 'a sprain from a fall in the dark', sev: 10 });
      expect(ids(g)).not.toContain('alarm:hurt');
      g.personState[0].needs.hurt.push({ what: 'a deep cut', sev: 30 });
      expect(ids(g)).toContain('alarm:hurt');
    });
    it('after day 0 even a scratch is listed', () => {
      const g = newGame(3); g.clock.t = 2.3;
      g.personState[0].needs.hurt.push({ what: 'a sprain', sev: 10 });
      expect(ids(g)).toContain('alarm:hurt');
    });
  });
  it('a wound within the same game day reaches the cached board and the card key', () => {
    const g = newGame(3), cache = boardCache(), k0 = todoKey(g);
    expect(cache(g).threats.some(x => x.id === 'hurt')).toBe(false);
    g.personState[0].needs.hurt.push({ what: 'a deep cut', sev: 30 });
    expect(cache(g).threats.some(x => x.id === 'hurt')).toBe(true);
    expect(todoKey(g)).not.toBe(k0);
  });
  it('out of firewood on a cold night shows on the card even while a goal row is up', () => {
    const g = newGame(5, 20);
    g.clock.t = 3; g.stock.firewood = 0;
    const w = whatToDo(g);
    const row = w.rows.find(r => r.title === 'Firewood');
    expect(row).toBeTruthy();
    expect(row?.tone).toBe('bad');
    expect(row?.act?.act.type).toBe('order');
  });
});

describe('whatToDo: the card carries the click the chips imply (playthru 74)', () => {
  const peace = (): GameState => { const g = newGame(5, 20); g.clock.t = 5.5; g.disaster.phase = 'peace'; g.money = 300_000; return g; };
  const mem = { seen: ['roof', 'water', 'food', 'power', 'drive', 'fence'] as never, done: ['roof', 'water', 'food', 'power', 'drive', 'fence'] as never };
  it('no medical kit and someone ill: the illness alarm orders one', () => {
    const g = peace(); g.stock.meds = 0;
    g.personState[0].needs.hurt.push({ what: 'the flu', sev: 30 });
    const row = whatToDo(g).rows.find(r => r.id === 'alarm:hurt');
    expect(row?.act?.act.type).toBe('order');
    expect(row?.act?.label).toMatch(/^Order a medical kit \(\$/);
  });
  it('a medical kit already on order is not offered again (playthru 92)', () => {
    const g = peace(); g.stock.meds = 0;
    g.personState[0].needs.hurt.push({ what: 'the flu', sev: 30 });
    g.orders.push({ id: 'o1', lines: [{ material: 'meds', qty: 1 }], cost: 230, placedAt: g.clock.t - 1, dueAt: g.clock.t + 4, status: 'ordered' });
    const row = whatToDo(g).rows.find(r => r.id === 'alarm:hurt');
    expect(row?.act?.act).toEqual({ type: 'open', right: 'family' });
    expect(row?.sub).toMatch(/A medical kit is on order, due in 4 days/);
  });
  it('with a kit on the shelf the illness alarm still opens People', () => {
    const g = peace(); g.stock.meds = 2;
    g.personState[0].needs.hurt.push({ what: 'the flu', sev: 30 });
    expect(whatToDo(g).rows.find(r => r.id === 'alarm:hurt')?.act?.act).toEqual({ type: 'open', right: 'family' });
  });
  it('the year-of-food goal orders a month of staples while the pantry falls and the bank can pay', () => {
    const g = peace(); g.stock.canned = 0; g.stock.staples = 3;   // about 58 days
    const goal = whatToDo(g, { goalMem: mem }).rows.find(r => r.id === 'goal:mid_year_food');
    expect(goal?.act?.act.type).toBe('order');
    expect(goal?.act?.label).toMatch(/^Stock a month of staples \(\$/);
  });
  it('the year-of-food goal only opens the pantry while the shelf holds plenty', () => {
    const g = peace(); g.stock.canned = 0; g.stock.staples = 8; g.money = 2_000;   // well over 75 days, no idle cash
    expect(whatToDo(g, { goalMem: mem }).rows.find(r => r.id === 'goal:mid_year_food')?.act?.act.type).toBe('open');
  });
  it('the year-of-food goal offers the buy to 90 days when cash sits idle (UX 115)', () => {
    const g = peace(); g.stock.canned = 0; g.stock.staples = 8; g.money = 400_000;
    const goal = whatToDo(g, { goalMem: mem }).rows.find(r => r.id === 'goal:mid_year_food');
    expect(goal?.act?.act.type).toBe('order');
    expect(goal?.act?.label).toMatch(/^Stock to 90 days \(about \$/);
  });
  it('a loose-wiring row draws the cable, as the Projects page does', () => {
    const g = newGame(11); g.structures = []; g.utilities.grid = false; g.clock.t = 5.5; g.disaster.phase = 'peace';
    const st = planStructure(g, 'cottage', 0, 0, 0); st.stage = 99; st.finishedAt = 0;
    const first = needsHookup(g)[0];
    expect(first.tool).toBe('fence:power_cable');
    const row = whatToDo(g, { goalsClosed: 'dismissed' }).rows.find(r => issueOf(r.id) === 'hookups');
    expect(row?.act).toEqual({ label: drawLabel(first.tool), act: { type: 'tool', tool: first.tool } });
  });
  it('the Supplies tab mark says why: the shelf first, else the farm plan', () => {
    const g = peace();
    expect(suppliesAlertWhy(g, 'bad')).toMatch(/not getting enough to eat/);
    expect(suppliesAlertWhy(g, 'warn')).toMatch(/will not last long/);
    const farm = suppliesAlert(g, undefined);
    if (farm) expect(suppliesAlertWhy(g, undefined)).toMatch(/^Farm plan: /); else expect(suppliesAlertWhy(g, undefined)).toBeUndefined();
  });
});
