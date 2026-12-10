# Per-person quick task menu

UI only. No sim rule, no save change.

- **What it sets:** the roster's pinned task (`sim/daily.ts` `setFocus`), shown already as "pinned: ..." under a person. The menu is a faster way to set it; "Back to the planner" clears it.
- **Where:** a Task button on each Family row (menu opens in the flow under the row, so it never covers a drawer), and a click on a person in the world (`HomesteadWorld.pickPerson`, menu placed between the drawers).
- **Lines:** only work the person can do (`canDo`), never classes, drills or the road post. Each line: name, what it needs (chores waiting from `choreRates` / `DUTY_CHORES`), the skill that counts and their level, how many others are on it, and what it would take them off.
- **Order:** last choice, then the three most used by this person (household use, then work waiting, fill the gaps), then the rest by work waiting. Six lines show; the rest fold under "More tasks".
- **Memory:** `cb.quicktask` in localStorage (counts and last per person id). Wrapped in try/catch; missing storage means no memory, never an error.
- **Keyboard:** the first line takes focus; arrows move, 1-9 pick, Enter or click applies, Esc closes (the menu is an Esc window in `escStack.ts`, so one press closes only the menu).
- **Tests:** `ui/quickTask.test.ts` (options and remembered choices), `ui/QuickTaskMenu.test.tsx` (the rendered row button and menu).
