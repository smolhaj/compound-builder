# Laptop-safe defaults (design note)

Only the DEFAULTS are conservative; every top-end option stays available (High tier, native 2x resolution, 60 fps or no cap).

| Setting | Before | After |
|---|---|---|
| Start tier, Intel/Mali/Adreno iGPU, <=4 cores or <=4 GB | Medium | Low |
| Start tier, software GL / <=2 cores / <=2 GB | Low | Low |
| Start tier, strong GPU (Apple M, RTX, RX, Arc) or unknown | Medium | Medium (High stays opt-in) |
| Frame cap default | 60 | 30 on weak or unknown GPU or on battery (getBattery); 60 only on a strong GPU, plugged in |
| Pixel ratio, Medium/Low | min(dpr,1.5) / 1 | min(dpr, 1.5) on strong, 1 on weak; player can pick 1x, 1.5x, native |
| Unfocused window | full rate | 10 fps |
| Paused clock, no input for 1.5 s | full rate | at most 30 fps |
| Auto step-down | always | only when the tier was automatic; a tier the player picked is never changed, a hint is shown |

Weak vs strong: software renderer, WEAK renderer regex, <=4 cores or <=4 GB (deviceMemory) = weak; a renderer string matching Apple M / Apple GPU / NVIDIA / Radeon RX / Arc is strong; anything else (masked string) counts as weak for the frame cap.
Settings: View box has Graphics, Frame cap, Resolution (Auto / 1x / 1.5x / native) and a one-line slow hint.
