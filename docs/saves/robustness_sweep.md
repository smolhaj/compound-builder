# Saves and robustness sweep

Area: save/load round trips (IndexedDB, JSON), the migration table, determinism across a reload, damaged / truncated / future saves, quota errors, missing optional fields, NaN and wiped-household paths. No new state fields, so no save version is claimed.

Plan: add `src/sim/save/robustness.test.ts` (property and sweep tests), fix real bugs found small and safe, list the rest in the PR.
