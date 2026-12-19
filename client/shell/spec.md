# client/shell

- What the player touches: the start, the mouse and keys, the knobs, the settings, the overlay and the hit feedback; [interface/spec.md](../interface/spec.md) says what an input, a knob, a frame and a hit mark hold

## Start

- The page opens on a panel with the settings and Play; nothing is asked of the browser before the click
- The click checks every feature the client needs and stops the page with the name of the first one missing, before anything is entered: a secure context, WebAssembly, workers, a canvas drawn from a worker, WebGPU and an adapter, fullscreen, pointer lock, keyboard lock, `pointerrawupdate` and coalesced events
- Then it enters pointer lock with `unadjustedMovement`, fullscreen and keyboard lock; the lock is asked for before fullscreen, since fullscreen uses up the click a lock needs
- Whatever refuses stops the page with its name and the browser's reason; there is no play without raw movement

## Pause

- Losing the pointer lock, by Esc or by the browser, releases every key and shows the panel again; the match runs on
- Play enters again; a refusal then shows on the panel and Play can be clicked again

## Input

- Every event coalesced into a `pointerrawupdate` is one input event with its own timestamp; the fractions of a count are carried to the next one, and events without a count are left out
- Keys go by their place on the keyboard, not their letter; a repeated key press is none
- An event never carries a time before an earlier one's, so a late one goes to the quantum of the newest
- Input counts only under pointer lock, and then no key or button reaches the browser
- The input of a quantum:
  - counts up to the event that presses the trigger come before it, the rest after; without a press in the quantum all come before
  - a trigger pressed and released inside one quantum still fires
- A trace's events go through the same code, so live input and a trace fold alike

## Knobs and settings

- The cap, the tick and the latency step through every value of the constants and stop at the ends; none follows the highest cap; a held key repeats
- Changing a knob never leaves pointer lock
- Settings are on the panel:
  - sensitivity as cm/360, the distance the mouse travels for one full turn, from 1 to 200 cm to four decimal places
  - the mouse's resolution in DPI, counts an inch, from 100 to 50,000, which turns that distance into an angle a count, within 0.05 % of it; the distance holds only under raw movement, which play requires
  - the field of view from 60 to 140 degrees
  - a first visit starts at 52 cm/360 and 800 DPI, within 0.1 % of the constant's angle a count
- Knobs and settings are kept in the browser's local storage at every change; stored values the constants no longer know stop the page, naming the one
- The tint is not kept

## Keys

- One map drives play and is shown in the overlay:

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

## Overlay

- The knobs with their keys, the display rate, the environment age, the largest prediction error, the interpolation delay, whether the target is interpolated, extrapolated or held, the rewind the newest decided shot asked for and got, shots, body hits, head hits, refused guesses and the other keys
- The display rate is the presentations of the last second over the time they span, by the page's clock
- While the tint is on, its two colours stand beside their names, also with the overlay hidden
- It is drawn on a canvas of its own by a worker, ten times a second and always with the newest figures at last; the page never lays out or paints text while playing
  - the cost to a presentation is one message with the figures, sent after the frame went to the GPU
  - the cost beyond it is a third thread, two more layers for the compositor, and text the page itself cannot read or select
- A replay shows the same overlay; it reads figures and returns none, so a result is the same without it

## Hit feedback

- A mark at the crosshair tells the latest news of the shots, a guess or a decision:
  - an outline for a shot the client guesses to hit, `Guess: head hit`
  - filled once the match host agrees, `Confirmed: head hit`
  - struck through when it decides otherwise, `Refused: server saw miss`, also for a miss the match host counts as a hit
  - a miss both agree on shows nothing and leaves the mark before it
- A guess stays until its shot is decided, withdrawn or followed by other news; a decision stays 500 ms, by the frame's time, or until other news
- A decision wins over a guess in the same frame, and the newest shot's of several decisions over the others, so a verdict shows even when shots follow each other faster than decisions arrive
- A shot withdrawn by a correction and fired again shows the guess it has then
- The label stands under the crosshair, drawn by the overlay's worker as soon as it or the display's scale changes and shown also with the overlay hidden; the mark's shape alone tells the three apart

## Verified

- On the served page, in headless Chrome on SwiftShader, with the text the overlay's worker drew read back as it drew it:
  - synthetic keys stepped every knob down and up through every value, 7 caps, 6 ticks and 31 latencies, the overlay showing each; the pointer stayed locked and the page raised no error
  - with each of the 11 checked features removed in turn, the click stopped the page with that feature's name, neither fullscreen nor locked
  - cap, tick, latency and field of view came back after a reload, in the overlay and on the panel
  - a pause by Esc, a refused lock on the panel and a second click that entered again
  - the overlay hidden, the tint's two labels alone, and both
  - synthetic counts worth 90 degrees turned the view a quarter turn
  - the panel opened at 52 cm/360, 800 DPI and 103 degrees; 28.3465 cm/360 came back after a reload, and 34.12345, 0.9999 and 200.0001 cm/360 failed the form
- Seven traces, `head` at 16 ms and 40 ms, `head` at 64 and 300, `body` at 16 and 0, `flick-90` at 2 and 100, `walk` at 64 and 300, `cooldown` at 16 and 100, `beside` at 8 and 300, each without a cap and at 30 Hz:
  - the environment age, prediction error, interpolation delay, both rewinds, shots, body and head hits and refused guesses in the overlay equal the result's at the trace's end
  - the result is equal, byte for byte, with the overlay's figures withheld from its worker
  - every refused guess and every confirmed hit of them was shown as a mark with its label
- Sending the figures takes 17 to 137 µs a frame on average, measured on cores shared with SwiftShader's rendering
- The overlay, the tint's colours and the three marks read by eye, also under a protanopia simulation
- On the hit feedback's code outside the page, against marks read off the whole shot log: 240,000 frames of random guesses and decisions, the decisions of a frame in any order, gave equal marks and rewinds
- On the input's code outside the page: counts split at a press, a press and release inside one quantum, keys held over empty quanta, fractions carried and keys released
  - the counts of one cm/360 turned the view one full turn within 0.05 % at six settings from 1 cm at 100 DPI to 200 cm at 50,000 DPI
- Not judged, left to play:
  - headless Chrome refuses `unadjustedMovement` on Linux, so the checks of play dropped that option on the way to the browser; the page stopped with its name without that
  - real mouse counts, whether a click lasts for lock and fullscreen in a windowed Chrome, and Esc under keyboard lock
  - what the overlay costs a presentation on a card
