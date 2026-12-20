Status: in progress (qwen-2)

# T-022: Wire the rock detail into the frame

## Goal
T-019 added `drawRockFx` and nothing calls it: in the film the cliff is
still a flat brown wall of big triangles. Put the rock pass in the frame,
under the shadows, so the headland reads as rock. This ticket does NOT touch
src/rockfx.js, src/clouds.js, src/surf.js or src/groundfx.js.

## Files this ticket may touch
- src/scene.js
- src/env.js
- test/scene.test.js
- test/env.test.js

Read first (do not edit): src/rockfx.js (`drawRockFx` and its options),
src/scene.js's models pass (how `drawGroundFx` and `drawSurf` are already
called on the 2x layer with the ids).

## Spec (use these exact names and numbers)
No Node imports in src/. Nothing allocated per frame that can be allocated once.

**src/env.js** — `envAt(frame)` keeps every field it has and gains `rock`,
the options object for `drawRockFx`:
`{ strength: 0.55, scale: 0.35, steep: 0.5, strataScale: 1.3, mottle: 0.6 }`.
It does not change over the film, so build it once at module load as a
frozen constant `ROCK` and return that same object every frame.

**src/scene.js** — `renderLayers(buf, frame, opts)` keeps its options and
the order of every pass it has. One new call inside the `if (models)` block,
on the 2x layer with the ids, straight after `drawFaces` and BEFORE
`drawGroundFx`, so the contact shadows and the light pools darken and light
the textured rock rather than the other way round:
`drawRockFx(layer, cam2, MODELS, ids, env.rock)`.
Nothing else moves.

## Done when
- The test command below passes (whole suite). Scene tests that pin frame
  bytes or hashes move for every frame that draws models — re-measure them
  and say in the report which values you changed. Do NOT change a test that
  does not involve the models pass.
- New tests: `envAt(0).rock` has the five fields with the values above;
  `envAt(0).rock` is the very same object as `envAt(500).rock` (built once);
  it is frozen (`Object.isFrozen`). Scene: a frame rendered with
  `models: false` is byte-identical to the same frame before this change; a
  frame rendered normally differs from `models: false` in rows on the cliff
  face; `renderLayers` is still deterministic for the same frame twice; one
  1280x720 frame still renders in under 1 second (say the measured time in
  the report).
- `node render.js --frame 300` and `node render.js --frame 820`. The boss
  looks at 300: the cliff face broken up with mottling and soft banding,
  the mesh triangles no longer the first thing the eye lands on, the grass
  on top and the buildings untouched.

## Test
```
./test.sh
node render.js --frame 300 && node render.js --frame 820
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
