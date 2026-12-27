# Tide Locks

A small, calm tile-routing puzzle for the browser. Set sluice gates and channels to guide water from the spring to every dry basin, press **GO**, and watch the water flow.

- 30 short levels with a gentle ramp and a real twist in the later ones.
- Endless Tides: an endless run of generated puzzles after the main levels.
- Star scores: clear the level, match par moves, match par flow time.
- One self-contained canvas game: no images, no external assets, no network calls.
- Mouse, touch and keyboard. Progress saves in `localStorage`.

Genre: **Puzzle**. Price: **Paid, $2.00 minimum / $2.99 suggested**.

## Play

Open `index.html` in a modern browser. That is the whole game. The same files are in `tide-locks.zip` for uploading to itch.io as an HTML5 project (`index.html` is the entry point).

## How to play

1. Tap or click a gate to turn it clockwise. Right-click turns it back. Every 90-degree turn costs one **move**.
2. Press **GO** (or `Space`). Water leaves the spring and flows along the open gates for a few seconds.
3. If water reaches every basin before the flow ends, the level is cleared. Otherwise the basins that stayed dry are reported and you try again.
4. Your best stars, moves and flow time are saved for each level.

Stars: **1** for clearing, **+1** for par moves, **+1** for par flow time (time = ticks until the last basin fills).

### Gates and channels

| Tile | What it does |
| --- | --- |
| Sluice gate (straight or elbow) | Passes water between its two open sides. |
| Fork | Splits water: water that enters is sent out of both other sides. Forks always add a branch, so they come with extra basins. |
| One-way valve | Straight gate with an arrow. Water only passes in the arrow direction. |
| Leaky lock | A cracked gate that takes 4 ticks (0.6 s) to pass water. Slow water can be useful for tide timing. |
| Sandbar | A fixed tile that lets water straight through, but only from its printed tide time onward. Water that arrives early is absorbed. |
| Spring | The source. It sends water in its arrow direction once per GO. |
| Basin | Dry until water arrives. All basins must be full. |

Flow is deterministic and tick-based: 1 tick = 0.15 s, and a GO run lasts up to 40 ticks (6 s). A GO run stops as soon as every basin is full or nothing is left moving.

### Controls

- Mouse: left click turns a gate clockwise, right click counter-clockwise. Click **GO**, **RESET**, **PAUSE** and the other buttons on the canvas.
- Touch: tap gates and buttons.
- Keyboard: `Space` / `Enter` = GO or Next, `R` = reset, `Esc` / `P` = pause, `M` = mute, `→` = next level on the clear screen, `Esc` = back out of menus.

## Levels

Thirty levels in six chapters:

| Levels | Chapter | New twist |
| --- | --- | --- |
| 1-6 | Sluice gates | Straight and elbow gates, one basin, par 2-6 moves |
| 7-11 | Split flows | Forks, two and three basins |
| 12-16 | One-way gates | Valves with arrows, mixed with forks |
| 17-21 | Tide timing | Sandbars with a printed tide time, plus first leaky locks |
| 22-26 | Leaky locks | Slow gates combined with valves, forks and sandbars |
| 27-30 | The Old Locks | Every gate type together on 9x8 boards |

The full level list (name, size, gates, basins, par moves, par time) lives in `levels.js` as `TIDE_LEVELS`.

### Endless Tides

Endless Tides is unlocked from the level select (and offered after level 30). Each puzzle is built fresh from a seeded generator and is always solvable. The generator walks through six tiers: bigger boards, more basins, forks, valves, sandbars and leaky locks. Clearing a puzzle raises your streak; a dry basin ends the streak. The best streak is saved.

## Scoring and saving

- `parMoves` = the fewest clockwise turns that solve the level (exact, found by exhaustive search over turn costs).
- `parTicks` = the fastest flow time among those cheapest solutions.
- A clear is 3 stars when both pars are met, 2 stars when one is met, 1 star otherwise.
- Saved in `localStorage`: `tidelocks_save_v1` (unlocked levels, stars, best moves/time per level, best endless streak) and `tidelocks_mute`. Clearing a level unlocks the next one.

## Files

Repo root (these four files are the whole game, and the only files in `tide-locks.zip`):

| File | Purpose |
| --- | --- |
| `index.html` | Page shell, canvas element, script tags |
| `style.css` | Fixed 16:9 stage that scales to the window |
| `levels.js` | 30 campaign levels, flow rules (`TideRules`), puzzle generator (`TideGen`) for Endless Tides |
| `game.js` | Canvas rendering, input, WebAudio, screens, save data |

Packaging and development files:

| File | Purpose |
| --- | --- |
| `cover.png` | 630x500 store cover, drawn in code |
| `screenshots/01.png` - `05.png` | 1280x720 screenshots: title, level select, play, flow, clear |
| `PAGE.md` | Store page text |
| `tide-locks.zip` | The four game files, zipped for upload |
| `tools/build-levels.js` | Rebuilds the 30 campaign levels from the generator |
| `tools/test-levels.js` | Node checks: solver proves every level and endless puzzle solvable, par exact, twists matter |
| `tools/test-e2e.js` | Headless Chromium (Playwright) run through all 30 levels, endless mode, fail, pause, reset, mute, reload, scaling and touch; writes `screenshots/` |
| `tools/cover.html`, `tools/make-cover.js` | Draws `cover.png` |
| `.github/workflows/store-assets.yml` | CI: runs the solver checks and browser test, then regenerates `cover.png`, `screenshots/` and `tide-locks.zip` and commits them |

## Run the tests

```bash
# solver and level checks (no browser needed)
node tools/test-levels.js

# browser run (needs Playwright + Chromium)
cd tools && npm install && npx playwright install chromium
node test-e2e.js
```

On a minimal Linux box without the usual desktop libraries, Chromium also needs `libnss3`, `libatk*`, `libgbm1`, `libxkbcommon0`, `libasound2`, the X libraries and fonts (for example `fonts-dejavu-core` or `fonts-liberation`). Nothing in the game itself needs them; any normal desktop browser or the itch.io player works.

## Technical notes

- Canvas is 960x540 logical pixels, scaled up by device pixel ratio and fitted to the window with CSS while keeping 16:9.
- Sound is synthesised with WebAudio (gate ticks, noise-burst water rush, clear arpeggio, star dings, fail tone) and starts after the first click or tap, as browsers require. `M` or the speaker button mutes everything and the setting is remembered.
- The campaign levels are fixed data in `levels.js`. Each was generated from a built-in solved route (spring to basins), then scrambled so the cheapest fix is the stored par; the generator only accepts boards whose par, twist requirements and tide timing pass the solver.
- `window.TideLocks.read()`, `.hot()` and `.cellCenter(r, c)` are small read-only hooks used by the automated tests.

## AI disclosure

Tide Locks was built with an AI coding agent (Freebuff): design, code, level data, cover and screenshots. It was verified with a solver script and a headless-browser test run. No third-party art, audio, fonts or libraries are bundled.

## Credits

Built for Hudson Dukette (hudson-dukette.itch.io).
