Status: in progress (qwen-1)

# T-024: Wire the clouds into the frame

## Goal
T-021 added `drawClouds` and nothing calls it: the film's sky is still an
empty gradient. Put the clouds in the frame, lit for the time of day — warm
and bright over the sunset, cooling and dimming into the night sky so the
stars still read through them. This ticket does NOT touch src/clouds.js,
src/sky.js, src/rockfx.js or src/surf.js.

## Files this ticket may touch
- src/scene.js
- src/env.js
- test/scene.test.js
- test/env.test.js

Read first (do not edit): src/clouds.js (`drawClouds` and its options),
src/sky.js (`drawSky`, `sunDirAt`), src/color.js (`mixColor`).

## Spec (use these exact names and numbers)
No Node imports in src/. Nothing allocated per frame that can be allocated once.

**src/env.js** — `envAt(frame)` keeps every field it has and gains
`clouds`, the options object for `drawClouds`:
`{ dusk, sunDir, height: 900, scale: 0.0016, cover: 0.52, soft: 0.16,
wind: 7, far: 9000, opacity, lit, dark }` where `sunDir` is the same
`sunDirAt(dusk)` vector the rest of `envAt` already computes (not a second
call), and
- `opacity = 0.85 - 0.35 * dusk`
- `lit = mixColor([255, 196, 150], [118, 120, 152], dusk)`
- `dark = mixColor([86, 74, 104], [26, 28, 44], dusk)`

**src/scene.js** — `renderLayers(buf, frame, opts)` keeps its options and
the order of every pass it has. One new call, straight after `drawSky` and
before `drawSea`, numbered in the comments like the rest:
`drawClouds(buf, cam, env.t, env.clouds)`. It is part of the sky, so it is
not behind any of the `opts` switches. Renumber the later comments.

## Done when
- The test command below passes (whole suite). Every scene test that pins
  frame bytes or hashes moves, including the `models: false` ones, because
  the clouds are in the sky on every path — re-measure them all and say in
  the report which values you changed and that you checked each one is
  stable across two renders.
- New tests: `envAt(0).clouds.sunDir` is the same vector as
  `envAt(0).sea.sunDir`; `opacity` is 0.85 at frame 0 and lower late;
  `lit` at frame 0 is the warm colour and at a late frame its red minus its
  blue is smaller; the other fields have the values above. Scene: the sky
  of a frame (a row well above the horizon) differs from the same frame
  before this change; `renderLayers` is still deterministic for the same
  frame twice; one 1280x720 frame still renders in under 1 second — say the
  measured time in the report, since this is the last pass to be added and
  the budget matters.
- `node render.js --frame 60`, `--frame 450` and `--frame 870`. The boss
  looks at 60: cloud bands over the sunset, warm near the sun, crowding
  towards the horizon, with the headland and the sea unchanged underneath.

## Test
```
./test.sh
node render.js --frame 60 && node render.js --frame 450 && node render.js --frame 870
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
