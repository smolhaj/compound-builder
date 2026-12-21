// Shared season helper for the Playwright QA scripts (shots67).
//
// The terrain, crops and snow line draw `worldStore.dayOfYear`, NOT the sim clock's `startDoy`. Setting only `clock.startDoy` on a
// paused (or photo-mode) world leaves the drawn day at the new game's April 15, so a 'July' or 'January' frame is really spring
// (62 u snow line, crop colors mid-ease). Use these helpers instead of poking `clock.startDoy` and hoping:
//   await setSeasonDay(page, 196, { tod: 12 });        // pin the drawn day (and the clock) to July 15, settle, verify
//   await pinSeasonToClock(page);                       // after a script edited clock.startDoy / clock.t: draw the clock's day
//   await expectSeason(page, 196);                      // just read back and throw if the drawn season is not that day's
// Every call renders ~50 frames (crop slots and the season controller ease per drawn frame) and then reads `window.__cb.qa.season()` back;
// a mismatch throws, so a frame from the wrong season can never be filed as the right one.
export const SETTLE_FRAMES = 50;

/** Visual season for a day of the year: the same thresholds as engine/world/season/seasonState.ts visualSeasonForDay. */
export const visualSeasonForDay = d => (d >= 335 || d < 60 ? 'winter' : d < 152 ? 'spring' : d < 244 ? 'summer' : 'fall');

const draw = async (page, n) => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); };

/** Throw unless the drawn season is `doy`'s (and, when `snow` is given, the snow cover agrees: 'none' < 0.05, 'some' > 0.2). Returns the readback. */
export async function expectSeason(page, doy, { snow } = {}) {
  const s = await page.evaluate(() => { const q = window.__cb.qa.season(); return { ...q, dayOfYear: window.__cb.store.getState().dayOfYear }; });
  const want = visualSeasonForDay(doy);
  const bad = [];
  if (s.dayOfYear !== doy) bad.push(`worldStore.dayOfYear ${s.dayOfYear} != ${doy}`);
  if (s.doy !== doy) bad.push(`seasonState.doy ${s.doy} != ${doy}`);
  if (s.visual !== want) bad.push(`season ${s.visual} != ${want}`);
  if (snow === 'none' && s.snow > 0.05) bad.push(`snow ${s.snow.toFixed(2)} on a no-snow frame`);
  if (snow === 'some' && s.snow < 0.2) bad.push(`snow ${s.snow.toFixed(2)} on a snow frame`);
  if (bad.length) throw new Error(`SEASON MISMATCH for day ${doy}: ${bad.join('; ')} (readback ${JSON.stringify(s)})`);
  console.error(`season ok: day ${doy} ${s.visual} snow ${s.snow.toFixed(2)} cold ${s.cold.toFixed(2)}`);
  return s;
}

/** Pin the drawn day, and the sim clock's calendar day with it, to `doy`; optionally the hour. Settles and verifies. */
export async function setSeasonDay(page, doy, { tod, settle = SETTLE_FRAMES, snow, verify = true } = {}) {
  await page.evaluate(([doy, tod]) => {
    const { game, store } = window.__cb;
    game.getState().setSpeed(0);
    game.setState(s => { const g = structuredClone(s.game); g.clock.startDoy = ((doy - 1 - Math.floor(g.clock.t)) % 365 + 365) % 365 + 1; return { game: g }; });
    if (tod != null) store.getState().setTimeOfDay(tod);
    store.getState().setDayOfYear(doy);
  }, [doy, tod ?? null]);
  await draw(page, settle);
  return verify ? expectSeason(page, doy, { snow }) : null;
}

/** After a script edited `clock.startDoy` / `clock.t`: draw the calendar day the clock now says (the clock alone is not drawn in photo mode). */
export async function pinSeasonToClock(page, opts = {}) {
  const doy = await page.evaluate(async () => { const { calendarOf } = await import('/src/sim/state.ts'); return calendarOf(window.__cb.game.getState().game.clock).doy; });
  return setSeasonDay(page, doy, opts);
}
