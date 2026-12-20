Status: open

# T-003: Sky gradient with time of day, and haze by distance

Blocked until T-001 and T-002 are merged into main (needs src/buffer.js,
src/scene.js, src/camera.js, src/mathutil.js).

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
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Ask in your report if you need one.
