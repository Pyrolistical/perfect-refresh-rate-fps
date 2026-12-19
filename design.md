# Multi-rate FPS engine

- A competitive first-person shooter prototype whose input, authoritative simulation, expensive shading, visibility, audio and presentation each run at their own rate.
- Built: the demo of one player against one moving target, its match host in a worker of the page; [spec.md](spec.md) says what stands.
- Status of everything below: a proposal, not built.

## Objective

- Test whether temporal fidelity can be decoupled from graphical complexity.
- Presentation at 1,000 Hz is the hypothesis under test, not a requirement on any hardware and not a claim about what Chrome presents.
- Claim nothing about 1 kHz, anti-cheat durability or formal verification beyond what is measured or demonstrated under the stated threat model.

## Architecture

```mermaid
flowchart LR
  client[The demo's client] --> transport[Input batches and snapshots over a network]
  transport --> host[Native match host around the demo's core]
  shade[Environment shading cache] --> present[Presentation in a worker]
  client --> present
  client --> audio[AudioWorklet mix]
```

- A native Zig program wraps the match host's core in sockets and owns session and match lifecycle.
- The host embeds and serves the WebAssembly module built beside it, so a client never predicts with another version.
- Rates still to come:

| Domain                               | Initial experimental target                 |
| ------------------------------------ | ------------------------------------------- |
| Snapshot delivery                    | Every 2 or 4 ticks                          |
| Expensive environment shading        | 60 to 250 Hz, of an environment worth it    |
| Visibility, camera and fresh drawing | Display cadence, up to 1 kHz                |
| Audio                                | 48 kHz samples; spatial parameters at 1 kHz |
| Acoustic propagation                 | 30 to 120 Hz                                |

- Audio never grants gameplay authority.

## Time

- A quantum is exactly 48 audio samples; an audio block advances predicted state to its own target time, as a presentation and an input batch do.
- The client's clock estimate carries its uncertainty, bounded.

## Common partial

- Gravity and jumping, ammunition, recoil and reload, and skeletal or several hitboxes.
- The caller supplies the map; hash and version the module, the map and the protocol, and reject incompatible sessions.
- Fuzz decoding and state transitions.
- Investigate formal verification of movement bounds, ammunition conservation, shot cadence and serialization safety.

## Authority and anti-cheat

- Treat the browser, its copy of the module, the GPU, input devices and every client message as adversarial; WebAssembly is portable, not tamper-proof.
- The match host:
  - authenticates sessions
  - rate-limits traffic
  - bounds clock drift
- Server-only randomness and hidden entity state stay private; interest management limits disclosure without breaking legitimate visibility.
- Server-side behavioural analysis can flag suspicious aim patterns but cannot prove human input: aimbots and external vision cheats remain possible.
- No client attestation or kernel anti-cheat is assumed.
- Authoritative replay logs hold module and map versions, accepted input, snapshot history, shot decisions and timing bounds.

## Lag compensation

- The cap of 100 quanta holds for every remote hitbox, skeletal ones included; only the queried hitboxes rewind, never the whole authoritative world.
- The rewind a shot asks for is round trip plus interpolation delay plus up to one tick of waiting; sending a snapshot every 2 or 4 ticks lengthens the delay and leaves less round trip fully compensated:

| Tick  | Snapshot interval | Interpolation delay | Fully compensated round trip |
| ----- | ----------------- | ------------------- | ---------------------------- |
| 8 ms  | 16 ms             | 32 ms               | 60 ms                        |
| 8 ms  | 32 ms             | 64 ms               | 28 ms                        |
| 16 ms | 32 ms             | 64 ms               | 20 ms                        |

- Record the mismatch between what was shown and what was authoritative, including mouse motion between display and click.

## Network

- Timestamped input batches and server snapshots travel over a browser-compatible transport.
- Prefer WebTransport: datagrams for replaceable snapshots and for input with sequence numbers and redundancy, reliable streams for session and control.
  - It needs HTTP/3, so QUIC and TLS 1.3, in the match host, and the repository has no such stack: the feasibility spike decides the implementation.
  - WebSocket is a separate benchmark, not a silent fallback, because head-of-line blocking changes latency under loss.
- Simulated jitter, loss and reordering come before a real network.

## Rendering

- Investigate WebGPU on an `OffscreenCanvas` in a worker, with shared memory, leaving the main thread input and lifecycle.
- The browser's animation frames, its compositor, the OS, the GPU and the display bound actual presentation: no 1 kHz, exclusive fullscreen or GPU priority is guaranteed.
  - Measure scanout externally.
