# split-flap 🛫 — a split-flap board for any element

Departure-board tiles for the web: messages, clocks, countdowns and prices that
flip into place. One file, no dependencies, no images or fonts. Sized for a 6 × 22
[Vestaboard](https://www.vestaboard.com/) by default, and meant to be the one
split-flap engine every project uses.

**How a flap moves.** Each tile is four half-cards. The top half of the current
character falls away (ease-in, like gravity) to reveal the next one, then the
bottom half of the next character lands (ease-out, with a small bounce on the
final flap). Tiles cycle forward through a **drum** of characters the way a real
board does, so A → D flips through B and C, and tiles start a few ms apart with a
little random jitter so a board ripples instead of moving in lockstep. Everything
is transform-only Web Animations, so it stays on the compositor and stays smooth.

Open `demo.html` to see a 6 × 22 board, a clock, a countdown and a flip-clock
price side by side.

## Drop-in

```html
<span data-split-flap>HELLO</span>
<span data-split-flap data-clock></span>                      <!-- data-clock="12" for 12 h -->
<span data-split-flap data-countdown="2027-01-01T00:00:00"></span>
<div  data-split-flap data-rows="6" data-cols="22" data-align="center">NOW SERVING</div>
<script src="/assets/split-flap.js"></script>
```

Optional `data-*`: `rows`, `cols`, `drum` (`vesta` | `digits` | `none` | your own
characters), `align` (`left` | `center` | `right`), `seps`, `flip-ms`, `sound`.
Each element gets its board as `el.splitFlap`.

## API

```js
const board = new SplitFlap(el, { rows: 6, cols: 22 });
await board.set(["NOW SERVING", "QWEN3.5:122B      87GB"]);   // resolves when every tile has settled
board.set("WORDS WRAP ACROSS ROWS WHEN A LINE IS TOO LONG");
board.sound(true);                                            // from a click handler

const clock = SplitFlap.clock(el, { hour12: true, seconds: false });   // clock.stop()
const cd = SplitFlap.countdown(el, "2027-01-01T00:00:00");
el.addEventListener("splitflap:done", () => { /* zero */ });
```

| Option | Default | |
|---|---|---|
| `rows`, `cols` | fit the text | Fixed board size. Lines that fit are kept verbatim, spacing included; longer ones word-wrap. |
| `drum` | `SplitFlap.VESTA` | Cycle order. `SplitFlap.DIGITS` for numbers, `null` for a flip clock (one flap straight to the target). Characters outside the drum take one flap. |
| `seps` | `""` | Characters drawn as bare separators instead of tiles (`":"` on clocks, `"$,"` on a price). |
| `flipMs` | `70` | One flap. The final flap of each tile takes a little longer for the bounce. `0` = no animation. |
| `stagger`, `jitter` | `22`, `40` | ms between columns, and random extra start delay per tile. |
| `align` | `left` | Padding for lines shorter than the board. |
| `upper` | `true` | Uppercase everything (real boards have no lowercase). |
| `sound` | `false` | Synthesized flap clicks (Web Audio, no files), or a volume 0–1. |

Clocks use the `DIGITS` drum, so 9 → 0 is one flap. Countdowns use it reversed
(`9876543210`), so every second is one flap and 0 rolls back to 9 the way a real
countdown board does. The day field is padded to its starting width, so the
board never changes size mid-countdown.

## Vestaboard

`SplitFlap.VESTA` is the Vestaboard character set in Vestaboard code order
(blank, A–Z, 1–9, 0, then `!@#$()-+&=;:'"%,./?°`), and `rows: 6, cols: 22` is the
Flagship grid, so a page you design here looks the same as the one you send to
the physical board. Deus Status lays its pages out the same way
(homelab `apps/DeusStatus/Boards.swift`).

## Skin

Size follows `font-size`. Custom properties on the element or any ancestor:
`--sf-bg`, `--sf-fg`, `--sf-w` (.8em), `--sf-h` (1.18em), `--sf-gap`,
`--sf-row-gap`, `--sf-radius`, `--sf-font`, `--sf-weight`, `--sf-condense` (.8,
the narrow look of board lettering), `--sf-split`, `--sf-split-color`,
`--sf-perspective`, `--sf-nudge` (glyph baseline, for fonts that sit high or
low). Tiles are dark in any theme, as real boards are.

## SwiftUI

[`SplitFlap.swift`](./SplitFlap.swift) is the same engine for iOS 17, macOS 14 and watchOS 10: same drums, same flap timing, same retarget rule. Copy the one file in.

```swift
SplitFlapText("NOW SERVING")                                         // Vestaboard drum; uppercase it yourself
SplitFlapText("4,131", drum: SplitFlap.digits, seps: ",", from: "0", height: 40)
SplitFlapTile("7", drum: nil, flipMs: 320)                           // one flap, flip-clock style
```

Change the string and tiles flip from what they show now, mid-flap if need be. A new length rebuilds the row and rolls in from `from` (default: the drum's first character). Skin with `SplitFlapStyle` (colors, font, and sizes as fractions of `height`). Reduce Motion snaps straight to the text. No sound in the Swift version.

## Notes

- `prefers-reduced-motion: reduce` sets characters without flapping.
- Screen readers get the text once, in a visually hidden span. The tiles are `aria-hidden`.
- `set()` while a board is still flapping retargets each tile mid-cycle. Nothing queues up.
- `node test.mjs` checks the drum paths, layout and countdown format.
