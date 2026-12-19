# common-partial

- The gameplay both sides run: the player's input, walking, weapon and shots, and the target's path; [interface/spec.md](../interface/spec.md) says what each call does
- Integers only, every overflow wrapping or saturating, so every build mode and target gives the same bytes; nothing allocates

## Arithmetic

- Sine and cosine from one polynomial over a quarter turn, exact at every quarter
- The square root is exact, rounded down to its last fractional bit

## Turning

- A count turns by the input's scale; yaw wraps, pitch stops at its limit

## Walking

- The wish is full speed toward one of eight headings from the yaw; opposite keys cancel, and a diagonal is no faster than a straight line
- Velocity moves straight toward the wish by the acceleration each quantum, starting, turning and stopping alike, and takes the wish once nearer than that
- Velocity is never above the speed: it is rounded toward zero from a point between two velocities that are not
- The player moves along x, then along y; a box in the way stops it at its face and takes that axis's velocity, so it slides along
- Every box of the arena stands on the floor and blocks, however low; the target blocks nothing

## Weapon

- A held trigger fires at once, then every cooldown; a released one leaves the cooldown running
- A shot leaves the eye before that quantum's walk

## Shot

- The nearest of head, body and boxes within the range; at equal distances the head, then the body
- Positions round to the geometry format once, before intersecting; distances are found with 8 more fractional bits and rounded once
- A ray that starts inside a shape hits it at distance 0
- The floor stops nothing

## Verified

- By the native build, optimized:
  - shots: 2,000,000 random rays from eye height toward the target and past it, 49,242 ending on the head, 492,978 on the body, 1,025,729 on the arena and 432,051 on nothing, each agree in part with a slab test in 64-bit floats on the same rounded corners, and in distance within half a geometry unit, 7.6 µm
  - arithmetic: sine and cosine at most 1.88 units off 64-bit float values over 2,096,980 angles, the square root 1.00 over 789,222 values, of 4 allowed
  - target: equal to a second generator of the path, written apart from this one, at all 600,001 quanta
- Over 288 recorded traces, 1,728,000 quanta, 173,400 of them touching a box, and over 4,000,000 quanta of random input, 302,112 touching:
  - never inside a box and never above the speed; the top speed is exactly the constant
- Held input of every trace advanced whole, in random slices, and through serialize and restore between slices: equal hashes at all 207,424 ends of a slice
- Chrome on the served module, against the native build: equal hashes at all 1,728,000 quanta; 0.18 µs a quantum with its hash
- A trace's events became input by a conversion made for the check: an event belongs to the quantum its time falls in, and counts up to and including the trigger's press come before it
- Not judged:
  - a ray that starts inside a shape; the player passes through the target, so the eye can stand inside the head
  - a shot's bytes in Chrome against the native build's; in the page the client's guess and the match host's decision come from the same module
