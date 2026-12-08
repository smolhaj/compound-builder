/**
 * Net discipline (docs/depth/security.md): a ham set can only listen, check in, or work an open net. Talking hears more and truer, and the
 * air is not private: a transmitter is a give-away like a lit window (opsec exposure source `transmit`). Pure; opt-in (absent state = listen,
 * which is how every older save and both difficulty modes behave).
 */
import type { GameState } from './state';
import { hourOf } from './state';
import { mulberry32 } from './rng';

export type NetMode = 'listen' | 'brief' | 'net';
export const NET: Record<NetMode, { label: string; hear: number; truth: number; points: number; /** Chance in a day, with the law gone, that a voice on the net asks who is transmitting (about every 2 weeks checking in, every 5 days on the open net). */ voice: number; hint: string }> = {
  listen: { label: 'Listen only', hear: 0, truth: 0, points: 0, voice: 0, hint: 'Nobody can tell the set is there. Hears what comes.' },
  brief: { label: 'Check in', hear: 0.08, truth: 0.05, points: 0.8, voice: 1 / 14, hint: 'A short call each evening. A little more news; a little risk of being found.' },
  net: { label: 'Open net', hear: 0.18, truth: 0.1, points: 3, voice: 0.2, hint: 'Ask around. The most and truest news, and a signal a crew can follow.' },
};

/** Added to a ham set's day-to-day reception. */
export const netBoost = (m: NetMode | undefined): { hear: number; truth: number } => NET[m ?? 'listen'];

/** Exposure points from transmitting (0 when not on a ham set, before the hit, or listening). More as the law goes; a bit more at night when the bands carry. */
export function netPoints(s: GameState, ham: boolean): number {
  const m = s.radio?.net ?? 'listen';
  if (!ham || m === 'listen' || !s.disaster.kind || s.clock.t < s.disaster.hitAt) return 0;
  const lawless = 1 - (s.disaster.tracks.law ?? 1), h = hourOf(s.clock.t);
  return NET[m].points * (0.3 + 0.7 * lawless) * (h >= 19 || h < 6 ? 1.2 : 1);
}

/** Choose the mode. Returns why not, or null. */
export function setNetMode(s: GameState, m: NetMode, ham: boolean): string | null {
  if (m !== 'listen' && !ham) return 'needs a powered ham set and someone who knows radio';
  (s.radio ??= { warnedUntil: -1, bonus: 0, truths: 0, rumors: 0 }).net = m;
  return null;
}

/** A voice on the net asks who is transmitting (the lesson that the set can be heard): a seeded chance each day, about weekly on the open net and every couple of weeks checking in, rarer while the law still works. Run once a day, so it ignores the hour. */
export function netDay(s: GameState, ham: boolean): string[] {
  const m = s.radio?.net ?? 'listen';
  if (!ham || m === 'listen' || !s.disaster.kind || s.clock.t < s.disaster.hitAt) return [];
  const lawless = 1 - (s.disaster.tracks.law ?? 1);
  const r = mulberry32(s.seed * 3137 + Math.floor(s.clock.t) * 11 + 7)();
  return r < NET[m].voice * (0.3 + 0.7 * lawless) ? ['A voice on the net asked who was transmitting from this valley. Somebody out there is listening for the same thing you are.'] : [];
}
