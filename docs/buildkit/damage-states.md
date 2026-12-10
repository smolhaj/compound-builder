# Damage and repair states (look only)

Goal (GDS 8.1): a hurt building looks hurt, and a repaired one looks freshly patched, without any new sim rule or save field.

- `src/sim/damageLooks.ts` (pure): `lookOf(state, structure)` returns a `DamageLook` from existing data: the physical-shock record (`disaster.fx.physical.damage[id]`: level, hazard, time), open `roof` and `glass` fixes and their progress, `slumpedAt`, `lost`, and open raid damage.
- `src/game/props/structureDamage.ts`: `measure()` reads a built group (walls, roof, door, glass panes split from the merged glass mesh); `buildDamage()` lays vertex-colored pieces, all merged into one mesh plus a small ember mesh (at most two draw calls). `StructureDamageLayer` rebuilds only when a look key changes. Hooked from `Atmosphere` (wear timer, 0.5 s) and hidden in cutaway and x-ray.
- Stages: open job (tarp, burned hole, boards) -> being worked (tarp shrinks, pale patch boards grow) -> done (fresh patch fades over 150 days; flood stain 400 days).
- Door damage is inferred (home, poor glass job, raid damage open) because no door damage is stored. Raid soot and bullet pocks stay in `RaidDamageRenderer`; fire soot also feeds the weathering char channel.
