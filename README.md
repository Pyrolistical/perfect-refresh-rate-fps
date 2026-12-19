# Perfect refresh rate FPS

- A first-person shooter demo whose input, simulation, shading and presentation each run at their own rate
- Play it in Chrome: https://pyrolistical.github.io/perfect-refresh-rate-fps/
- One player against one moving target with full netcode: prediction, reconciliation, interpolation and lag compensation capped at 100 ms
- The match host runs in a worker of the page behind a fake latency, so the site is static files
- Frames are generated at the display's rate from an environment rendered at the cap's rate

## Requirements

- To play: Chrome on a desktop, with WebGPU, raw mouse movement and keyboard lock
- To build: Zig and Bun alone, built with Zig 0.18.0-dev.472 and Bun 1.4.5

## Commands

- `bun serve.ts`: build the site and serve it at http://127.0.0.1:3000/
- `zig build test`: run the host tests
- `zig build site --prefix DIRECTORY`: write the site into a directory
- `bun publish.ts`: build the site and push it to the `gh-pages` branch GitHub Pages serves

## Keys

| key         | does                        |
| ----------- | --------------------------- |
| W A S D     | move                        |
| Left button | fire                        |
| 1, 2        | frame rate cap down, up     |
| 3, 4        | server tick down, up        |
| 5, 6        | fake latency down, up       |
| Tab         | show or hide the overlay    |
| T           | tint stretched and beyond   |
| Esc         | pause and open the settings |

## Documents

- [spec.md](spec.md): what is built and what was checked
- [design.md](design.md): the engine this demo is the first step of, not built
