Status: open

# T-007: Wire the whole scene together

Blocked until T-008 (src/beam.js) and T-011 (src/post.js) are merged.

## Goal
`renderFrame(buf, frame)` draws the real film frame: sky, the real sea, the
lit headland with lighthouse and houses (antialiased), lamp glow and turning
beam, bloom and vignette, all driven by the timeline (moving camera, dusk,
lights switching on). After this ticket `node render.js --stills` shows the film.

## Files this ticket may touch
- src/scene.js
- src/env.js
- test/scene.test.js
- test/env.test.js

Read first (do not edit): src/sky.js, src/sea.js, src/lighting.js,
src/models.js, src/render3d.js, src/beam.js, src/post.js, src/timeline.js,
src/camera.js, src/color.js, tools/preview-light.js, tools/preview-beam.js,
tools/preview-post.js (the tools show how each part is called).

## Spec (use these exact names)
No Node imports in src/. No `Math.random`. Build `allModels()` and
`windowCentres()` ONCE at module load, and keep the 2x layer buffer in a
module variable (re-create it only if the frame size changes).

**src/env.js**: `envAt(frame)` -> all per-frame settings in one object. With
`dusk = duskAt(frame)`, `lights = lightsAt(frame)`, `sun = clamp(1 - dusk / 0.6, 0, 1)`:
- `dusk`, `t` (seconds), `lights`, `beam` (= `beamAt(frame)`);
- `sea`: `{ sky: (e) => skyColor(dusk, Math.pow(e, 0.7)), deep: mixColor([14, 30, 44], [4, 8, 14], dusk), haze: horizonColor(dusk), hazeDensity: 0.0025, sunDir: SUN_DIR, sunColour: [255, 210, 150], sunStrength: sun }`;
- `shade`: `{ sunDir: SUN_DIR, sunColour: [255, 150, 90], sunStrength: 0.9 * sun, skyTop: mixColor([120, 115, 150], [40, 48, 72], dusk), seaBounce: mixColor([50, 45, 50], [10, 12, 18], dusk), haze: skyColor(dusk, 0.2), hazeDensity: 0.0009, lights, points }`
  where `points` = the lamp `{ pos: LAMP_POS, colour: [255, 220, 150], strength: 1.2 * lights.lamp, radius: 12 }`
  plus, for each window of `windowCentres()` whose light value `v` is above 0,
  `{ pos: window pos moved 2.5 m along its normal and 0.5 m down, colour: [255, 180, 100], strength: 0.9 * v, radius: 5 }`.

**src/scene.js**: keep `WIDTH, HEIGHT, FPS, FRAMES`. Add
`renderLayers(buf, frame, opts = {})` with `opts = { models = true, beam = true, post = true }`
and make `renderFrame(buf, frame)` call it with everything on. Delete the old
placeholder sea. Steps:
1. `cam = cameraAt(frame, buf.width, buf.height)`, `env = envAt(frame)`.
2. `drawSky(buf, cam, env.dusk)`.
3. `drawSea(buf, cam, env.t, env.sea)`. Then close the seam under the sun:
   for every sea pixel add `sunGlow(gdot, 0, dusk) * hazeFactor` times the glow
   colour `[255, 170, 70]`, exactly as the old placeholder sea did (keep that
   part of its loop: `gdot` from the pixel ray and `SUN_DIR`, `hazeFactor = 1 - exp(-dist * 0.0025)`).
   Skip this pass when `sunGlow` strength is 0 (`dusk >= 0.6`).
4. If `opts.models`: `clearLayer(layer)` (layer is 2x the frame size),
   `cam2 = cameraAt(frame, 2 * buf.width, 2 * buf.height)`,
   `drawFaces(layer, cam2, MODELS, makeShade(env.shade))`, `compositeLayer(buf, layer, 2)`.
5. If `opts.beam`: `drawBeam(buf, cam, { lamp: LAMP_POS, dir: env.beam.dir, strength: env.beam.strength })`;
   `facing = beamFacing(cam, LAMP_POS, env.beam.dir) * env.beam.strength`;
   `drawGlow(buf, cam, LAMP_POS, { strength: env.lights.lamp * (0.9 + 3 * facing), radius: 3 + 40 * facing })`;
   and for each window with light value `v > 0`:
   `drawGlow(buf, cam, window pos, { strength: 0.35 * v, radius: 1.2, minPixels: 2, colour: [255, 190, 110] })`.
6. If `opts.post`: `bloom(buf, { threshold: 200, radius: 24, amount: 0.5 })`, `vignette(buf, 0.25)`.

## Done when
- The test command below passes (whole suite). Old tests in
  test/scene.test.js that assumed the fixed camera or the placeholder sea may
  be rewritten or removed; the list below must be covered.
- test/env.test.js: `envAt(0)` has `sunStrength` 1 in `sea` and no lit
  windows in `points` (only the lamp entry, strength 0); `envAt(899)` has
  `sunStrength` 0, 10 entries in `shade.points`, all `lights` 1; `sea.sky(0)`
  equals `horizonColor(dusk)`; every colour is three finite numbers.
- test/scene.test.js (1280x720): frame 300 rendered twice gives identical
  bytes; every alpha byte is 255 in frames 0 and 899; frames 0, 450 and 899
  each render in under 900 ms; frames 0 and 899 differ; `models: false`
  versus `true` differs in more than 5000 pixels at frame 0 and more than
  40000 at frame 899 (`beam: false, post: false` in both); at frame 100 (lamp
  off) `beam: true` and `beam: false` give identical bytes; at frame 899 the
  beam version is brighter on average and differs in more than 200000
  pixels; with `beam: false, post: false` the pixel at the projection of each
  front window centre (normal facing `-z`) is warm at frame 899 (`r > 150` and
  `r > b + 40`) and dark at frame 100 (`r < 110`); `post: true` never makes
  the centre pixel darker than `post: false`; a 320x180 buffer also renders
  without throwing (the player may use other sizes).
- `node render.js --stills` runs; report the four render times. The boss
  looks at frames 0, 300, 600 and 899.

## Test
```
./test.sh
node render.js --stills
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
