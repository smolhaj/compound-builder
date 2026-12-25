/**
 * Log digest (pure): a line that keeps coming back with nothing new in it ("pipes froze", "water on tap", fog and
 * forecast mornings) is folded into the one already in the log, with a count, instead of filling the 60-line log.
 * Only the listed kinds fold; storms, warnings and anything that changes the picture always get their own line.
 * The folded entry carries `fold` (optional, so no save bump); `text` is what the HUD shows.
 */
import type { LogEntry } from './state';

interface FoldKind { key: string; test: RegExp; /** newest-first window of entries to look back, and days apart at most */ back: number; days: number; /** a run older than this many days (first to latest) closes and the next one starts a fresh line, so a year of mornings is a few dated lines, not one 'x72'; `SEASON` closes it at the season's edge instead: one group per line per season */ span: number }

/** Days in a season bucket (game time from day 0; a fog line is one group per bucket, never two overlapping day ranges). */
export const SEASON_DAYS = 91;
const SEASON = -1;
const seasonOf = (t: number): number => Math.floor(t / SEASON_DAYS);

const KINDS: readonly FoldKind[] = [
  { key: 'pipes', test: /^The pipes froze and burst in the /, back: 40, days: 400, span: 100000 },
  { key: 'plumbed', test: /^The [a-z ]+ is plumbed: water on tap\.$/, back: 40, days: 400, span: 100000 },
  { key: 'wired', test: /^The [a-z ]+ is wired: lights on\.$/, back: 40, days: 400, span: 100000 },
  { key: 'fog', test: /^(?:Fog this morning|Valley fog this morning)/, back: 60, days: SEASON_DAYS, span: SEASON },
  { key: 'forecast', test: /^Forecast: (?:valley fog|a winter inversion|low cloud|a gray, overcast)/, back: 60, days: SEASON_DAYS, span: SEASON },
  { key: 'snowshut', test: /^Snow has shut the road up to the place/, back: 60, days: SEASON_DAYS, span: SEASON },
  { key: 'roadblockhold', test: /^The delivery truck was held up at the roadblock/, back: 60, days: SEASON_DAYS, span: SEASON },
  // a standing trade route that stays short repeats daily (playtest 50: 100+ lines a run); one line per household, latest numbers, one group per season.
  // The first line and the "found another supplier" line (a different text) always stand alone.
  { key: 'routeshort', test: /^You were short for ([^:]+): /, back: 60, days: SEASON_DAYS, span: SEASON },
  // measured on seeded 6-year runs (docs/logdigest/log_digest.md): the lines that came back most with nothing new in them. Each folds per season, the latest numbers
  // shown, and the line moves to the bottom with the new day when it comes around again, so a fresh frost warning is still the newest thing in the log.
  { key: 'frost', test: /^Frost likely tonight /, back: 60, days: SEASON_DAYS, span: SEASON },
  { key: 'sowhold', test: /^The sowing waits: the outlook shows a frost/, back: 60, days: SEASON_DAYS, span: SEASON },
  { key: 'carriedin', test: /^Carried the last of the delivery in from the road\.$/, back: 60, days: SEASON_DAYS, span: SEASON },
  { key: 'mice', test: /^Mice in the pantry: /, back: 60, days: SEASON_DAYS, span: SEASON },
  { key: 'drillhint', test: /^The standing orders suggest a /, back: 60, days: SEASON_DAYS, span: SEASON },
  // small daily life: one line per kind of moment (and per child for chores), never mixed
  { key: 'wildlife', test: /^(A cottontail froze|A squirrel scolded|A grouse drummed|A moose stood|A tom turkey scratched|A javelina rooted|A pronghorn ran|A doe grazed|A bull elk crossed|A duck dropped)/, back: 60, days: SEASON_DAYS, span: SEASON },
  { key: 'motionlight', test: /^The motion light came on in the night: just /, back: 60, days: SEASON_DAYS, span: SEASON },
  // the first no-show of a streak, per household (a third no-show still ends the order with its own line)
  { key: 'noshow', test: /^(.+?) did not show for the load today; you will try again tomorrow\.$/, back: 60, days: SEASON_DAYS, span: SEASON },
  { key: 'lifeflavor', test: /^(Somebody got the guitar out|Evenings by the lamp with the old books)/, back: 60, days: SEASON_DAYS, span: SEASON },
  { key: 'kidchore', test: /^([A-Z][a-z]+) (waters the beds and checks|splits kindling, walks|carries kindling and scatters)/, back: 60, days: SEASON_DAYS, span: SEASON },
  { key: 'heatfan', test: /^[A-Z][a-z]+ is suffering in the heat with no fan\.$/, back: 60, days: SEASON_DAYS, span: SEASON },
];

/** The fold kind of a line and its group key (a kind's first capture group, when it has one, is the subject) (the kind, plus the subject a kind captures, so two households never share one line), or null when it always stands alone. */
function kindOf(text: string): { kind: FoldKind; key: string } | null {
  for (const k of KINDS) { const m = k.test.exec(text); if (m) return { kind: k, key: m[1] ? `${k.key}:${m[1]}` : k.key }; }
  return null;
}
export function foldKey(text: string): string | null {
  return kindOf(text)?.key ?? null;
}

/** The text of a folded entry: the latest wording, a count, and where the run began. */
export function digestText(base: string, n: number, first: number, last = first): string {
  const a = Math.floor(first) + 1, b = Math.floor(last) + 1;
  return `${base} (x${n}, ${b > a ? `days ${a} to ${b}` : `day ${a}`})`;
}

/**
 * Add a line to the log: folded into the latest same-kind entry when one is close enough, else appended.
 * The log is capped at `cap` lines.
 */
export function pushLog(log: LogEntry[], t: number, text: string, cap = 60): void {
  const hit = kindOf(text), key = hit?.key ?? null;
  if (hit) {
    const kind = hit.kind, hk = hit.key;
    for (let i = log.length - 1, seen = 0; i >= 0 && seen < kind.back; i--, seen++) {
      const e = log[i];
      if (e.fold?.key !== key && !(e.fold === undefined && foldKey(e.text) === key)) continue;
      if (t - e.t > kind.days || t < e.t) break;
      if (e.fold && (kind.span === SEASON ? seasonOf(t) !== seasonOf(e.fold.first) : t - e.fold.first > kind.span)) break;   // the run is old (or the season turned): start a new, dated line
      const f = e.fold ?? (e.fold = { key: hk, n: 1, first: e.t, base: e.text });
      f.n++;
      f.base = text;
      e.t = t;
      e.text = digestText(text, f.n, f.first, t);
      // keep the digest at the bottom (newest) so it reads as the latest news
      if (i !== log.length - 1) { log.splice(i, 1); log.push(e); }
      return;
    }
  }
  log.push(key ? { t, text, fold: { key, n: 1, first: t, base: text } } : { t, text });
  if (log.length > cap) log.splice(0, log.length - cap);
}
