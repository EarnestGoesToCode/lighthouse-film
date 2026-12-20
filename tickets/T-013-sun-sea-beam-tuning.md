Status: in progress (qwen-2)

# T-013: Setting sun, calmer far sea, beam hidden behind land, softer flare

## Goal
Four fixes found by looking at the first full stills. (1) The sun is a big
flat disc that never sets: make it small and let it sink below the horizon.
(2) Fine wave stripes shimmer in the middle distance: fade them earlier.
(3) The beam shows through the cliff: let it be hidden by a scene depth
buffer. (4) The lamp flare is a hard white ball: allow a softer, wider flare.
This ticket does NOT touch src/scene.js or src/env.js (a later ticket wires
the new options in).

## Files this ticket may touch
- src/sky.js
- src/sea.js
- src/beam.js
- test/sky.test.js
- test/sea.test.js
- test/beam.test.js

Read first (do not edit): src/scene.js, src/env.js (to see how these are called).

## Spec (use these exact names; other tickets depend on them)
Everything that exists keeps working with the same arguments: all new
arguments are optional and default to today's behaviour unless said otherwise.

**src/sky.js**
- `sunDirAt(dusk)` -> normalized world vector. Same compass direction as
  today's `SUN_DIR` (x : z = -0.35 : 1), elevation angle going from +1.6
  degrees at `dusk = 0` to -4 degrees at `dusk >= 0.55`:
  `elevDeg = 1.6 - 5.6 * smoothstep(0, 0.55, dusk)`. With `h = Math.hypot(0.35, 1)`:
  `normalize([-0.35 / h * cos(elev), sin(elev), 1 / h * cos(elev)])`.
- `SUN_DIR` stays exported and equals `sunDirAt(0)`.
- `sunGlow(gdot, elev, dusk)`: the disc term becomes `Math.pow(gdot, 3000)`
  (was 900): a small sun. The wide halo term and the strength are unchanged.
- `drawSky(buf, cam, dusk)` uses `sunDirAt(dusk)` for the glow, so the disc
  sinks into the horizon and is gone, leaving only the wide afterglow.

**src/sea.js**
- Distance fade of each wave's slope becomes
  `clamp((length / footprint - 3) / 9, 0, 1)` (was `clamp(length / (4 * footprint), 0, 1)`):
  a wave is fully shown only when one wavelength covers 12 or more pixels and
  is gone below 3 pixels. Nothing else changes.

**src/beam.js**
- `drawBeam` gets an optional `opts.depth = { data, width, height }`: `data` is
  a `Float32Array` of scene distances along each pixel's view ray (`Infinity`
  = nothing there), for an image `k = depth.width / buf.width` times the size
  of `buf` (`k` is 1 or 2). For pixel `(px, py)` read
  `depth.data[(py * k + (k >> 1)) * depth.width + px * k + (k >> 1)]`. Multiply the
  pixel's brightness by `clamp((sceneDepth - s) / 4 + 1, 0, 1)` where `s` is the
  distance along the view ray to the beam point (step 3 of the old ticket):
  beam points behind the scene vanish, with a soft 4 m edge. Without
  `opts.depth` nothing changes.
- `drawGlow` gets optional `opts.coreWeight = 1` and `opts.haloWeight = 0.35`:
  brightness = `strength * (coreWeight * Math.exp(-(q * q) / (0.08 * R * R)) + haloWeight / (1 + (q / (0.5 * R)) ** 2))`
  times the same edge fade as before. Defaults give exactly today's result.

## Done when
- The test command below passes (whole suite; older tests may be adjusted
  only where these changes legitimately move a number, say which in the report).
- New tests: `sunDirAt` is unit length for dusk 0, 0.2, 0.5, 1; its y is
  positive at dusk 0 and negative at dusk 0.4; `SUN_DIR` equals `sunDirAt(0)`;
  x / z stays -0.35 at every dusk; in a sky drawn at dusk 0 the pixels brighter
  than 250 in all channels number fewer than 6000 (small sun); at dusk 0.45 the
  brightest sky pixel is in the row just above the horizon (disc has set).
  Sea: with a camera 6 m up, a row 12 pixels below the horizon has a lower
  brightness standard deviation than before the change would give: assert it
  is below 6; the bottom row still has a standard deviation above 10.
  Beam: with `opts.depth` all `Infinity` the result is identical to no depth;
  with all depths 1 (everything in front) nothing is drawn; with depth 1 on
  the left half and `Infinity` on the right half only the right half
  changes; `k = 2` depth buffers work (same test at double size); `drawGlow`
  with `coreWeight: 0` is dimmer at the centre than the default and equal to
  the halo formula there; defaults give byte-identical output to before.
- No preview needed. The boss checks the stills after the wiring ticket.

## Test
```
./test.sh
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
