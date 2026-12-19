# perfect-refresh-rate-fps

- A first-person shooter demo whose input, simulation, shading and presentation each run at their own rate: static files, Chrome only, the match host in a worker of the page

## Build

- One build makes the host tests, the common partial and the match host as two `wasm32-freestanding` modules, and the site
- The build needs Zig and Bun alone
- The site step writes every file of the site into the directory given as the prefix: the page and its script and style, the scripts of the match host's worker and the overlay's, both modules and the constants as JSON; the constant step writes the constants alone
- The page and the worker receive the constants from the build and refuse to start when one is missing, unknown or out of range
- Each module must export memory and an `exchange` function that returns the address for wire bytes
- Every address in the site is relative, so it runs from any directory of any host
- The site builds with two jobs:
  - 0.8 s with no module built and 0.04 s with nothing changed
  - 7.7 s with an empty local cache
  - 70 s with an empty global Zig cache, 65 s of it Zig compiling its own build system once per Zig version into the cache every Zig build on the computer shares

## Serving

- `bun serve.ts` builds the site and serves it from `127.0.0.1`, a secure context, on port 3000 or the one `PORT` names; a build that fails serves nothing
- The match host runs in a worker of the page, so the site needs no server beyond its files

## Publishing

- `bun publish.ts` builds the site from a clean checkout and pushes it to the branch `gh-pages` of `origin` as one commit without a parent, naming the commit it was built from; GitHub Pages serves that branch
- It refuses to publish uncommitted changes
- The branch holds the site's files and `.nojekyll`, so Pages serves them as they are

## Page

- The page's address chooses its source: without a query it plays live once started; `?replay=PATH` runs the trace at that relative path and leaves its result as JSON in the element `result`
- Constants, traces and saved settings take only the fields named by their formats, at every depth; an error names the source, nested fields and array indices
- Live play sends the tick and latency on the first frame and when either changes; the frame rate cap and tint are local
- Either source shows the overlay and the hit marks, which change nothing in a result; [client/shell/spec.md](client/shell/spec.md) says what the player sees and which keys it takes
- The first failure stops the page and shows its own message alone, whether thrown, rejected or raised by WebGPU:
  - a missing feature by its name, also before a replay
  - a WebGPU error or a lost device at the next presentation, a lost device before the errors it causes
  - a trace the site does not serve by its address and status, a malformed one by the field it fails on
- Stopping ends the match host's worker and the presentations

## Lockstep

- A replay has one virtual clock: for every quantum the page commands a step, the worker runs to that time, sends the bytes that are due and answers with its quantum and state hash, and only then does the page take the bytes
- The page presents at every multiple of the trace's refresh and sends its batch there
- The trace names the worker's clock offset, which the replay gives the worker and keeps from netcode; live, the worker draws one itself
- A replay waits for the oldest of 8 outstanding presentations to finish on the GPU before submitting another
- Messages arrive in order of delivery time, in send order for ties, even when lowering latency lets a newer message overtake an older one
- The result gives the largest prediction and interpolation errors over the trace and the largest clock error from one second on; interpolation is `null` without a path table and clock error is `null` without a frame at or after one second

## Checking in headless Chrome

- Bun's web view starts Chrome with `--disable-gpu`, under which WebGPU has an adapter only behind a flag and presenting to a canvas loses the device, so a check gives the web view a script in place of the browser that drops that argument:
  - it sets `VK_DRIVER_FILES` to `vk_swiftshader_icd.json` beside the browser and runs the browser with the remaining arguments
  - and with `--enable-unsafe-webgpu --enable-features=Vulkan --use-vulkan=swiftshader --use-webgpu-adapter=swiftshader --use-angle=swiftshader --disable-dev-shm-usage`
- Bun starts Chrome once per process and a second view in it never loads, so browsers side by side are Bun processes side by side
- The adapter is SwiftShader, on the CPU: it takes every core it finds, about ten a browser, so a check runs under a CPU quota; a browser replaying a trace takes about 400 MB
- A trace is a file served beside the site, named by the page's address; none is kept in the repository

## Checking on a card

- A discrete card and an integrated one, of two vendors, run WebGPU in headless Chromium on Linux with `--headless=new --no-sandbox --ignore-gpu-blocklist --enable-gpu --use-angle=gl-egl --enable-unsafe-webgpu --enable-features=Vulkan`
- Bun's web view gets a script in place of the browser that drops `--disable-gpu` and Bun's own headless argument and adds those; the page's adapter then names the card's vendor and is no fallback adapter
- The site is served from `127.0.0.1` by Bun on that computer, a secure context, and the check drives Chromium over its debugging port under `timeout`
- A replay paced by animation frames runs in real time: the step that crosses a presentation waits for the next frame
- Timestamp queries around every pass, and an empty compute pass on either side of the copy to the canvas, time the GPU's work with `--disable-dawn-features=timestamp_quantization`

## Verified

### Every trace at every corner of the knobs

- On the served page in headless Chrome, on SwiftShader at 1280x720, 12 recorded traces of input at each corner, 120 runs, zero failures; the 24 runs at 16 ms and 40 ms made a second time gave equal results, picture digests included
- The traces: standing still, strafing left and right, walking past a cover, flicks of 30, 90 and 180 degrees, fire held through the cooldown, aimed shots at the head, at the body and beside the target, and shots from behind a cover

