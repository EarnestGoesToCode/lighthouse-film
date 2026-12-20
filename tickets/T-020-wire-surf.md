Status: in progress (qwen-1)

# T-020: Wire the surf into the frame

## Goal
T-016 added `drawSurf` and nothing calls it: in the film the sea still meets
the rock in a hard dark line. Put the surf in the frame, lit for the time of
day — bright and slightly warm while the sun is still up, dimmer and cooler
once night falls. This ticket does NOT touch src/surf.js, src/rockfx.js,
src/sea.js or src/groundfx.js.

## Files this ticket may touch
- src/scene.js
- src/env.js
- test/scene.test.js
- test/env.test.js

Read first (do not edit): src/surf.js (`drawSurf` and its options),
src/groundfx.js (how `drawGroundFx` is already called on the 2x layer with
the ids), src/color.js (`mixColor`).

## Spec (use these exact names and numbers)
No Node imports in src/. Nothing allocated per frame that can be allocated once.

**src/env.js** — `envAt(frame)` keeps every field it has and gains `surf`,
the options object for `drawSurf` minus the `t` (scene.js adds that):
`{ level: 0, band: 1.4, drop: 0.45, texScale: 2.5, strength, colour }`
where `strength = 0.9 - 0.45 * dusk` and
`colour = mixColor([250, 244, 236], [198, 212, 226], dusk)` — the foam is
lit by the sky, so it cools and dims as the light goes.

**src/scene.js** — `renderLayers(buf, frame, opts)` keeps its options and
the order of every pass it has. One new call inside the `if (models)` block,
on the 2x layer with the ids, straight after `drawGroundFx` and before
`compositeLayer`, so the foam is antialiased with everything else:
`drawSurf(layer, cam2, MODELS, ids, { t: env.t, ...env.surf })`.
Nothing else moves; the `sceneDepth` call stays where it is.

## Done when
- The test command below passes (whole suite). Scene tests that pin frame
  bytes or hashes move for every frame that draws models — re-measure them
  and say in the report which values you changed. Do NOT change a test that
  does not involve the models pass.
- New tests: `envAt(0).surf.strength` is 0.9 and a late frame's is lower;
  `surf.colour` at frame 0 is the warm end and at a late frame is closer to
  the cool one (compare the blue channel against the red); the other fields
  have the values above. Scene: a frame rendered with `models: false` is
  byte-identical to the same frame before this change; a frame rendered
  normally differs from `models: false` in rows near the waterline;
  `renderLayers` is still deterministic for the same frame twice; one
  1280x720 frame still renders in under 1 second (say the measured time in
  the report).
- `node render.js --frame 200` and `node render.js --frame 700`. The boss
  looks at 200: white water along the foot of the headland, broken up, not
  a painted line, and no foam anywhere the rock does not meet the sea.

## Test
```
./test.sh
node render.js --frame 200 && node render.js --frame 700
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
