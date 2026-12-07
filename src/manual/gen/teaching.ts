import { LESSONS } from '../../sim/lessons';
import { buildGuideIndex } from '../entries';
import { table } from '../md';
import type { ManualSection } from '../types';

/** Every lesson card the game can show once, with what to do: so nothing is learned only by failing. */
export function lessonsText(): string {
  return table(['Lesson', 'What happened', 'What to do', 'Read more'], LESSONS.map(l => {
    const [sec, head] = l.entry.split('/');
    return [l.title, l.line, l.fix, `${head} (${sec})`];
  }));
}

/** "Find it by need": every need phrase any entry carries (hints in the entry itself, or guideMap.ts), alphabetical. Built after the other sections. */
export function needsText(sections: readonly ManualSection[]): string {
  const ix = buildGuideIndex(sections);
  const rows: string[][] = [];
  for (const e of ix.entries) for (const n of e.need) rows.push([n[0].toUpperCase() + n.slice(1), `${e.sectionTitle}: ${e.title}`]);
  rows.sort((a, b) => a[0].localeCompare(b[0]));
  return table(['If this is happening', 'Read'], rows);
}