- Several dynamic entities composed by depth, with skeletal poses on the interpolated timeline.
- Weapon recoil and muzzle flash consume timestamped events.
- Reprojection past the demo's grid: cached geometry and visibility buffers, multi-view history and shading reuse, to fill what a moved edge uncovers.
- Dynamic shadows, reflections, transparency and complex animation are deferred; measure silhouette and occlusion errors before adding them.
- GPU budget:
  - at 1440p and 1 kHz the output alone is 3.69 billion pixels a second, about 14.75 GB/s for one RGBA8 write, before reads, depth and composition
  - a generated frame pays off only once a full render costs more than it does; the demo's arena costs less
  - keep shading work bounded and split into small submissions where practical: WebGPU exposes no hard real-time preemption or queue priority
  - prefer reusing older shading or dropping optional effects over accumulating presentation work
  - record missed deadlines
- Compare conventional full rendering, camera-only warp, camera and translation warp, and layered dynamic composition under equal GPU budgets.

## Audio

- An AudioWorklet mixes at 48 kHz.
- Local gunshots and footsteps are scheduled from gameplay events, without waiting for rendering.
- The listener's position and orientation come from the same predicted pose trajectory as the visuals, evaluated for the audio output time.
  - That time lies ahead of the newest input by the output latency, so the listener pose is an extrapolation: measure its directional error.
- Remote sound sources follow the interpolation timeline of the visible entities.
- Directional parameters update at 1 kHz and interpolate per sample; acoustic occlusion and reflections update more slowly.
- A 48-sample interval is 1 ms, but the browser's render quantum and hardware buffering are separate: 128 samples is 2.67 ms at 48 kHz.
  - Assume neither a configurable 48-sample device buffer nor 1 ms end-to-end audio latency.
- Measure output latency, audiovisual skew, underruns and directional error during rapid turns.
- Start with stereo panning or a simple HRTF and wall occlusion; defer full acoustic simulation.

## Browser platform

- Cross-origin isolation is required from the first shared memory on:
  - shared memory between the main thread, workers and the AudioWorklet depends on it
  - event and clock timestamps resolve to 5 microseconds isolated and 100 microseconds otherwise, against 125 microseconds between the reports of an 8 kHz mouse
  - a static host cannot be counted on to send isolation headers
- Chrome-only features still to take: WebGPU on an `OffscreenCanvas` in a worker, and WebTransport's datagrams and streams.

## Prototype

- The demo grows into a small two-player arena:
  - corners and several moving target bots
  - jumping
  - recoil and reload
  - footsteps
  - simple skeletal hitboxes
- Simple materials and geometry: no photorealism, matchmaking, progression or production anti-cheat service.
- The overlay also shows input age and the presentation interval.
- Fullscreen play remains the primary UI.

### Stages

1. The native match host over a real network; a second player; simulated jitter, loss, reordering and clock drift; adversarial tests; the transport spike.
2. Hole handling measured against reference renders, independent composition of several dynamic entities and shading reuse.
3. AudioWorklet spatial audio and event scheduling; shared timebase instrumentation.
4. Controlled comparisons on actual high-refresh displays, including Chrome's presentation ceiling and GPU contention.

## Verification and promotion

- Adversarial suite, with zero accepted violations:
  - forged positions and timestamps
  - reordered and duplicated packets, with no duplicate damage or ammunition
  - impossible acceleration and cooldown violations
  - excessive rewind
- Network conditions: simulated jitter, loss, reordering, clock drift and snapshot underruns.
- False positives measured with legitimate sub-frame flicks.
- Report median, p95 and p99 of input-to-photon, input-to-audio, frame interval, GPU time, missed deadlines, world-state age, target screen-space error and audiovisual skew.
- Physical latency by high-speed camera or photodiode and audio loopback, not browser timestamps alone.
- Player trials: randomized within-player aiming and tracking, uncertainty reported, a meaningful performance threshold defined before testing.
- Sweeps: server rate, shading rate and display rate independently; 250 Hz native against camera-only and layered presentation on available 540 and 1,000 Hz hardware, plus black frame insertion where supported.

## Open decisions

- Transport implementation.
- Chrome's and the compositor's presentation ceiling.
- Interpolation policy under jitter and loss, and in front of a worker whose timer bunches snapshots at a 2 ms tick.
- GPU deadline feasibility.
- The incremental cost of dynamic visibility.
