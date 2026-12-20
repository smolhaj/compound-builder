# Log digest, pass 2 (presentation only)

Problem: a long run repeats the same log line for the same cause (Cozy standing trade route that stays short: "You were short for X" daily, 100+ times; frost warnings 1,400 times in a 6-year run).
Method: temporary raw tally in `pushLog` (not committed) over seeded `scripts/playtest.test.ts` runs (YEARS=6), counting lines by text template after the existing folds.
Fix: `src/sim/logDigest.ts` gets more fold kinds (one counted line per kind, per subject where a kind has one, one group per season, latest wording, moved to the bottom when it recurs): frost warnings, sowing hold, delivery carried in, mice, drill hint, wildlife, small daily-life lines, children's chores, and the short standing route (per household). No sim rule, number or save field changes (`LogEntry.fold` already exists). The first line of a run is plain; "found another supplier", raids, health and every line that is not listed are never folded.