| tick  | latency | cap   | shots | decided | beyond the cap | head | body | refused guesses | across a reversal | difference |
| ----- | ------- | ----- | ----- | ------- | -------------- | ---- | ---- | --------------- | ----------------- | ---------- |
| 16 ms | 40 ms   | 10 Hz | 152   | 152     | 6              | 27   | 15   | 0               | 2.7 cm            | 4.1        |
| 16 ms | 40 ms   | none  | 152   | 152     | 6              | 27   | 15   | 0               | 2.7 cm            | none       |
| 2 ms  | 0 ms    | 10 Hz | 154   | 154     | 0              | 26   | 16   | 0               | 0.2 cm            | 4.1        |
| 2 ms  | 0 ms    | none  | 154   | 154     | 0              | 26   | 16   | 0               | 0.2 cm            | none       |
| 2 ms  | 300 ms  | 10 Hz | 153   | 149     | 149            | 3    | 3    | 41              | 0.2 cm            | 3.9        |
| 2 ms  | 300 ms  | none  | 153   | 149     | 149            | 3    | 3    | 41              | 0.2 cm            | none       |
| 64 ms | 0 ms    | 10 Hz | 155   | 155     | 155            | 5    | 19   | 41              | 12.4 cm           | 4.1        |
| 64 ms | 0 ms    | none  | 155   | 155     | 155            | 5    | 19   | 41              | 12.4 cm           | none       |
| 64 ms | 300 ms  | 10 Hz | 156   | 151     | 151            | 4    | 4    | 43              | 11.7 cm           | 4.1        |
| 64 ms | 300 ms  | none  | 156   | 151     | 151            | 4    | 4    | 43              | 11.7 cm           | none       |

- In every run:
  - prediction: the client's state hash at the last snapshot equals the match host's, the largest prediction error is 0 and no input was dropped
  - lag compensation: within the cap every decision is the client's guess; every refused guess had asked for more than the cap
  - interpolation: the drawn target equals the trace's path table between reversals, and across one is off by at most the travel of one snapshot interval: 0.8, 6.4 and 25.6 cm at ticks of 2, 16 and 64
  - clock: the estimate equals the hidden offset after the first second, 0 µs off
  - pictures: no WebGPU error or lost device, 720 presentations, 720 full renders without a cap and 60 at 10 Hz; at the last frame the generated picture is at most 4.1 from the full render at its pose, against a bar of 11, and at most 6.2 % of it is stretched
- The cap changes no result but the pictures: each trace gives the same hashes, shots and figures at 10 Hz and without a cap
- A run took 9 to 77 s, 10 s at the median

### Knobs changed during play

- On the served page in headless Chrome, on SwiftShader at 1280x720, 5 synthetic traces of 4.5 s at 120 presentations a second, each at three corners of the knobs and once with tick, latency and cap changed five times during play, 20 runs:
  - the traces: fire held standing still, tracking with taps, strafing, walking into a cover and flicks
  - zero failures and no WebGPU error; the client's state hash at the last snapshot equals the match host's, and the drawn target equals the path table between reversals
  - at constant knobs the prediction error is 0, no input is dropped and the clock is 0 µs off
  - with the knobs changing, 317 inputs are dropped where the latency rises, one run corrects the player by 3.6 mm, and the clock estimate is misled by 75 ms, a quarter of the largest change
  - 540 presentations a run; the generated picture is at most 5.4 from the full render, against the bar of 11, and at most 2.0 % of it is stretched
- Live on the same page: Play locks the pointer and enters fullscreen, synthetic keys step the cap, the tick and the latency into local storage, a lost lock shows the panel as paused and Play enters again, with no failure

### On a card

- All 120 runs again on each of a discrete card and an integrated one, of two vendors, neither a fallback adapter: zero failures and no WebGPU error
- Each run gives the hashes, shots, errors, figures and render counts it gave on SwiftShader; the generated picture is at most 4.3 from the full render and at most 6.3 % of it is stretched
- A run took 1 to 2 s

### Shots

- [common-partial/spec.md](common-partial/spec.md): the target's boxes and the arena against a slab test in 64-bit floats, natively

### The page

- Served under a directory of its host: its panel shows 52 cm/360, 800 DPI and 103 degrees, Play locks the pointer and enters fullscreen, and the page presents with the overlay drawn
- Each failure stopped the page with its message alone, presentations ending with it:
  - `This browser is missing WebGPU`, live and before a replay, `... a WebGPU adapter`, `... keyboard lock`
  - `pointer lock with unadjustedMovement: The options asked for in this request are not supported on this platform.`
  - a refused device by its own message, a validation error by WebGPU's text, `the device was lost: Device was destroyed.` live and in a replay
  - `Failed to execute 'compile' on 'WebAssembly': HTTP status code is not ok` for a missing module
  - `none.json answered 404` and `constant.json: unknown field quantum` for traces
- `bun serve.ts` answers every file of the site, a module as `application/wasm`, and 404 for any other path
- `bun publish.ts` against an empty repository left a `gh-pages` branch of one commit without a parent, holding the site's eight files as built and `.nojekyll`
- Every wire struct survives its own bytes on the host

### Not judged

- What only play shows: raw mouse counts under `unadjustedMovement`, which headless Chrome on Linux refuses, so every check dropped the option on the way to the browser; whether one click holds for both locks and fullscreen in a windowed Chrome; Esc under keyboard lock; how stretched triangles look at a low cap
- A display above 60 Hz and a card near its limit, where a full render could hold up the presentation after it
- A target drawn extrapolated or held, and a ray starting inside a shape
- The native build against the page's modules since the target became two boxes: before, with a capsule and a sphere, it gave the same state hash at every quantum and the same bytes in every snapshot
- The GPU's time for a frame since the target became two boxes: [client/render/spec.md](client/render/spec.md) gives the times a discrete card took with the capsule and the sphere
