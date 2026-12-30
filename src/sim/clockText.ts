/**
 * Times of day for people to read: 12-hour with AM and PM everywhere (a U.S. game; owner default, words175). The sim counts hours 0 to 24 and
 * only these two functions turn one into words. A minute is shown once it has begun, on the HUD, the raid cards and the reports alike.
 */
/** "2:15 AM" from an hour of the day (fractional hours). */
export function clockLabel(hour: number): string {
  const m = Math.floor(((hour % 24) + 24) % 24 * 60 + 1e-4) % (24 * 60), h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
/** "10 PM", for a whole hour in a sentence. */
export const hourLabel = (hour: number): string => { const h = ((Math.round(hour) % 24) + 24) % 24; return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`; };
