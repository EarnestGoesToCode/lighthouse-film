Status: open

> **STOPPED — do not dispatch.** Eisley stopped this ticket on 2026-12-20,
> 22 minutes in, before it had committed anything. 60 fps and the shutter
> move to the train film instead, where they are brief requirements from
> the start rather than a retrofit. This file is kept as the record of the
> design: src/film.js as the one home for FPS and FRAMES, the timeline
> keyed on seconds and normalized progress, and the test that proves the
> shot did not move. The train film's T-001 carries that design forward.
> The lighthouse film stays at 30 fps and 900 frames.

# T-031: 60 frames a second, and one source of truth for timing

## Goal
The film is choppy. It runs at 30 fps, and a slow drifting camera with a
sweeping beam strobes at that rate. Double the temporal resolution: 60 fps,
1800 frames, the same 30 seconds of film. Nothing about the shot changes —
the camera is in the same place at the same second, the beam points the
same way, the lights come on at the same moment.

That only works if the timeline is resolution-independent, and right now it
is not: `FPS` and `FRAMES` are declared in src/scene.js and declared again
in src/timeline.js, and src/sky.js hardcodes 899. Fix that first, then
change the numbers in one place.

## Files this ticket may touch
- src/film.js
- src/scene.js
- src/timeline.js
- src/sky.js
- render.js
- test/film.test.js
- test/scene.test.js
- test/timeline.test.js
- test/sky.test.js
- test/render.test.js
- test/env.test.js
- test/beam.test.js
- test/camera.test.js
- test/groundfx.test.js

Read first (do not edit): src/player.js, tools/contact-sheet.js,
crew/stats.mjs (three more readers of `FRAMES` that must keep working
untouched).

## Spec (use these exact names)
No Node imports in src/. src/film.js must import nothing at all, so that
anything may import it without a cycle.

**src/film.js**, new and tiny:
```
export const FPS = 60;
export const FRAMES = 1800;
export const DURATION = FRAMES / FPS;   // 30
```

**src/scene.js** keeps `WIDTH` and `HEIGHT` as its own, and re-exports the
other two so every existing importer keeps working unchanged:
`export { FPS, FRAMES } from './film.js';`

**src/timeline.js** imports `FPS` and `FRAMES` from film.js and deletes its
own copies. Every function keeps its name, its arguments and its meaning in
**seconds**: `timeAt(frame)` is still `frame / FPS`, `BEAM_PERIOD` is still
7.5 seconds, `cameraAt` still eases over the whole film through
`frame / (FRAMES - 1)`, and `beamAt` still ends pointing at the camera on
the last frame. Fractional frames keep working.

**src/sky.js**: `duskAt(frame)` imports `FRAMES` from film.js and becomes
`smoothstep(0, 1, clamp(frame / (FRAMES - 1), 0, 1))`. Delete the comment
about 899 being hardcoded.

**render.js**: `--stills` must not hold frame numbers of its own. Derive
them from `FRAMES`: `[0, 1/3, 2/3, 1]` of `FRAMES - 1`, each rounded. The
ffmpeg join already passes `String(FPS)`, so it follows by itself — check
that it does and say so in the report.

**Everything else** reads `FRAMES` from scene.js already and must not be
touched.

## Done when
- The test command below passes (whole suite). Many tests pin a frame
  number, a frame count or a frame's bytes, and at 60 fps the same moment
  of film is a different frame index: frame 300 of the old film is frame
  600 of this one. Go through them, keep each test's *intent*, and move the
  numbers. Say in the report, in a list, every value you changed and why.
  Do not weaken a test to make it pass.
- New `test/film.test.js`: `FPS` is 60, `FRAMES` is 1800, `DURATION` is
  exactly 30, and `FRAMES / FPS` is an integer number of seconds.
- New tests that the timeline is resolution-independent, which are the real
  point of this ticket: `timeAt(FRAMES - 1)` is within one frame of
  `DURATION`; `duskAt(0)` is 0 and `duskAt(FRAMES - 1)` is 1;
  `cameraAt(0).pos` and `cameraAt(FRAMES - 1).pos` are unchanged from the
  values the old test pinned, because the shot has not moved — only how
  often it is sampled; the camera's step between consecutive frames is now
  roughly half what it was, so assert it is under 0.6 metres everywhere.
- A frame rendered at the same *second* looks the same as before: render
  the old frame 450 (15.0 s) as the new frame 900 and assert it is
  byte-identical to a PNG of the old frame 450. Generate that reference
  from the current code before you change anything, keep it as a small
  fixture or as a pinned hash, and say in the report how you did it. This
  is the test that proves the shot did not move.
- `node render.js --all` is NOT to be run by you: it is now 1800 frames and
  would eat the dispatch budget. The director runs it.

## Test
```
./test.sh
node render.js --frame 900 && node render.js --stills
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
