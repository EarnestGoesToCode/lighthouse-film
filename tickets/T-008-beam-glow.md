Status: in progress (qwen-1)

# T-008: Lighthouse beam and lamp glow (additive light)

## Goal
A turning light beam that looks like a real shaft of light in hazy air, drawn
additively, plus a soft glow around the lamp. When the beam points at the
camera the picture flares. This ticket does NOT touch src/scene.js. A preview
script shows the result.

## Files this ticket may touch
- src/beam.js
- tools/preview-beam.js
- test/beam.test.js

Read first (do not edit): src/camera.js, src/vec3.js, src/buffer.js,
src/models.js (for `LAMP_POS`), src/sea.js (for the style of a fast pixel
loop), tools/preview-light.js if it exists, else tools/preview-sea.js.

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`. All drawing here is ADDITIVE: it
only ever makes pixels brighter (`data[i] += value`; the clamped array stops
at 255). Alpha is not changed.

**src/beam.js**
- `drawBeam(buf, cam, opts)` with `opts = { lamp, dir, strength, length = 700, radius0 = 1.2, spread = 0.035, colour = [255, 236, 180] }`.
  `lamp` is the world position of the lamp, `dir` a normalized horizontal world
  vector `[x, 0, z]` (where the beam points), `strength` 0..1. Does nothing
  when `strength <= 0`. For each pixel:
  1. View ray: origin `C = cam.pos`, unit direction `D` through the pixel
     centre. Beam axis: origin `P = lamp`, unit direction `B = dir`.
  2. Closest approach of the two lines: `w = C - P`, `b = dot(D, B)`,
     `d = dot(D, w)`, `e = dot(B, w)`, `den = Math.max(1e-4, 1 - b * b)`,
     `s = (b * e - d) / den` (distance along the view ray),
     `u = (e - b * d) / den` (distance along the beam).
  3. Clamp `u` to `0..length`, then recompute `s = Math.max(0, b * u - d)`
     (the nearest point on the view ray to that beam point). Skip the pixel
     when `s <= cam.near`.
  4. `gap` = distance between `C + s * D` and `P + u * B`. Beam radius there:
     `r = radius0 + u * spread`.
  5. Brightness = `strength * Math.exp(-(gap * gap) / (r * r)) * thick * fade` with
     `thick = Math.min(6, 1 / Math.sqrt(den))` (a view ray nearly along the
     beam passes through more lit air: this is the flare when the beam points
     at the camera) and `fade = (1 - u / length)` squared, times `0.55`.
  6. Add `colour * brightness` to the pixel.
  Speed: first find the screen bounding box of the beam (project points along
  the axis every `length / 32` metres with their radius times `cam.focal / depth`,
  skipping points behind the camera; if the beam passes within `4 * r` of the
  camera or any axis point is behind the camera, use the whole screen), and
  loop only over that box. No arrays allocated per pixel.
- `drawGlow(buf, cam, pos, opts)` with `opts = { strength, radius = 3, colour = [255, 230, 170], minPixels = 5, maxPixels = 220 }`:
  an additive round glow centred on the projection of world point `pos`.
  Does nothing if `pos` is behind the camera or `strength <= 0`.
  `R = clamp(radius * cam.focal / depth, minPixels, maxPixels)` pixels;
  for a pixel at distance `q` (in pixels) from the centre, brightness =
  `strength * (Math.exp(-(q * q) / (0.08 * R * R)) + 0.35 / (1 + (q / (0.5 * R)) ** 2))`,
  drawn out to `q = 6 * R`, faded to exactly 0 at that edge by multiplying
  with `1 - q / (6 * R)`. Add `colour * brightness`.
- `beamFacing(cam, lamp, dir)` -> number 0..1: how directly the beam points at
  the camera: `Math.max(0, dot(dir, normalize([cx - lx, 0, cz - lz])))` raised
  to the power 60. (The scene ticket uses it to scale the lamp glow.)

**tools/preview-beam.js** (Node only): night scene exactly as light-3 in
tools/preview-light.js (if that file does not exist, as sea-3 in
tools/preview-sea.js with the throwaway shade), camera
`pos [-10, 8, -160], target [30, 42, 0], fov 40`, then beam and glow on top.
Five 1280x720 PNGs `out/beam-1.png` .. `out/beam-5.png` with the beam turned to
0, 72, 144, 216 and 288 degrees from the direction lamp-to-camera (so beam-1
points straight at the camera), `strength 1`, and
`drawGlow(buf, cam, LAMP_POS, { strength: 0.9 + 3 * beamFacing(...) , radius: 3 + 40 * beamFacing(...) })`.
Print each render time.

## Done when
- The test command below passes (whole suite).
- test/beam.test.js covers: `drawBeam` and `drawGlow` never make any channel
  darker and never change alpha; `strength 0` changes nothing; a beam pointing
  sideways (across the view) lights a horizontal band: pixels on the projected
  axis are brighter than pixels 80 rows above or below it; brightness along
  that beam falls with distance from the lamp; the same beam pointing at the
  camera gives a much higher total added brightness than pointing sideways;
  a beam pointing directly away behind a camera that looks away from the lamp
  does not throw; `drawGlow` is brightest at the projected centre, round
  (same value left/right/up/down at equal distance), and exactly unchanged
  beyond `6 * R`; `beamFacing` is 1 when pointing at the camera, 0 when
  pointing away, and below 0.1 at 20 degrees off; every call on 1280x720
  takes under 250 ms; the same call twice from the same start gives the same bytes.
- `node tools/preview-beam.js` writes the five PNGs. The boss looks at them:
  the beam must read as a soft-edged shaft that narrows towards the lamp and
  fades with length, in correct perspective for each angle, with a strong
  flare in beam-1 and no hard box edges anywhere.

## Test
```
./test.sh
node tools/preview-beam.js
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Look at your own preview PNGs before reporting, if you can.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
