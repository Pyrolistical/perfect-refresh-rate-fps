# client/interface

- Frozen: a signature here changes only through a task of its own
- Every time is an integer of microseconds; positions are metres and angles radians as floats, for presentation only

## Module

- Typed calls over each module's exports, taking and returning the wire's values; a failed load stops the page
- Every export a call needs is bound when its module loads, so a missing one fails the load
- Each wire struct is one codec that gives its size, its bytes and its type; a result of another length than its struct fails the call

## Clock

- A clock is a function that answers its own time: the live one since the page opened, a replay's the time of its last step
- Nothing reads time any other way

## Link

- Send bytes and take the bytes that arrived since the last take, each with the page's time of arrival
- Between page and worker cross the wire's bytes, the command that starts the worker live or in a replay, the replay's step and its answer, and a failure, which the next take or step throws
- The latency lives on the worker's side: half each way on every message, set by the wire's setting

## Input

- An event is a time, counts and the keys held from then on; live input and a trace give the same events
- Netcode takes the input of one quantum by naming the time it ends, in order; each event is taken once
- Counts up to the event that presses the trigger come before it, the rest after
- The scale is the sensitivity times the constant's angle a count, in yaw units

## Knob

- The cap, none or presentations a second, the tick and the latency; sensitivity, a multiple of the constant's angle a count; the horizontal field of view in thousandths of a degree; whether to tint stretched triangles and the overscan's edge

## Frame

- What netcode gives a presentation:
  - the camera's eye, yaw and pitch
  - the target's position at a time on the match host's clock, the quanta of the two snapshots around it, and whether it is interpolated, extrapolated or held; none before the first snapshot
  - the news of the shots, each numbered in the order it was made: the open guess and the verdict, either as a hit mark
  - the rewind the newest decided shot asked for and got, or none
  - figures: the estimated clock offset, the lead, the interpolation delay, the largest correction of the predicted position in position units, shots, body hits, head hits, refused guesses and dropped inputs
- Netcode takes what arrived, gives a frame and, at a replay's end, every shot with the client's guess and the match host's decision, and the hash it predicted for the newest snapshot's quantum before that snapshot corrected it

## Renderer

- Present a frame at a time under a cap, with the field of view, the hit mark and the tint, and answer the environment's age, the presented and full render counts and the newest stretched share known, from 0 to 1
- Answer when the GPU has finished everything submitted
- Read back the last presented picture and its own stretched share; give the difference between it and a full render at its pose beside the bar it is held to, or none without a generated frame
- Report every WebGPU error, a lost device included
- The hit mark is the latest news of the shots, a shot's guess or an older shot's decision: a guess, confirmed or refused, and its part

## Shell

- Start resolves once the player has started, with the WebGPU adapter the feature check found; show takes the frame's time, the knobs, the frame, the render figures and the hit mark

## Replay

- A trace holds its length in quanta, the span between presentations, the worker's clock offset, sensitivity and field of view, knob changes and input events by time, and a path table, the target's x in position units at every quantum from 0 past the offset and length, or none
- A result holds:
  - the client's and the match host's state hash at one quantum
  - every shot
  - the largest prediction error; the largest interpolation error in position units against the path table, apart for frames whose two snapshots have a reversal between them, or none without a table; the largest clock error in microseconds after the first second, or none in a shorter trace
  - the last frame's figures, the render figures, the last picture's size and SHA-256, its difference and every WebGPU error
- A trace that presents nothing or ends before a snapshot arrives fails
