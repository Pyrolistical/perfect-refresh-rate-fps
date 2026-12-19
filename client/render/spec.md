# client/render

- Draws what netcode gives a frame: the arena at the cap's rate, a generated frame at every presentation between, and everything that moves fresh
- It reads the pose, simulates nothing and grants nothing; [interface/spec.md](../interface/spec.md) says what a request, a figure and a difference hold

## View

- The field of view is horizontal at the constant's shape of 16:9; another shape keeps the height's angle and widens or narrows the sides
- Depth is stored as a fixed near distance over the distance along the view, so the sky is 0 and a plane stays a plane in it
- Every colour is mixed in linear light and stored as sRGB

## Arena

- The constant file's floor and boxes, each face one colour, checkered at 1 m and the covers at 0.5 m, the checks filtered to the pixel so far ones turn even instead of flickering
- Walls, covers, floor and target differ in lightness, none by red against green, checked under a protanopia simulation
- The arena's triangles are cut to a slightly widened view before they are projected, since a rasterizer places a triangle up to 12 % off when one of its corners lies beside the eye or far off the screen

## Cap

- None: the arena is rendered at every presentation straight into the picture, its age is 0 and nothing is reprojected
- With one, the arena is rendered into a cache 1.25 times the view in each direction, at the same pixels a degree
  - the presentation goes to the GPU first, the frame and its copy to the canvas as one submission, and the render after it, so a render never stands before its own presentation and is first shown by the next one
  - the first frame under a cap, and one whose cache is older than 250 ms, renders before it presents
  - renders keep the cap's rate on average whatever the display's rate, each at most 1 ms early
  - the age is the time since the shown cache was rendered

## Generated frame

- A grid with a vertex every 4 cached pixels is placed by the cached depth and drawn from the newest pose; rotation and translation are one matrix
- A vertex just outside a nearer surface's edge moves with that surface, so the edge keeps its pixels and what a moved edge uncovers is filled from behind it
- A pixel counts as stretched when its own cached depth would put it more than a pixel from where its triangle draws it
  - stretched pixels take the farther depth, so they never hide the target or a surface that is in its place
- Where the new view leaves the cache the clear colour shows
- The stretched share is counted on the GPU and no presentation waits for it: a figure carries the newest share known; at most two counts are under way, and reading the picture back waits for the last frame's and answers it

## Fresh

- The target at its drawn position, the weapon, the crosshair and the hit mark are drawn at every presentation, the target and weapon against the reprojected depth
- The weapon is small and close enough to the eye that no wall can stand before it
- The hit mark is a diamond around the crosshair: an outline for a guess, filled when confirmed, an outline struck through when refused; it is drawn whenever one is asked for, its label being the shell's

## Failure

- Every WebGPU error is kept in order, a lost device before the errors that follow from it

## Tint

- Stretched pixels turn white and what lies beyond the cache blue; the labels beside them are the shell's

## Difference

- The generated picture against a full render of the same request, weapon, target and marks included
- Per pixel the largest difference of a channel, 0 to 255; per tile of 16 by 16 pixels their sum over 256; the figure is the largest tile
- Left out: stretched pixels, and pixels whose surface in the full render lies outside the cached view
- The bar is 11, the largest of 1800 pure rotations, 10.42, rounded up: 300 poses from each of 6 traces, turned up to 14 degrees sideways and 6 up or down

## Verified

- With the target drawn as two boxes: [spec.md](../../spec.md) gives the replays, on SwiftShader and on two cards, with no WebGPU error and a difference of at most 4.3
- Every figure below was taken with the target drawn as a capsule and a sphere
- On the served page in headless Chrome, at 1280x720 on SwiftShader, all 12 traces at tick 16 and 40 ms, cut to 5 s at 120 presentations a second, at each cap, 48 runs: no WebGPU error and no lost device; the 28 runs made a second time gave equal results

| cap  | presented | full renders |
| ---- | --------- | ------------ |
| none | 600       | 600          |
| 10   | 600       | 50           |
| 30   | 600       | 150          |
| 60   | 600       | 300          |

- Generated against full frames, the largest difference over 14 to 100 frames spread over each trace's motion, about half of them at the cap's greatest age; the bar is 11

| trace          | 10 Hz | 30 Hz | 60 Hz |
| -------------- | ----- | ----- | ----- |
| `strafe-left`  | 8.5   | 8.2   | 5.4   |
| `strafe-right` | 7.0   | 6.7   | 7.9   |
| `walk`         | 7.5   | 9.3   | 8.4   |
| `flick-30`     | 7.4   | 7.4   | 6.9   |
| `flick-90`     | 6.8   | 7.4   | 7.4   |
| `flick-180`    | 7.3   | 7.3   | 7.3   |
| `head`         | 8.1   | 8.1   | 8.1   |
| `body`         | 6.4   | 6.4   | 6.4   |
| `beside`       | 5.7   | 5.7   | 5.7   |
| `cover`        | 6.8   | 6.8   | 6.8   |

- `still` and `cooldown` never move the camera: 0.5 at their last frame
- The same measure with the cached position ignored gives 19 to 82 while strafing, so the bar sees a missing translation
- Stretched share of a generated frame, mean and largest of the same frames:

| trace          | 10 Hz         | 30 Hz        | 60 Hz        |
| -------------- | ------------- | ------------ | ------------ |
| `strafe-left`  | 0.9 %, 1.5 %  | 0.8 %, 1.1 % | 0.4 %, 0.6 % |
| `strafe-right` | 1.0 %, 1.5 %  | 0.9 %, 1.1 % | 0.4 %, 0.6 % |
| `walk`         | 2.0 %, 16.8 % | 1.2 %, 5.6 % | 0.6 %, 2.3 % |

- The walk's 16.8 % is the floor uncovered beside a cover passed at 0.3 m
- Turning alone stretches nothing
- Pictures read by eye: strafing and walking past the covers beside their full renders, a flick past the cache's edge, the tint and the three marks, the latter also under a protanopia simulation
- Six canvas sizes from 64x40 to 1280x720, changed while playing under changing caps: no error; live, uncapped, the page presents
- On a discrete card, in headless Chromium with no display, the `walk` at tick 16 and 40 ms at 60 presentations a second in real time, at every cap and none and at two sizes, 14 runs: no WebGPU error, 359 of 359 presented, full renders at the cap's rate, the difference at the last frame at most 5.3
- The GPU's time there, median and largest in milliseconds, the card running at half to two thirds of its full clock:

| work                                   | 1280x720   | 2560x1440  |
| -------------------------------------- | ---------- | ---------- |
| full render into the view, no cap      | 0.11, 0.17 | 0.36, 0.47 |
| full render into the cache, 1.25 times | 0.16, 0.21 | 0.55, 0.72 |
| grid drawn from the cache              | 0.39, 0.49 | 1.72, 1.90 |
| target, weapon and crosshair           | 0.03, 0.04 | 0.05, 0.05 |
| copy to the canvas                     | 0.08, 0.11 | 0.26, 0.30 |
| counting stretched pixels              | 0.05, 0.07 | 0.16, 0.16 |

- So a generated frame costs about 0.5 ms and 2.0 ms, more than the full render of this plain arena it stands in for
- Past the first three frames no presentation came late there: no two lay more than 1.2 refreshes apart, and each reached the GPU's end within 10 ms of its animation frame, after a full render as after none
  - a full render had ended at least 9.5 ms before the next presentation's work began, so at 60 presentations a second none waited behind one
- Not judged: a card at a higher refresh or near its limit, where a render could hold up the presentation after it
