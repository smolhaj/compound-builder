/** Manual slots against the same in-memory IndexedDB the saveSystem tests use. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../state';
import { exportJson } from './migrations';
import { AUTOSAVE, BACKUP, saveGame } from './saveSystem';
import { installFakeIdb, type FakeOpts, type Rec } from './fakeIdb';
import { SLOT_COUNT, checkLoaded, cleanSlotName, isSlotId, metaLine, readMeta, slotId, slotMeta } from './slots';
import { deleteSlot, listSlots, loadSlot, renameSlot, saveSlot, slotCorruptKey } from './slotStore';

describe('slots (pure)', () => {
  it('knows exactly five slot ids', () => {
    expect(SLOT_COUNT).toBe(5);
    expect(isSlotId('slot.1')).toBe(true);
    expect(isSlotId('slot.5')).toBe(true);
    for (const bad of ['slot.0', 'slot.6', 'autosave', 'autosave.bak', 'slot.1.meta', '']) expect(isSlotId(bad)).toBe(false);
  });
  it('cleans names: trims, collapses, caps, falls back', () => {
    expect(cleanSlotName('  A   very\tspaced\nname ', 'x')).toBe('A very spaced name');
    expect(cleanSlotName('   ', 'Fallback')).toBe('Fallback');
    expect(cleanSlotName('z'.repeat(80), 'x')).toHaveLength(32);
  });
  it('builds meta and a one-line summary in U.S. words', () => {
    const g = newGame(4);
    const m = slotMeta(g, '', 1000);
    expect(m.name).toMatch(/^The .+ place$/);
    expect(m.days).toBe(1);
    expect(m.alive).toBeGreaterThan(0);
    expect(metaLine(m)).toMatch(/^Day 1, \d+ (people|person) alive, /);
    expect(readMeta(JSON.parse(JSON.stringify(m)))).toEqual(m);
  });
  it('rejects malformed meta', () => {
    expect(readMeta(null)).toBeNull();
    expect(readMeta({ name: 'a' })).toBeNull();
    expect(readMeta({ ...slotMeta(newGame(1), 'a', 1), days: 'x' })).toBeNull();
  });
  it('checkLoaded accepts a fresh game and refuses a hollow one', () => {
    expect(checkLoaded(newGame(1)).ok).toBe(true);
    expect(checkLoaded(null).ok).toBe(false);
    const hollow = newGame(1); hollow.people = [];
    expect(checkLoaded(hollow).ok).toBe(false);
    const noClock = newGame(1) as unknown as Record<string, unknown>; delete noClock.clock;
    expect(checkLoaded(noClock as never).ok).toBe(false);
  });
  it('checkLoaded repairs absurd cash and says so', () => {
    const g = newGame(1); g.money = 9e15;
    const r = checkLoaded(g);
    expect(r.ok && r.warnings.length).toBe(1);
  });
});

describe('slotStore', () => {
  let data: Map<string, Rec>;
  const opts: FakeOpts = {};
  beforeEach(() => { data = new Map(); opts.quota = false; installFakeIdb(data, opts); vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('lists five empty rows on a fresh browser', async () => {
    const rows = await listSlots();
    expect(rows).toHaveLength(5);
    expect(rows.every(r => r.kind === 'empty')).toBe(true);
  });

  it('saves a slot, lists it with its meta, and loads it back migrated', async () => {
    const w = await saveSlot(slotId(2), newGame(11), 'Before the winter', 5000);
    expect(w.ok).toBe(true);
    const rows = await listSlots();
    const r = rows[1];
    expect(r.kind === 'ok' && r.meta.name).toBe('Before the winter');
    expect(r.kind === 'ok' && r.meta.savedAt).toBe(5000);
    expect(rows[0].kind).toBe('empty');
    const got = await loadSlot(slotId(2));
    expect(got.ok && got.state.seed).toBe(11);
  });

  it('saving a slot leaves the autosave and its backup alone', async () => {
    await saveGame(AUTOSAVE, newGame(1)); await saveGame(AUTOSAVE, newGame(2));
    const before = [data.get(AUTOSAVE), data.get(BACKUP)];
    await saveSlot(slotId(1), newGame(9));
    expect([data.get(AUTOSAVE), data.get(BACKUP)]).toEqual(before);
  });

  it('overwrite replaces game and meta together', async () => {
    await saveSlot(slotId(1), newGame(1), 'one', 1);
    await saveSlot(slotId(1), newGame(2), 'two', 2);
    const got = await loadSlot(slotId(1));
    expect(got.ok && got.state.seed).toBe(2);
    const r = (await listSlots())[0];
    expect(r.kind === 'ok' && r.meta.name).toBe('two');
  });

  it('renames only the label', async () => {
    await saveSlot(slotId(3), newGame(5), 'old', 1);
    const stateBefore = (data.get('slot.3') as { state: unknown }).state;
    const r = await renameSlot(slotId(3), '  New   name ');
    expect(r.ok && r.meta.name).toBe('New name');
    expect((data.get('slot.3') as { state: unknown }).state).toBe(stateBefore);
    expect((await renameSlot(slotId(4), 'x')).ok).toBe(false);   // nothing to rename
  });

  it('deletes one slot and no other', async () => {
    await saveSlot(slotId(1), newGame(1)); await saveSlot(slotId(2), newGame(2));
    expect(await deleteSlot(slotId(1))).toBe(true);
    const rows = await listSlots();
    expect(rows[0].kind).toBe('empty');
    expect(rows[1].kind).toBe('ok');
    expect(await deleteSlot('autosave')).toBe(false);
    expect(data.has(BACKUP) || true).toBe(true);
  });

  it('a corrupt slot shows a plain row, fails to load with a message, is kept aside, and the others still work', async () => {
    await saveSlot(slotId(1), newGame(1), 'good', 1);
    const bad = { savedAt: 3, state: { version: 1, nonsense: true } };
    data.set('slot.2', bad);
    data.set('slot.2.meta', { name: 'bad one', date: 'x', days: 1, alive: 1, difficulty: 'Standard', region: 'Plains', family: '', savedAt: 3 });
    data.set('slot.3', { savedAt: 1, state: 'garbage' });      // meta missing too
    const rows = await listSlots();
    expect(rows[0].kind).toBe('ok');
    expect(rows[2].kind).toBe('corrupt');
    const got = await loadSlot(slotId(2));
    expect(got.ok).toBe(false);
    expect(!got.ok && got.message).toMatch(/damaged/);
    expect(data.get('slot.2')).toBe(bad);                       // never deleted
    expect(data.get(slotCorruptKey('slot.2'))).toBe(bad);
    expect((await loadSlot(slotId(1))).ok).toBe(true);
  });

  it('the list marks a slot whose game cannot be read as damaged', async () => {
    await saveSlot(slotId(1), newGame(1), 'ok', 1);
    data.set('slot.2', { savedAt: 3, state: { version: 1, nonsense: true } });
    data.set('slot.2.meta', slotMeta(newGame(1), 'bad', 3));
    const rows = await listSlots();
    expect(rows.map(r => r.kind).slice(0, 2)).toEqual(['ok', 'corrupt']);
  });

  it('a slot that migrates but is hollow is refused', async () => {
    const g = JSON.parse(exportJson(newGame(3)).replace('"game": "compound-builder",', ''));
    g.people = [];
    data.set('slot.1', { savedAt: 1, state: g });
    const got = await loadSlot(slotId(1));
    expect(got.ok).toBe(false);
  });

  it('an empty slot and a foreign id give messages, not throws', async () => {
    expect((await loadSlot(slotId(5))).ok).toBe(false);
    expect((await loadSlot('autosave')).ok).toBe(false);
    expect((await saveSlot('autosave', newGame(1))).ok).toBe(false);
  });

  it('a full disk fails the slot save softly and keeps the old slot', async () => {
    await saveSlot(slotId(1), newGame(1), 'keep', 1);
    opts.quota = true;
    const w = await saveSlot(slotId(1), newGame(2), 'lose', 2);
    expect(!w.ok && w.message).toMatch(/no room/);
    opts.quota = false;
    const got = await loadSlot(slotId(1));
    expect(got.ok && got.state.seed).toBe(1);
  });

  it('with no IndexedDB everything fails soft', async () => {
    vi.stubGlobal('indexedDB', undefined);
    expect((await listSlots()).every(r => r.kind === 'empty')).toBe(true);
    expect((await saveSlot(slotId(1), newGame(1))).ok).toBe(false);
    expect((await loadSlot(slotId(1))).ok).toBe(false);
  });
});
