/**
 * The road sweep (docs/depth/security.md): one adult walks the road for a day with no rumor to check, and reads what is there. If a hostile crew is due at
 * the gate within three days they find fresh sign and the watch goes up; a quiet road says only that today is quiet. Costs their day, some
 * fatigue and the usual road risk. Pure, seeded.
 */
import { canGo } from './rescue';
import { log } from './economy';
import { mulberry32 } from './rng';
import { dayIndex, type GameState } from './state';
import { clarity, roadRisk } from './rumors';
import { forewarned } from './radio';
import { HOSTILE, WAVE, lullOf, nextWaveDay, thinOf } from './waves';

export const SWEEP = { WINDOW: 3, BASE: 6, CAP: 14, DAYS_UP: 3, FATIGUE: 18, /** Days between sweeps: the road needs a few days to change. */ COOLDOWN: 3 } as const;

export function sweepProblem(s: GameState, pid: string): string | null {
  if (!s.disaster.kind || s.clock.t < s.disaster.hitAt) return 'nothing out there to look for yet';
  if (s.radio?.sweep || s.radio?.scout) return 'someone is already out';
  const wait = (s.radio?.lastSweep ?? -99) + SWEEP.COOLDOWN - dayIndex(s.clock.t);
  if (wait > 0) return `the road has not changed since the last walk: wait ${wait} more day${wait === 1 ? '' : 's'}`;
  const p = s.people.find(x => x.id === pid);
  if (!p || p.age < 16 || !canGo(s, p)) return 'they can\'t go';
  return null;
}

export function sendSweep(s: GameState, pid: string): string | null {
  const why = sweepProblem(s, pid);
  if (why) return why;
  const st = (s.radio ??= { warnedUntil: -1, bonus: 0, truths: 0, rumors: 0 });
  st.sweep = { pid, back: dayIndex(s.clock.t) + 1 }; st.lastSweep = dayIndex(s.clock.t);
  const ps = s.personState.find(x => x.id === pid);
  if (ps) { ps.task = 'away'; ps.target = null; }
  log(s, `${s.people.find(x => x.id === pid)!.first} set out to walk the road and see what is on it.`);
  return null;
}

/** Is a hostile crew (not a trader or a family on foot) due at the gate within the window? A wave on the clock, or a hostile raid already on the road. */
export function hostileDue(s: GameState, day: number): boolean {
  const inc = s.gate.incoming;
  if (inc && HOSTILE.has(inc.e.kind)) return true;
  const wv = s.gate.waves;
  if (!wv || (s.disaster.tracks.law ?? 1) >= WAVE.LAW_END || !s.disaster.kind) return false;
  const due = nextWaveDay(s.seed, Math.floor(s.disaster.hitAt), wv, lullOf(s.disaster), thinOf(s.disaster));
  return due - day >= 0 && due - day <= SWEEP.WINDOW;
}

export function sweepDay(s: GameState): string[] {
  const st = s.radio, sw = st?.sweep, day = dayIndex(s.clock.t);
  if (!st || !sw || day < sw.back) return [];
  st.sweep = undefined;
  const p = s.people.find(x => x.id === sw.pid), ps = s.personState.find(x => x.id === sw.pid);
  if (ps?.task === 'away') ps.task = 'idle';
  if (!p || !ps || ps.needs.died != null) return [];
  const r = mulberry32(s.seed * 5519 + day * 17 + 3), hunter = p.skills.hunter ?? 0, out: string[] = [];
  ps.fatigue = Math.min(100, (ps.fatigue ?? 0) + SWEEP.FATIGUE);
  if (r() < roadRisk(s, hunter)) { ps.needs.hurt.push({ what: 'a fall on the road', sev: 14 + Math.floor(r() * 18) }); out.push(`${p.first} came back limping: a fall on the road.`); }
  const due = hostileDue(s, day);
  if (r() >= clarity(hunter)) { out.push(`${p.first} walked the whole road and could not read it: wind, old tracks. Maybe something, maybe not.`); return out; }
  if (due) {
    st.warnedUntil = Math.max(st.warnedUntil, day + SWEEP.DAYS_UP); st.bonus = Math.max(st.bonus, Math.min(SWEEP.CAP, SWEEP.BASE + hunter));
    out.push(`${p.first} found fresh sign on the road: boots and tire tracks heading this way, not a day old. The watch is up.`);
  } else out.push(`${p.first} found the road quiet: nothing fresh. That says only that it is quiet today.`);
  return out;
}

/** The warning a sweep is worth right now, for the readout. */
export const sweepWarning = (s: GameState): number => forewarned(s);
