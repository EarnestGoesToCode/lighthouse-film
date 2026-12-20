Status: in progress (qwen-1)

# T-014: The beam's light on the water

## Goal
Right now the beam sweeps over the sea and the sea does not notice. Add a
moving pool of light on the water under the beam: a soft lit patch where the
cone meets the surface, with sparkle on the wave slopes inside it, fading
with distance. When the beam points at the camera this becomes a long
glitter path running towards the viewer. New module only; this ticket does
NOT touch src/sea.js, src/beam.js, src/scene.js or src/env.js (a later
ticket wires it in).

## Files this ticket may touch
- src/seaglint.js
- tools/preview-seaglint.js
- test/seaglint.test.js

Read first (do not edit): src/sea.js (`waveHeight`, `WAVES`, and the style of
its fast pixel loop), src/camera.js (`horizonY`, `screenRay`), src/beam.js
(how the beam cone is described), tools/preview-sea.js (how a preview sets up
an env and writes a PNG), src/models.js (`LAMP_POS`).

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`. No arrays allocated per pixel.

**src/seaglint.js**

`drawSeaGlint(buf, cam, t, opts)` adds light to sea pixels only. `opts` is
`{ lamp, dir, strength, spread = 0.06, colour = [255, 236, 180], reach = 400,
sharpness = 60, sheen = 0.25 }`: `lamp` is the world position of the lamp
`[x, y, z]`, `dir` a normalized horizontal world vector `[x, 0, z]` (where
the beam points), `strength` 0..1. Does nothing when `strength <= 0`.

Loop only over rows from `Math.ceil(horizonY(cam))` to `buf.height - 1`. For
each pixel in those rows, with `D` the unit view ray through the pixel centre:

1. Skip the pixel when `D[1] >= -1e-6` (the ray does not go down to the water).
2. Water point `P = cam.pos + (-cam.pos[1] / D[1]) * D`, so `P[1] = 0`. Skip
   when that distance is not positive.
3. Cone mask: with `L = [P[0] - lamp[0], P[2] - lamp[2]]`, `dist = |L|` (skip
   when `dist < 1e-6`), `cosA = clamp((L[0] * dir[0] + L[1] * dir[2]) / dist, -1, 1)`,
   `angle = Math.acos(cosA)`, `mask = Math.exp(-(angle * angle) / (spread * spread))`.
   **Skip the rest of the pixel when `mask < 0.01`** — this is what keeps the
   pass fast, because only then is the wave normal computed.
4. Distance fade: `fade = Math.exp(-dist / reach)`.
5. Wave normal `N` at `(P[0], P[2])`: central differences of `waveHeight`
   with step `e = 0.5`,
   `N = normalize([-(h(x + e, z) - h(x - e, z)) / (2 * e), 1, -(h(x, z + e) - h(x, z - e)) / (2 * e)])`.
6. Sparkle: `Lv = normalize(lamp - P)` (3D), `V = -D`, `H = normalize(Lv + V)`,
   `spec = Math.pow(Math.max(0, dot(N, H)), sharpness)`.
7. `a = strength * mask * fade * (sheen + (1 - sheen) * spec)`; add
   `colour[c] * a` to each of the three channels. Alpha is not changed.

**tools/preview-seaglint.js** (Node only). Night-ish env as in
tools/preview-sea.js, 1280x720, sea drawn first and `drawSeaGlint` on top,
`lamp = LAMP_POS`, `strength 1`.
- `out/seaglint-1.png`: camera on the water looking at the lighthouse
  (`pos [0, 6, -260]`, `target [30, 20, 0]`, `fov 45`), `dir` pointing from
  the lamp towards a point 150 m to the left of the camera, so the lit patch
  sits out on the open sea.
- `out/seaglint-2.png`: the same camera, `dir` pointing from the lamp at the
  camera, so the glitter path runs towards the viewer.
Print each render time and the time of the glint pass alone.

## Done when
- The test command below passes (whole suite).
- Tests cover: `strength 0` leaves the buffer byte-identical; no pixel above
  `horizonY(cam)` ever changes; alpha never changes; a sea pixel inside the
  cone gets brighter and a sea pixel at 90 degrees from `dir` is unchanged;
  halving `spread` leaves fewer changed pixels than the default; a lit patch
  far away is dimmer than the same patch near (compare the mean of the
  changed pixels for `reach 100` against `reach 1000`); `sheen 1` gives a
  patch with no sparkle (every changed pixel inside the cone brighter than 0)
  while `sharpness 2000, sheen 0` changes fewer pixels; turning `dir` by
  90 degrees moves the lit pixels; the same call twice from the same start
  gives the same bytes; the pass on a 1280x720 buffer takes under 60 ms.
- `node tools/preview-seaglint.js` writes the two PNGs. The boss looks at
  them: a soft lit patch on the water with sparkle on the wave faces, fading
  with distance, no hard cone edge, and in seaglint-2 a glitter path that
  runs towards the camera and breaks up on the waves.

## Test
```
./test.sh
node tools/preview-seaglint.js
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
