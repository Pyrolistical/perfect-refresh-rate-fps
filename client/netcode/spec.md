# client/netcode

- Everything between the link and what a frame is drawn from; [interface/spec.md](../interface/spec.md) says what a frame, a figure and a replay result hold
- It decides nothing: the match host does, and the client's player, target and guesses follow it

## Clock

- A snapshot's echo gives one round trip: the time up, from sending a batch to its arrival, and the time down, from the snapshot leaving to its arrival; only the first snapshot to echo a batch counts
- The offset is the middle of the smallest round trip among the batches sent in the last second, counted back from the newest one echoed; before the first round trip it reads 0
- The figure alone uses the offset: an input's arrival needs only the time up, and the newest match time seen here only the time down, so an unequal latency moves neither
- After the latency changes by some amount, a round trip that crossed the change misleads the estimate by a quarter of that amount, for up to about a tick and a presentation

## Lead

- The player runs ahead of the match host by the sum of:
  - the longest time up in the last second
  - the longest gap between presentations in the last second, counted as at most 50 ms
  - 2 quanta
- When a snapshot's slack says an input needed more than the first two, the lead holds that much for a second
- A lead that grows does so at once; one that shrinks lets the player's time run an eighth slower until it fits, and it never runs backwards
- The player never runs more than 1000 quanta past the newest snapshot

## Input

- Every presentation sends one batch: the quanta finished since the last one, or none, which still carries a round trip
- Input starts with the first presentation after a round trip is known and a target was drawn; counts made before it turn the view then, and a trigger released before it fires nothing
- The time between two presentations is spread evenly over the quanta finished in it, so a changing lead stretches or squeezes input and loses none
- A quantum that cannot reach the match host in time is not sent: the player holds the keys of the last input through it, as the match host will, and its counts go to the next quantum sent
  - so a late presentation delays input and mispredicts nothing

## Prediction

- A frame asks for the player and gets it advanced to its time; nothing else drives it
- Each predicted quantum keeps its input, the target it was aimed at and the state it gave, for 4096 quanta

## Reconciliation

- A snapshot newer than every one before it is compared with the state predicted for its quantum, field by field
- Equal, it changes nothing, since restoring it and replaying the same input gives the same player
- Different, its state is restored and every later input replayed; undecided shots the match host has not fired are withdrawn and those the replay fires take their place
- The prediction error is the largest distance a correction moved the player; one that changes only the view or the weapon reads 0
- Only dropped input causes one: while the latency rises, until the first snapshot that shows it, and when a batch is held up for longer than any in the last second by more than the margin

## Target

- It is drawn at the match time seen here, the present less the least time down of the last 250 ms, less two of the newest snapshot's intervals
- It never runs backwards: when the interval or the latency grows it stands until the delay is reached
- It lies on the line between two consecutive snapshots, past the second for at most that one's interval, marked extrapolated, and then stands, marked held
- Before two snapshots surround its time it stands at the oldest one, marked held

## Shot

- An input's view is the target of the frame on the screen while the input was made, the one drawn last; the guess is the shot against that target
- A decision replaces the open guess of its shot; a shot the client never predicted counts as a guess of none
- A guess is refused when the parts differ
- The news is kept as it happens:
  - the open guess is the newest shot guessed to hit, until that shot is decided or withdrawn; a withdrawn shot the replay fires again is news again
  - the verdict is the decision that confirms a guessed hit or refuses a guess, of the newest shot so judged; a miss both agree on is none, and neither is the decision of a shot older than the verdict's
  - the rewind is the one of the newest shot decided

## Verified

- On the served page in headless Chrome, all 12 traces at ticks of 2, 16 and 64 and latencies of 0, 40, 100 and 300 ms, 144 in all, each run twice with equal results:
  - the prediction error is 0, the hash at the last snapshot equals the match host's and the clock error after the first second is 0 µs, at every latency
  - between reversals the target equals the path table; across one it is off by at most:

| tick | error   | bound, one interval's travel |
| ---- | ------- | ---------------------------- |
| 2    | 0.3 cm  | 0.8 cm                       |
| 16   | 3.1 cm  | 6.4 cm                       |
| 64   | 12.7 cm | 25.6 cm                      |

- Shots on the page: [spec.md](../../spec.md) counts them at every corner of the knobs; every refused guess had asked for more than the cap
- In Bun on the same modules and worker, with every snapshot's hash compared:
  - all 288 recorded traces: every predicted hash equals the match host's, no input dropped, and after the first second the target was always interpolated
  - presentations every 1 to 100 ms, irregular ones 4 to 60 ms apart, pauses of 0.4 and 1.3 s, ticks changed during play, latency falling from 300 ms to 0 and clock offsets from 0 to 60 s: no hash differs, no input dropped
  - latency rising from 0 to 300 ms drops about 310 inputs, the first 150 ms and what is sent until a snapshot tells; the player is exact again within 400 ms, and the target stands for about a third of a second
- Live in headless Chrome at 60 presentations a second, synthetic input at ticks of 2, 16 and 64:
  - the offset held within 0.1 ms, a frame's netcode took at most 1.8 ms, and no guess within the cap was refused
  - at constant settings one input in seven runs of 5 s came late, by 0.1 ms, and moved the player by 0.05 mm
  - at a tick of 2 the worker's snapshots come in bunches longer than the delay of 4 ms: 18 % of frames extrapolated without latency, and half extrapolated and 15 % held at 100 ms
- Not judged: a drawn target that is extrapolated or held; its guesses agree with the match host, which draws the same line
