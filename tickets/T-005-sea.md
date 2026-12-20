Status: in progress (qwen-2)

# T-005: Sea with rolling waves, reflections and highlights

## Goal
A sea surface that reads as a real plane going back to the horizon: swell
lines that get closer together and fainter with distance, sky reflection that
grows towards the horizon, a glitter path under the sun, and haze. The waves
move with time. This ticket does NOT touch src/scene.js or anything from
T-003 (another worker owns those). A preview script shows the result.

## Files this ticket may touch
- src/sea.js
- tools/preview-sea.js
- test/sea.test.js

Read first (do not edit): src/camera.js, src/vec3.js, src/mathutil.js,
src/buffer.js, src/render3d.js, src/models.js, tools/preview.js.

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`. Sea level is the plane `y = 0`.

**src/sea.js**
- `WAVES`: the swell set, an array of `{ dir: [dx, dz], length, amp }` with
  `dir` normalized. Start from: `{[0.2, 1], 60 m, 0.6 m}`, `{[-0.35, 1], 31 m, 0.3 m}`,
  `{[0.6, 0.8], 13 m, 0.12 m}`, `{[-0.7, 0.7], 5.5 m, 0.05 m}`. Each wave has
  `k = 2 * PI / length` and deep-water speed `omega = Math.sqrt(9.81 * k)`.
  The main swell travels towards `+z` (towards the land).
- `waveHeight(x, z, t)` -> metres: sum of `amp * Math.sin(k * (dx * x + dz * z) - omega * t + phase)`.
  `t` is in seconds.
- `drawSea(buf, cam, t, env)` fills every pixel with `y >= horizonY(cam)` (rows
  from `Math.ceil(horizonY)` down). `env` is:
  `{ sky, deep, haze, hazeDensity, sunDir, sunColour, sunStrength }` where
  `sky(elevation)` returns the sky colour `[r, g, b]` for elevation 0 (horizon)
  to 1 (straight up), `deep` is the dark water colour, `haze` is the horizon
  colour, `hazeDensity` is per metre (e.g. 0.0025), `sunDir` is a normalized
  world vector, `sunColour` is `[r, g, b]`, `sunStrength` is 0..1.
  For each pixel:
  1. Ray from the camera through the pixel centre, hit the plane `y = 0`:
     world `(x, z)` and distance `dist`.
  2. Wave slope: the analytic derivatives of `waveHeight` in x and z give the
     normal `normalize([-dhdx, 1, -dhdz])`.
  3. Distance fade (this stops shimmer and gives depth): one pixel covers
     about `footprint = dist * dist / (cam.focal * cam.pos[1])` metres of water
     along the view direction. Multiply each wave's slope by
     `clamp(length / (4 * footprint), 0, 1)` so waves shorter than a few pixels
     fade out smoothly instead of turning to noise.
  4. Fresnel: `F = 0.02 + 0.98 * Math.pow(1 - Math.max(0, dot(N, V)), 5)`, `V`
     from the water to the camera. Reflected direction `R = reflect(-V, N)`.
     Water colour = `mix(deep, sky(max(0, R[1])), F)`.
  5. Glitter: add `sunColour * sunStrength * Math.pow(Math.max(0, dot(R, sunDir)), 250)`.
  6. Haze: mix towards `haze` by `1 - Math.exp(-dist * hazeDensity)`.
  7. Dither by a small hash of `(x, y)` (+-0.5) before writing.
  Speed rules: no array allocation per pixel. Sample `env.sky` into a lookup
  table of 256 entries once per call. Use plain numbers in the inner loop and
  write straight into `buf.data`. Alpha is always 255.

**tools/preview-sea.js** (Node only): for each of the three cases below, fill
the rows above the horizon with a simple vertical gradient from `haze` at the
horizon to the `sky(1)` colour at the top, call `drawSea`, then draw
`allModels()` on top with `drawFaces` and the throwaway shade from
tools/preview.js. Write 1280x720 PNGs and print each render time.
- `out/sea-1.png`: camera `pos [0, 6, -600], target [30, 40, 0], fov 40`, `t = 0`,
  sunset env: sky from `[255, 170, 110]` (horizon) to `[60, 70, 130]` (top),
  `deep [14, 30, 44]`, `haze [255, 170, 110]`, `hazeDensity 0.0025`,
  `sunDir normalize([-0.35, 0.035, 1])`, `sunColour [255, 210, 150]`, `sunStrength 1`.
- `out/sea-2.png`: same env, `t = 2`, camera `pos [-20, 9, -220], target [30, 40, 0]`.
- `out/sea-3.png`: first camera, `t = 20`, night env: sky from `[70, 80, 110]` to
  `[8, 10, 24]`, `deep [4, 8, 14]`, `haze [70, 80, 110]`, `sunStrength 0`.

## Done when
- The test command below passes (whole suite).
- test/sea.test.js covers: `waveHeight` is repeatable, changes with `t`, and
  never exceeds the sum of the amplitudes; `drawSea` changes no pixel above the
  horizon and sets every pixel below it (alpha 255, no NaN: start from a
  buffer cleared to a marker colour); the first sea row is within 12 per
  channel of `haze`; the picture at `t = 0` differs from `t = 1`; the same
  call twice gives identical bytes; contrast (standard deviation of
  brightness along a row) is larger in the bottom row than in a row 5 pixels
  below the horizon; with `sunStrength 0` versus 1 the picture differs only
  by getting brighter; a 1280x720 call takes under 400 ms; a camera whose
  horizon is below the screen (looking up) draws nothing and does not throw.
- `node tools/preview-sea.js` writes the three PNGs. The boss looks at them:
  the sea must read as a receding surface with moving swell, a glitter path
  towards the sun in the sunset cases, no noise or moire near the horizon, and
  no hard line where sea meets sky.

## Test
```
./test.sh
node tools/preview-sea.js
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Look at your own preview PNGs before reporting, if you can.
- Do not touch any file not listed above. Ask in your report if you need one.
