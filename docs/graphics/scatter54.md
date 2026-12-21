# Scatter 54: sage stands, first view, crop slots

Render only. No sim rule, no save change, no new draw call or shadow caster (the sage stays one instanced set; satellites are more instances of it).

1. **Sage** (`game/parcel/shrubScatter.ts`, used by `HomesteadWorld._plantShrubs`): density is `stand (broad noise, bare gaps) x slope thinning x wetness` (swales and the drainage get more), size is a heavy-tailed draw (many small, a few big old plants, bigger in damp stands), and a big plant gets 0 to 3 young satellites round it. Clear rules from collide-18 and soft30 (trunk, crown, fence line, animals clash through `_lowObstacles`) apply to every satellite as to the parent.
2. **First view** (`game/cameraFraming.ts startFrame`): a camp frames at radius 12 (was 20); a house group at 0.8x the Place-all radius, min 20.
3. **Crop slots**: alfalfa and hay cut colors staggered (see DECISIONS; the pale gray block itself is still open).

Frames: `scripts/scatterShots.mjs` (aerial and eye, Medium and High), `scripts/playQa.mjs firstview` (new game start per region).
