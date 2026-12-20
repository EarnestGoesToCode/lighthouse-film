Status: in progress (qwen-1)

# T-003: Sky gradient with time of day, and haze by distance


## Goal
The frame shows a dusk sky that darkens over the 30 seconds, with a bright warm
band at the horizon, a soft sun glow early on and stars fading in late. Below
the horizon is a plain sea placeholder that fades into the horizon colour with
distance, which proves the haze function. First visual ticket.

## Files this ticket may touch
- src/color.js
- src/sky.js
- src/haze.js
- src/scene.js
- test/color.test.js
- test/sky.test.js
- test/haze.test.js
- test/scene.test.js
- test/render.test.js (only to drop the old solid-colour pixel check)

## Spec (use these exact names; other tickets depend on them)
Colours are arrays `[r, g, b]` of numbers 0..255 (floats allowed until written).
No Node imports in src/. No `Math.random` anywhere: the same frame must always
give the same pixels.

**src/color.js**
- `mixColor(a, b, t)` -> linear mix, t clamped to 0..1.
- `gradient(stops, t)` where `stops` is `[[t0, colour0], [t1, colour1], ...]`
  sorted by t. Returns the mixed colour; clamps before the first and after the
  last stop.
- `hash2(x, y)` -> deterministic pseudo-random number in `[0, 1)` from two integers.

**src/haze.js**
- `hazeFactor(distance, density)` = `1 - Math.exp(-distance * density)`
  (0 at distance 0, towards 1 far away; negative distance counts as 0).
- `applyHaze(colour, distance, hazeColour, density)` =
  `mixColor(colour, hazeColour, hazeFactor(distance, density))`.

**src/sky.js**
- `duskAt(frame)` -> number 0..1. 0 at frame 0 (late sunset), 1 at frame 899
  (deep dusk), rising smoothly and never decreasing.
- `skyColor(dusk, elevation)` -> colour. `elevation` is 0 at the horizon and 1
  straight up. Build it from `gradient` in both directions: at dusk 0 a warm
  orange/pink horizon rising through violet to deep blue at the top; at dusk 1
  a dim blue-grey horizon rising to near-black navy. The horizon must always be
  brighter than the top.
- `horizonColor(dusk)` = `skyColor(dusk, 0)`. This is the haze colour that all
  later tickets fade distant things into.
- `drawSky(buf, cam, dusk)` fills every pixel above `horizonY(cam)`:
  - Elevation of each row comes from `screenRay(cam, x, y)[1]` (the y part of
    the ray direction), so the gradient is tied to the camera, not the screen.
    Use a curve (e.g. `Math.pow(elev, 0.5)`) so most of the colour change sits
    near the horizon, like a real sky.
  - Sun glow: a soft radial glow around a fixed world direction low on the
    horizon (export `SUN_DIR`, a normalized vector, about 2 degrees above the
    horizon and a little left of straight ahead, e.g. normalize `[-0.35, 0.035, 1]`).
    Added to the sky colour, strong at dusk 0 and gone by dusk 0.6.
  - Stars: about 300 single-pixel stars at fixed positions (from `hash2`),
    only in the upper sky, fading in from dusk 0.5 to 1, with varied brightness.
  - Dither: before writing, add `hash2(x, y) - 0.5` to each channel so the
    gradient has no visible bands.

**src/scene.js**: keep the exported constants. `renderFrame(buf, frame)` now:
1. builds the camera: `createCamera({ pos: [0, 6, -600], target: [30, 40, 0], fov: 40, width: buf.width, height: buf.height })`
   (fixed for now; the camera path is a later ticket),
2. `dusk = duskAt(frame)`,
3. `drawSky(buf, cam, dusk)`,
4. sea placeholder for every pixel at or below the horizon: intersect the
   pixel's `screenRay` with the plane `y = 0` to get the distance from the
   camera, then write `applyHaze(seaColour, distance, horizonColor(dusk), 0.0025)`
   where `seaColour` is a dark blue-green that also gets darker with dusk.
   The sea must meet the sky at the horizon with no hard line.

## Done when
- The test command below passes.
- Tests cover: `mixColor` ends and middle; `gradient` at, between and outside
  stops; `hash2` is repeatable and in `[0, 1)`; `hazeFactor(0) = 0`, grows with
  distance, stays below or equal 1; `applyHaze` at distance 0 gives the colour
  and at a huge distance gives the haze colour; `duskAt(0) = 0`,
  `duskAt(899) = 1`, never decreasing over all 900 frames; horizon brighter
  than the zenith at dusk 0, 0.5 and 1; sky at dusk 1 darker than at dusk 0.
- test/scene.test.js (on a full 1280x720 buffer): rendering frame 300 twice
  gives identical bytes; frame 0 and frame 899 differ; the average brightness
  of frame 899 is lower than frame 0; in frame 0 the top row is darker than the
  row just above the horizon; one frame renders in under 1000 ms; every alpha
  byte is 255.
- The boss renders `node render.js --stills` and looks at frames 0, 300, 600,
  899. It must read as a real dusk sky with depth toward the horizon, not a
  flat two-colour ramp, and must have no banding.

## Test
```
./test.sh
node render.js --stills
```

## Notes from the boss
### Send-back 1 (only src/sky.js, src/scene.js and their tests change)
Looked at the four stills. Frames 600 and 899 are good. Frame 0 and 300 are not:
the sun glow is a white blown-out disc filling a quarter of the frame, centred
well above the horizon. A sun that has just set gives a low, wide, warm glow.
1. Glow shape. Replace the single `pow(gdot, 24)` lobe. Export from src/sky.js
   `sunGlow(gdot, elev, dusk)` -> number, and use it in BOTH drawSky and the sea
   placeholder in src/scene.js (so the seam at the horizon stays closed):
   `strength * (1.0 * Math.pow(gdot, 900) + 0.35 * Math.pow(gdot, 60) * Math.exp(-9 * Math.max(0, elev)))`
   with `strength = clamp(1 - dusk / 0.6, 0, 1)` and 0 when `gdot <= 0`. In the
   sea use `elev = 0`. Glow colour: warm gold, about `[255, 170, 70]` times the number.
2. Wider warm band. Change the elevation curve from `Math.pow(elev, 0.5)` to
   `Math.pow(elev, 0.7)` (my earlier suggestion was too tight: the orange band
   was only 10 pixels tall).
3. Stars are fixed to screen pixels, so they will stick to the glass when the
   camera turns. Give each star a fixed WORLD direction instead (azimuth over
   the full circle and elevation 6 to 80 degrees, from `hash2`), and each frame
   project it: `zc = dot(dir, forward)`; skip if `zc <= 0`;
   `x = width / 2 + focal * dot(dir, right) / zc`, `y = height / 2 - focal * dot(dir, up) / zc`;
   skip if off-screen or at or below the horizon. Use about 2500 stars over the
   whole sphere half so roughly 150 to 300 land in view.
4. Tests to add: in frame 0, the pixel 15 degrees above the sun (same column as
   the sun, `989 * tan(15 deg)` = 265 pixels above the horizon row) has every
   channel below 235; the brightest sky pixel of frame 0 is within 40 rows of
   the horizon; `sunGlow` is 0 for `dusk >= 0.6`; turning the camera target by a
   few metres moves the stars (frame 899 star pixels differ), and between 100
   and 400 stars are visible in frame 899.
The thin bright line on the sea side of the horizon is a limit of the
placeholder sea; leave it, T-005 replaces that sea.

- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Ask in your report if you need one.
