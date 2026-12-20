Status: in progress (qwen-2)

# T-015: Wire in the setting sun, the ground shadows and the depth-hidden beam

## Goal
T-012 and T-013 added working parts that nothing calls yet. Wire them into
the frame: the sun direction now follows dusk everywhere (sky, sea glitter,
shading, sun seam), the ground gets its contact shadows, long shadows and
window light pools, the beam is hidden where the land is in front of it, and
the lamp flare softens and widens as the beam swings towards the camera.
This ticket does NOT touch src/seaglint.js or any file outside the list.

## Files this ticket may touch
- src/scene.js
- src/env.js
- test/scene.test.js
- test/env.test.js

Read first (do not edit): src/sky.js (`sunDirAt`), src/groundfx.js
(`drawGroundFx`, `sceneDepth`), src/models.js (`occluders`, `windowCentres`),
src/render3d.js (`drawFaces` with `ids`), src/beam.js (`drawBeam` with
`opts.depth`, `drawGlow` with `coreWeight` / `haloWeight`), src/post.js.

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. No `Math.random`. Nothing allocated per frame that
can be allocated once (follow how `layer` is kept between calls).

**src/env.js** — `envAt(frame)` keeps every field it has today and gains two.
- The sun direction is no longer the constant `SUN_DIR`: compute
  `const sunDir = sunDirAt(dusk)` once and use it for `sea.sunDir` and
  `shade.sunDir`. Export nothing new from env.js.
- New field `ground`, the argument for `drawGroundFx`:
  `{ occluders: OCCLUDERS, ao: 0.55, shadowDir, shadowStrength, points }`
  where `OCCLUDERS` is `occluders()` built once at module load;
  `shadowDir` is the normalized horizontal vector pointing away from the sun,
  `normalize2([-sunDir[0], -sunDir[2]])` (a local helper, 2 numbers);
  `shadowStrength` is `0.5 * clamp(1 - dusk / 0.5, 0, 1)`, so the long
  shadows fade out as the sun sets; `points` holds one entry per lit window,
  the same positions, colours and radius as the window entries already built
  for `shade.points` (`strength: 0.9 * v`, `radius: 5`), and NOT the lamp.
  Reuse the window loop rather than writing it twice.
- New field `flare`, for the lamp glow: `{ coreWeight, haloWeight }` with
  `coreWeight = 1 - 0.75 * facing` and `haloWeight = 0.35 + 1.6 * facing`,
  where `facing` is a number 0..1 passed in by scene.js — so make `flare`
  a function instead: `flare(facing)` returning that object. Keep it pure.

**src/scene.js** — `renderLayers(buf, frame, opts)` keeps its options and
its order of passes. Changes:
- `drawSunSeam(buf, cam, dusk)` uses `sunDirAt(dusk)`, not `SUN_DIR`.
- The models pass draws with an ids map: keep a `Uint16Array` of
  `lw * lh` beside `layer`, re-made only when the layer is re-made, and
  `ids.fill(0)` before `drawFaces(layer, cam2, MODELS, makeShade(env.shade), ids)`.
- Straight after that call, and before `compositeLayer`, run
  `drawGroundFx(layer, cam2, MODELS, ids, env.ground)`, so the ground fx are
  antialiased with everything else.
- Then fill a `Float32Array` of `lw * lh`, kept the same way, with
  `sceneDepth(cam2, MODELS, ids, depth)`, and pass
  `depth: { data: depth, width: lw, height: lh }` to `drawBeam` (k = 2).
  When `opts.models` is false there is no ids map and no depth: pass no
  `depth` to `drawBeam`, and skip the ground pass.
- The lamp `drawGlow` call spreads `...env.flare(facing)` into its options,
  keeping the `strength` and `radius` it has today.

## Done when
- The test command below passes (whole suite; older tests may be adjusted
  only where these changes legitimately move a number, say which in the report).
- New tests: `envAt(0).sea.sunDir` equals `sunDirAt(duskAt(0))` and
  `envAt(880).sea.sunDir[1]` is negative; `shade.sunDir` is the same vector;
  `ground.occluders` has 4 entries; `ground.shadowDir` is unit length and
  points away from the sun (its dot with `[sunDir[0], sunDir[2]]` is
  negative); `ground.shadowStrength` is 0.5 at frame 0 and 0 late in the
  film; `ground.points` is empty before any window is lit and has one entry
  per lit window later; `flare(0)` is `{ coreWeight: 1, haloWeight: 0.35 }`
  and `flare(1)` has a smaller core and a bigger halo.
  Scene: a frame rendered with `models: false` is byte-identical to the same
  frame before this change (keep a case that exercises that path);
  `renderLayers` is deterministic — the same frame twice gives the same
  bytes; rendering frame 450 then frame 700 gives the same bytes for 700 as
  rendering 700 on its own (nothing leaks between frames through the kept
  ids and depth arrays); one 1280x720 frame still renders in under 1 second.
- `node render.js --frame 120`, `--frame 450` and `--frame 820` all write
  their PNG. The boss looks at them: at 120 a low sun with shadows reaching
  away from it; at 450 the sun gone and the shadows gone with it; at 820 the
  beam cut off where the cliff crosses it, warm pools under the lit windows,
  and a soft wide flare when the beam comes round towards the camera.

## Test
```
./test.sh
node render.js --frame 120 && node render.js --frame 450 && node render.js --frame 820
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
