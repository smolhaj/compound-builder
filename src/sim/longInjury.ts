/**
 * A long mend is not an emergency (playthru 92: "1 hurt or ill: Ruth (broken hip)" stayed a red row for years). When the only thing wrong is
 * bones that were set at least `CALM_AFTER_DAYS` ago (the care is done; time does the rest), nobody is weak or in danger, the card shows one calm
 * line instead of the red alarm. Uses the existing medical case model; nothing about illness, care or healing changes.
 */
import { dayIndex, type GameState } from './state';

export const CALM_AFTER_DAYS = 14;

/** The calm line for a household whose only trouble is set bones still knitting, or null. */
export function longMendLine(s: GameState): string | null {
  const day = dayIndex(s.clock.t), who: string[] = [];
  for (let i = 0; i < s.personState.length; i++) {
    const n = s.personState[i].needs;
    if (n.died != null) continue;
    if (!n.hurt.length && n.health >= 40) continue;
    if (n.health < 40 || !n.hurt.length) return null;
    for (const h of n.hurt) {
      const c = h.med;
      if (!c || c.kind !== 'fracture' || !c.set || day - c.day < CALM_AFTER_DAYS || h.sev >= 60 || h.trauma) return null;
    }
    who.push(`${s.people[i]?.first ?? 'Someone'} (${n.hurt[0].what})`);
  }
  if (!who.length) return null;
  return `Mending: ${who.slice(0, 3).join(', ')}${who.length > 3 ? ` and ${who.length - 3} more` : ''}. The bones are set; it takes time.`;
}
