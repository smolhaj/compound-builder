# Pad embankment (padslope55)

Problem: a glass or arcology dome on a slope, with no retaining wall (a drive reaches it), stood on a level pad whose bank was a smoothstep blend over a skirt capped at 3.6 u. A 1.4 u drop therefore fell in about 3 u, up to 42 degrees at its steepest. The plant yard (a walled ring outside the shell, partly off the square pad) stood on that bank, so its wall foot sat on the lip and read as hanging over the slope (showcase frame 09).

Change (render and terrain only; no sim, no save):
1. The level pad of a wall-less graded dome now takes in the plant yard ring and tower slab plus 0.8 u (`YARD_PAD_MARGIN`), so the yard stands on flat ground and the bank starts beyond it.
2. Where the old skirt cap would be hit, the pad becomes an embankment (`Pad.slope`, `embank` in `buildkit/sitePad.ts`): the natural ground is held inside a cone of grade 0.3 (3 u run per 1 u rise) round the pad level, so no bank is steeper than that and ground that is already gentler keeps its own shape. The skirt runs until the cone meets the natural ground (up to 20 u). Smaller drops keep the old smoothstep skirt unchanged.
3. Pads with a retaining wall (house, cabin on a lot) are untouched: the wall is the drawn retaining face and the terrain eases only over it.

Why 0.3 and not 1:2: the existing bank tests treat 1 : 3.5 as the limit above which the ground shader paints rock.
