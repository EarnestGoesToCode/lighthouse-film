Status: in progress (qwen-1)

# T-017: Wire the beam's light on the water into the frame

## Goal
T-014 added `drawSeaGlint` and nothing calls it. Put it in the frame: as the
beam sweeps over the sea the water lights up under it, and at the end of the
film, when the beam comes round towards the camera, a glitter path runs in
towards the viewer. This ticket does NOT touch src/seaglint.js, src/sea.js
or src/surf.js.

## Files this ticket may touch
- src/scene.js
- src/env.js
- test/scene.test.js
- test/env.test.js

Read first (do not edit): src/seaglint.js (`drawSeaGlint` and its options),
src/timeline.js (`beamAt`), src/sky.js (`duskAt`).

## Spec (use these exact names; other tickets depend on them)
No Node imports in src/. Nothing allocated per frame that can be allocated once.

**src/env.js** — `envAt(frame)` keeps every field it has and gains `glint`,
the options object for `drawSeaGlint` minus the `lamp` (scene.js adds that):
`{ dir, strength, spread: 0.06, colour: [255, 236, 180], reach: 400,
sharpness: 60, sheen: 0.25 }` where `dir` is `beam.dir` (the same vector,
not a copy) and `strength` is `0.85 * beam.strength`, so the water lights up
exactly when the beam does.

**src/scene.js** — `renderLayers(buf, frame, opts)` keeps its options and the
order of every pass it has. One new pass, numbered in the comments like the
rest: straight after `drawSea` and `drawSunSeam` and before the models,
call `drawSeaGlint(buf, cam, env.t, { lamp: LAMP_POS, ...env.glint })`.
It runs only when `opts.beam` is not false, so a frame rendered with
`beam: false` is unchanged — the glint is part of the beam, and the tests
that compare the beam-off path must keep passing.

## Done when
- The test command below passes (whole suite; older tests may be adjusted
  only where these changes legitimately move a number, say which in the report).
- New tests: `envAt(f).glint.dir` is the same array as `envAt(f).beam.dir`;
  `glint.strength` is `0.85 * beam.strength` at an early frame and at a late
  one, and 0 while the beam is still off; the other fields have the values
  above. Scene: a frame rendered with `beam: false` is byte-identical to the
  same frame before this change; a late frame rendered normally differs from
  the same frame with `beam: false` in sea pixels well below the horizon
  (not only where the shaft is); `renderLayers` is still deterministic for
  the same frame twice; one 1280x720 frame still renders in under 1 second.
- `node render.js --frame 760` and `node render.js --frame 895` both write
  their PNG. The boss looks at them: light on the water under the beam, and
  at 895 a glitter path running in towards the camera as the beam swings past.

## Test
```
./test.sh
node render.js --frame 760 && node render.js --frame 895
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Keep moving: the last ticket ran out of time before it could commit.
  Commit as soon as the suite passes, then report.
