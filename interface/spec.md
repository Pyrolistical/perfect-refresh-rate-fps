# interface

- The signatures, fields and bytes the common partial, the match host and the page share

## Constant

- One file holds every number of the target; nothing else states one
- Lengths are millimetres, speeds millimetres a second, accelerations millimetres a second squared, angles thousandths of a degree, spans of simulated time quanta; the quantum itself and every clock time are microseconds
- Latency is milliseconds of round trip, a tick quanta, a cap presentations a second
- Derived formats round to the nearest unit, halves up
- The world is x east, y north and z up, its origin the floor's south-west corner; the arena's boxes are the four perimeter walls, standing outside the floor, and the two covers
- The target's body is a box standing on the floor, centred on the target's position; its head is a box centred on top of the body
- Interpolation runs two snapshot intervals behind and extrapolates at most one

## Format

- Position: 64-bit signed with 32 fractional bits, metres; velocity the same, metres a quantum
- Geometry: 32-bit signed with 16 fractional bits, metres; a position rounds to it half up
- Direction: 32-bit signed with 30 fractional bits
- Yaw: an unsigned 32-bit fraction of a turn, zero east and growing counterclockwise; pitch: a signed one, zero level and growing upwards, held within the pitch limit

## Arithmetic

- Sine and cosine take a yaw and return the direction format
- The square root takes a product of two geometry values, 64-bit with 32 fractional bits, and returns 30 fractional bits
- Each is within 4 units of 30 fractional bits of the true value

## Common partial

- State is one fixed-size value; nothing allocates and nothing reads a clock
- Start: the player at the spawn at quantum 0, able to fire
- Apply: give the input of the next quantum; its counts act in that quantum only, its keys and trigger hold until the next input
- Advance: run whole quanta up to the one named, none when it has passed; any slicing of a span leaves the same bytes
- In a quantum the counts before the trigger turn the view, then a held trigger fires when the cooldown is over, then the counts after it turn the view, then the player moves
- Counts to the right turn clockwise and counts down look down, each count by the input's scale in yaw units
- Pose: the eye, yaw and pitch
- Fired: the newest shot of the last advance, with its ray and the view it was aimed at; a caller who needs every shot advances one quantum at a time
- Evaluate: a ray against a target position, the walls and the covers: the nearest part hit and its distance, or none at the weapon's range
- Serialize, restore and hash: the state, whose hash is 64-bit FNV-1a over its wire bytes
- Interpolate: linear between two positions at an elapsed time of a span, in microseconds, truncated toward the first; client and match host both use it, so both place the target alike
- Target: start, advance one quantum and read the position; the page's module leaves it out

## Wire

- Little-endian, fields in order with no padding, a message's first byte its kind; a message of another length, kind or enumeration value is malformed and refused whole
- Batch, 1: when it was sent on the client's clock, the newest snapshot received, the first quantum, the count and one input per quantum, at most 1024
- Input: counts before the trigger and after it, yaw units a count, keys, and the view: the snapshot the drawn target started from and the microseconds past it
- Keys, from the lowest bit: forward, back, left, right, trigger
- Setting, 2: the tick and the latency
- Snapshot, 3, one every tick:
  - its number, counting every tick from 1, and the quanta until the next
  - the player's state and the target's position at its quantum
  - the newest input quantum held, and the slack: the least microseconds by which an input since the last snapshot preceded its quantum's simulation, negative when late
  - the echo: the newest batch's sending time, when it arrived and when the snapshot left, the latter two on the match host's clock
  - inputs dropped as duplicate, late and refused since the start
  - at most 4 decisions since the last snapshot: the shot, its quantum, the hit, the rewind asked and granted in microseconds and the target position it was decided against
- Part: none, body, head, arena

## Match host

- Time is microseconds since the match started on the match host's clock; quantum q begins at q quanta of it
- Start with a tick; receive bytes at a time; advance to a time, running every tick that is due; take the outgoing snapshots one by one until none is left
- A new tick takes effect at the next tick's end
- The core knows no transport, latency or worker

## Module

- Each module has one exchange buffer: a caller writes the wire bytes of an argument at its start and reads a result's there
- A call that leaves a result answers its length in bytes, and 0 when no shot was fired
- The common partial's module starts at the start, takes a ray and a target position as one struct, and hashes the state written to its buffer
- The match host's buffer holds the longest batch; its time arguments are 64-bit
