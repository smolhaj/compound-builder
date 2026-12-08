# Mac and Chrome performance checklist

For a 14-inch 2021 MacBook Pro (Apple M1 Pro) in Chrome. Nothing here needs a developer tool beyond Chrome itself.

## 1. See the frame rate
1. Open Settings in the game and turn on the FPS readout (it shows a rolling average and the frame time).
2. For a stricter look, open Chrome DevTools (Cmd+Option+I), Performance tab, tick "Screenshots", press record, play 10 seconds, stop. Long red-flagged bars are frames over 50 ms.
3. Chrome's Task Manager (Window menu, Task Manager) shows the game tab's CPU percent and memory. Add the "GPU memory" column (right-click the header).
4. Activity Monitor, "Energy" tab, shows "Energy Impact" for Google Chrome Helper (GPU) and (Renderer). Note which one is high.

## 2. Check Chrome is using the GPU
Open `chrome://gpu`. "WebGL" and "WebGL2" should say "Hardware accelerated". If they say "Software only", turn on Settings, System, "Use graphics acceleration when available", restart Chrome, and report that first: nothing else matters until it is hardware.

## 3. If the fans spin up
Try these in order, one at a time, and note what each changes (fan noise, fps, battery):
1. Play on power with Low Power Mode off (Low Power Mode caps Chrome to 30 fps).
2. In the game, set the frame cap to 30 (`cb.fpscap`, Settings) to see whether the heat is the 60 fps loop.
3. Set quality to Medium, then Low. Note the step at which the fans calm down.
4. Turn off Diorama (tilt-shift) and ambient occlusion if they are on (High only).
5. Lower the resolution scale if the setting is offered (see PR #607).
6. Close other tabs and any screen-sharing or video call; Chrome's own compositor costs more on a Retina display at full scale.
7. Pause the game (Space) on a still view: the fans should settle within a minute. If they do not, the idle loop is too busy; report it.

## 4. Settings to try
- Start on Medium (the default). Try High only once Medium holds 60 fps.
- Zoom the browser to 100 percent (Cmd+0). A 125 percent zoom on Retina draws 1.5 times the pixels.
- Close DevTools while playing: an open DevTools panel slows WebGL noticeably.

## 5. What to report back
- macOS and Chrome versions (chrome://version), and whether the Mac was on power.
- The `chrome://gpu` WebGL line.
- Quality tier, window size, fps readout (average and the lowest you saw) in each: new homestead, a developed compound, a dome, a night scene, a raid cutscene, bad weather.
- Whether fans spun up, and at which setting they stopped.
- Any stall (a freeze of a second or more): what you were doing, and whether it was at a day change (autosave) or when opening a panel.
- A DevTools Performance recording (Save profile) of a stall or of 10 seconds of the worst scene, if you can.
