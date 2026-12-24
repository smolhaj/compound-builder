/**
 * Lessons (pure): the "knowledge and mistakes" half of the first hour. The game does not explain everything up front; the first time
 * something goes wrong it says, once, what happened and what to do, and the same lesson is always listed in the Field Guide
 * ("How the game teaches you"), so nothing is learned only by failing. A lesson is a rising edge on the state (it was fine, now it is
 * not), so loading an old save never fires one. A new system adds its lessons here (one row each); a test checks that every lesson
 * points at a real manual entry.
 * Nothing is saved with the game: the UI keeps which ones were shown per world (ui/feel/feedbackWatcher.ts).
 */
import type { GameState } from './state';
import { runway, type RunwayId } from './runway';
import { operational } from './operational';

export interface Lesson {
  id: string;
  /** The card's title. */
  title: string;
  /** What happened and why, in the game's own voice. */
  line: string;
  /** What to do about it. */
  fix: string;
  /** The Field Guide entry to read next (`section/Heading`). */
  entry: string;
  /** True on the step where it begins (prev was fine). */
  when: (prev: GameState, next: GameState) => boolean;
}

const alive = (g: GameState) => g.personState.filter(p => p.needs.died == null && !p.needs.left && !p.needs.taken);
type PS = GameState['personState'][number];
/** A person is looked up by id, not by place in the array: a death or a departure must not shift who is compared with whom. */
const was = (prev: GameState, id: string): PS | undefined => prev.personState.find(p => p.id === id);
/** Someone alive now for whom `bad(now, before)` holds and who was not already in that state (a newcomer with no earlier record does not count). */
const newly = (prev: GameState, next: GameState, bad: (n: PS['needs']) => boolean): boolean => alive(next).some(s => { const b = was(prev, s.id); return !!b && bad(s.needs) && !bad(b.needs); });
const redRow = (id: RunwayId) => (prev: GameState, next: GameState): boolean => {
  const was = runway(prev).find(r => r.id === id), now = runway(next).find(r => r.id === id);
  return !!now && now.tone === 'bad' && (!was || was.tone !== 'bad');
};

export const LESSONS: readonly Lesson[] = [
  { id: 'food_short', title: 'The pantry is getting thin', line: 'The food on the shelf will not last the week at the family\'s appetite. Nobody is hungry yet; that is the time to act, not after.', fix: 'Open the Shop (M) and use Quick-buy, or check Supplies (S) for what is on order.', entry: 'pillars/Food', when: redRow('food') },
  { id: 'water_short', title: 'Water is running low', line: 'The tanks hold only a few days. People drink a gallon or more a day each, and thirst comes on faster than hunger.', fix: 'Dig or drill a well, add a cistern or buy water at the Shop. The Water page in Utilities shows what ran short.', entry: 'pillars/Water', when: redRow('water') },
  { id: 'power_short', title: 'The power will not last', line: 'Batteries and fuel cover only a day or so at what the place draws. When it runs out the pumps, lights and freezer stop together.', fix: 'Add a source or a battery, or burn less. The Power page in Utilities shows the draw.', entry: 'pillars/Power', // (UX 120: not while the Get operational Power row is ticked: a lesson that says the power will not last beside a tick and a neutral chip disagrees with the card)
  when: (prev, next) => redRow('power')(prev, next) && !operational(next).find(o => o.id === 'power')?.done },
  { id: 'heat_short', title: 'The firewood will not see the winter out', line: 'Cold kills slowly and then quickly. Green wood burns poorly, so wood cut now is wood for next year.', fix: 'Buy a face cord or two at the Shop (Fuel & hire) and cut more while it is warm.', entry: 'pillars/Heat and firewood', when: redRow('heat') },
  { id: 'thirst', title: 'Someone is dry', line: 'A person who cannot get enough to drink loses strength by the hour, and hard work in the heat makes it worse.', fix: 'Get water to them first, then fix the supply. Rest in shade until they recover.', entry: 'staff-hiding/Radiation, thirst and cold', when: (p, n) => newly(p, n, x => (x.dry ?? 0) >= 2) },
  { id: 'cold', title: 'Someone is chilled through', line: 'Cold strain builds when a person sleeps or works out of the warmth. It is slow, and then it is not.', fix: 'Get them indoors by a fire and add firewood or a stove. A roof and walls matter more than a heater.', entry: 'staff-hiding/Radiation, thirst and cold', when: (p, n) => newly(p, n, x => (x.chill ?? 0) >= 20) },
  { id: 'starving', title: 'Someone has gone hungry for days', line: 'Eating under half of what the body needs for days on end wears a person down. The warning came first; this is the second.', fix: 'Feed them from the pantry now. The Food plan page shows what is left and what will keep.', entry: 'pillars/Food', when: (p, n) => newly(p, n, x => (x.starved ?? 0) >= 1) },
  { id: 'hurt', title: 'Someone is hurt or sick', line: 'A wound or an illness is a case that needs treating. Left alone it can turn worse, and it can spread to the others in a crowded house.', fix: 'Open Family, Medical. Rest, medicine from the Shop (Medical & household) and a clinic all help.', entry: 'family/Sickness, wounds and medicine', when: (p, n) => newly(p, n, x => x.hurt.length > 0) },
];

/** Lessons that begin between two states (the caller keeps which were already shown). */
export function lessonsFor(prev: GameState, next: GameState, shown: ReadonlySet<string>): Lesson[] {
  return LESSONS.filter(l => !shown.has(`lesson_${l.id}`) && l.when(prev, next));
}
