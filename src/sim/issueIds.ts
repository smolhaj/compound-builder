/**
 * One issue, one place. The same trouble can be told in three places at once (the What to do card, the Projects tab, the Board);
 * every line carries an id, and a panel that is open lists the issues it owns, so the card steps aside for those.
 * Pure: the HUD passes the open drawer and page, this says which What to do rows to leave out. Nothing is lost: the open panel has the line.
 */

/** The issue an id names: a What to do row id (`alarm:food`, `next:hookups`) or a Board line id (`hookups`, `dome_air`), one spelling for both. */
export function issueOf(id: string): string {
  const bare = id.replace(/^(alarm|next|sug):/, '');
  return bare === 'dome' ? 'dome_air' : bare === 'hookup' ? 'hookups' : bare;   // (the guidance engine says `hookup`, the Board `hookups`: one issue)
}

/** Issues listed by the Projects tab (stuck work, finished but not working). */
const PROJECTS = ['stalled', 'held', 'hookups'];
/** Issues the Board's status page lists (its vitals, threats and waiting-on-you lines). */
const BOARD = [...PROJECTS, 'food', 'water', 'power', 'hurt', 'dome_air', 'last_one', 'roadpost', 'disaster', 'weather', 'threat', 'chain', 'gate', 'aftermath'];

/** The issues an open drawer already shows (so the card leaves them out), by drawer id and page. */
export function issuesShownBy(drawer: string | null, page?: string): ReadonlySet<string> {
  if (drawer === 'projects') return new Set(PROJECTS);
  if (drawer === 'defense' && page === 'walls') return new Set(['roadgate']);
  if (drawer === 'board' && (!page || page === 'status')) return new Set(BOARD);
  return new Set();
}
