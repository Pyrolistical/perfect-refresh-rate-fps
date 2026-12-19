# match-host

- The authoritative side: a core that takes bytes and a time and returns bytes, and the worker that runs it in the page behind the fake latency; [interface/spec.md](../interface/spec.md) says what each call and message holds

## Core

- It knows no transport, latency, clock offset or worker; nothing allocates
- What it decides depends on the messages and the times they came with, never on how often or how late it is called: a message is taken in after every tick that ended before its time, and before one ending at it

## Tick

- A tick is 1 to 400 quanta, the most in which the weapon fires no more shots than a snapshot holds; another is refused as malformed
- A new tick leaves the tick being gathered as it is and sets the length of the next, with no restart
- Every quantum of a tick is simulated in order: its input if held, then the player, then the target; without input, keys, trigger and view stay as they were
- Every tick leaves a snapshot; a caller that does not take them keeps the newest 512 and loses the older ones with their decisions

## Input

- Input is held by the quantum it is for and applied once, at that quantum, whatever order its batches came in
- A batch that acknowledges a snapshot not issued yet is refused whole
- Each dropped input is counted once, as the first of these that holds:
  - duplicate: input for its quantum was accepted before
  - refused: its view is fabricated
    - its view names a snapshot its batch does not acknowledge, or time past one whose successor is not acknowledged
    - its view lies further past the two snapshots it stands on than extrapolation allows, counted in the interval the later one announced
  - late: its quantum has been simulated
  - refused: its batch begins more than 214 quanta ahead of the match host's present quantum: half the largest latency plus the longest tick, both from the constants
- The bound is that wide because a client's lead holds half the latency: when the latency steps from its most to none, its batches arrive that much early until the lead follows, and an honest client must never be refused
- A batch is judged by its first quantum, since one presented frame's worth may span more than a short tick
- Slack covers late and early input alike, fabricated views and duplicates aside; a snapshot with no new input since the last one carries the largest 32-bit integer
- The echo is of the batch sent last, not of the one that arrived last

## Shot

- A shot is decided at the end of the tick that simulated it, the quantum it is processed at
- The view says what the client drew: a snapshot, and the microseconds past it along the line to the next snapshot, beyond which it extrapolates; snapshot 0 is the start of the match
- The rewind asked runs from that drawn time to the quantum the shot is processed at, so it holds the round trip, the interpolation delay and the wait for the tick
- Asked 100 quanta or less, the shot is decided against the target exactly where the client drew it, between the same two snapshots by the same interpolation
  - the first of the two may itself be older than 100 quanta while the drawn time is not; it is read as the snapshot the client was sent, not as history
- Asked more, it is decided against the target's position 100 quanta before processing, and 100 quanta are granted
- A view on a snapshot older than the newest 512 asks for the time since the oldest of them
- Within the cap a client may name any snapshot it acknowledged: the match host cannot tell an old view from a late clock estimate, so the cap is what bounds it

## Worker

- Live, it polls its clock every millisecond or as often as Chrome lets it and runs every tick that is due; in a replay it runs only when the page commands a step
- Every message waits half the latency each way, at the latency set when it leaves; the setting that changes the latency waits at the new one; when the latency falls, a later message may overtake an earlier one
- Its clock is its own offset by an amount it never sends: random live, the trace's in a replay
- The match has run since its clock's start when a page joins, and the page first gets the newest snapshot alone, at once
- A message the core finds malformed stops the page

## Verified

- Shots on the page: [spec.md](../spec.md) counts them at every corner of the knobs; within the cap every decision is the client's guess
- Over 288 recorded traces at every tick and four latencies, by a client written for the check, which knows the clock offset and leads by half the latency and 10 ms: its prediction equals the state of all 279,211 snapshots, and no input was dropped
- 57 of its 1324 shots within the cap stood on a first snapshot older than 100 quanta
- Rewinds at ticks of 1 and 16 quanta: 99, 100 and 101 read the path table at 99, 100 and 100; 100.001 and 384 read it at 100
  - at a tick of 64 quanta with a reversal between the two snapshots, 99 and 100 read the line the client drew between them, off the path by up to 5.3 cm, and 101 the path at 100
- The target in every snapshot equals the path table
- Duplicated, reordered and fabricated batches, with a tenth of the snapshots lost, over the 144 traces at ticks of 2, 16 and 64:
  - of 1,319,960 inputs that arrived in time to be counted, 753,716 applied once, 230,795 duplicate, 122,633 late and 212,816 refused, all of them fabricated; every count as the arrivals say
  - all 179,624 snapshots equal the common partial given only the accepted input in order, and all 1,845 shots were decided once
- An honest client whose lead still held 150 ms after the latency fell to 0, and across changes from ticks of 2, 16 and 64 to each of the six, at 20 to 250 presentations a second: 648 runs, nothing refused, late or duplicate
- Every trace twice gives the same snapshots byte for byte, from the module in Bun, the native build with safety checks and the worker in Chrome, where a step brings each message at the same virtual time as a second shell written for the check
- Live in headless Chrome at ticks of 2, 16 and 64 and latencies of 0, 40, 100 and 300 ms: every tick's snapshot arrived; the round trip measured 0.2 to 2.2 ms over the latency at the median and at most 4.5 ms over
