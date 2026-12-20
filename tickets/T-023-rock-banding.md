Status: in progress (qwen-2)

# T-023: The rock strata are hard stripes at distance

## Goal
Now that the rock pass is in the frame, frame 300 shows what it really
does: regular horizontal bands running unbroken across the whole headland,
hundreds of metres end to end, like contour lines or corrugated siding.
Two causes — the strata are a pure sine of world height, so they line up
perfectly across every face, and the pass is applied at full strength no
matter how far away the rock is, where the eye should see no detail at all.
Fix both in src/rockfx.js. This ticket does NOT touch src/scene.js,
src/env.js, src/clouds.js or any other module.

## Files this ticket may touch
- src/rockfx.js
- test/rockfx.test.js
- test/scene.test.js

Read first (do not edit): src/scene.js (how `drawRockFx` is called),
src/env.js (the `ROCK` options it is called with), src/groundfx.js.

## Spec (use these exact names and numbers)
`drawRockFx(buf, cam, faces, ids, opts = {})` keeps its name, its arguments
and every option it has. Three changes.

1. **Detail fades with distance.** New option `detailFar = 220`. In the
   pixel loop, after the world point `P` is known, take the distance from
   the camera to `P`:
   `const dist = Math.hypot(P[0] - cam.pos[0], P[1] - cam.pos[1], P[2] - cam.pos[2])`,
   and `det = Math.exp(-dist / detailFar)`. **Skip the pixel when
   `det < 0.01`** — far rock costs almost nothing and is left alone.
   `det` multiplies the whole effect: `rock` becomes `rock * det` before it
   is used in the `shade` formula, so nothing else in that formula changes.

2. **The strata stop lining up.** The warp of the sine goes from `2 * n` to
   `6 * n`, so the bands bend and break with the mottling instead of
   running straight:
   `strata = 0.5 + 0.5 * Math.sin(P[1] * strataScale + 6 * n)`.

3. **New defaults, so mottling leads and the bands are taller and rarer:**
   `mottle` 0.6 -> 0.8, `strataScale` 1.3 -> 0.9.

## Done when
- The test command below passes (whole suite). The rockfx tests that pin
  the old defaults move — re-measure them and say which in the report. Tests
  of other modules that pin frame bytes also move, because the rock pass is
  in the frame now; re-measure those too and name them.
- New tests, on the existing vertical-quad test scene: a pixel whose world
  point is about 40 m from the camera still changes; with the camera moved
  so the same point is about 1500 m away, no pixel changes at all; halving
  `detailFar` makes the near wall's change smaller (compare the mean
  absolute difference from the untouched render); `detailFar` and the two
  new defaults are the values above.
- Also a test that the bands are no longer globally aligned: on a tall
  vertical quad seen close, take two columns of pixels 6 m apart in world
  x and assert that the row of the brightest pixel in each differs by more
  than 4 rows (with the old `2 * n` warp they line up).
- `node render.js --frame 300` and `node render.js --frame 700`. The boss
  looks at 300: no regular stripes anywhere on the headland, the far rock
  smooth and hazy, and at 700, where the camera is much closer, visible
  mottled rock with broken, uneven banding.

## Test
```
./test.sh
node render.js --frame 300 && node render.js --frame 700
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.

### Send-back 1
The rock work itself is right and stays as it is. Two housekeeping things,
both my fault in the first write-up.

1. `test/scene.test.js` IS part of this ticket. The Done-when asked you to
   re-measure the frame pins there and I left the file off the list above.
   It is added now, so the dispatch check will stop complaining.

2. Your branch has been merged up to main, which has gained the clouds
   since you started: `drawClouds` now runs on every frame. The merge took
   main's `test/scene.test.js` whole, so the pins in it are correct for the
   clouds but do NOT yet account for your rock change. Two of them should
   fail right now. Re-measure exactly those, change nothing else in that
   file, and say in your report which values moved and that each is stable
   across two renders.

Do not touch `src/clouds.js`, `src/scene.js` or `src/env.js`.
