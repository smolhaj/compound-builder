/** The calm "only N days of food put by" line (sim/nagSnooze.ts): how long it shows before it folds, and the `stalls` entry that remembers when it began (no new saved field). A leaf module so `stalls.ts` can carry the entry without an import cycle. */
export const FOOD_FOLD_DAYS = 10;
export const FOOD_NAG_KEY = 'nag:food';
