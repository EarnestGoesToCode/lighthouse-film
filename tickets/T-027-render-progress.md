Status: in progress (qwen-1)

# T-027: The full render reports its progress

## Goal
`node render.js --all` takes about five minutes and says nothing a machine
can read, so nothing can show how far it has got. Have it keep
`out/progress.json` up to date as it works, so the dashboard can be left
open and answer "how many frames so far" at any moment.

## Files this ticket may touch
- render.js
- test/render.test.js

Read first (do not edit): src/scene.js (`FRAMES`), tools/contact-sheet.js
(how it guards its CLI on `process.argv[1]`), tickets/T-028-dashboard.md
(the consumer of this file; the shape below must match it exactly).

## Spec (use these exact names; the dashboard depends on this schema)

**`progressRecord(state)`**, a new pure function exported from render.js.
`state` is `{ startedAt, now, total, written, done = false, film = false }`
where `startedAt` and `now` are epoch milliseconds. It returns

```
{
  "startedAt": "<ISO 8601 of startedAt>",
  "updatedAt": "<ISO 8601 of now>",
  "total": 900,
  "written": 412,
  "framesPerSecond": 3.2,
  "etaSeconds": 153,
  "done": false,
  "film": false
}
```

- `framesPerSecond` is `written / ((now - startedAt) / 1000)`, rounded to
  one decimal. When no time has passed or `written` is 0 it is 0.
- `etaSeconds` is `Math.round((total - written) / framesPerSecond)`, or
  `null` when `framesPerSecond` is 0 or `written >= total`.
- `done` and `film` are passed straight through.

**render.js `--all`** writes `out/progress.json` (JSON, two-space indent)
with `writeFileSync`:
- once before the first frame, with `written: 0`;
- after every 10th frame and after the last frame;
- once more after the loop with `done: true`;
- once more with `film: true` after ffmpeg joins the film successfully. If
  ffmpeg is missing or fails, the last write keeps `film: false` — the
  existing messages and exit codes do not change.
`--frame` and `--stills` do not write it and are otherwise untouched.

**CLI guard.** So the tests can import `progressRecord`, the part of
render.js that parses arguments and renders must run only when the file is
the entry point: guard it on `process.argv[1]` ending with `render.js`, the
way tools/contact-sheet.js does. `node render.js --frame 450`,
`--stills` and `--all` must all behave exactly as before.

## Done when
- The test command below passes (whole suite), including the render tests
  that are already there.
- Tests cover: `progressRecord` with 100 of 900 frames in 50 s gives
  `framesPerSecond` 2 and `etaSeconds` 400; rounding to one decimal;
  `written` 0 gives 0 and `null`; `now === startedAt` gives 0 and `null`;
  `written === total` gives `etaSeconds` null; `done` and `film` pass
  through; the two timestamps are ISO strings of the inputs.
- A test that importing render.js renders nothing and writes no file.
- A test that spawns `node render.js --frame 0` in a temporary `--out`
  directory and sees the PNG written and no `progress.json` beside it.
- `node render.js --all` still writes 900 frames and the film, and leaves
  `out/progress.json` reading `written: 900, done: true, film: true`. Do
  NOT run the full render to prove this — it takes five minutes of the
  dispatch budget. Instead say in the report that you reasoned it through,
  and prove the writing path with a short run: `--all` is the only mode
  that writes the file, so test `progressRecord` and the guard, and leave
  the full run to the boss.

## Test
```
./test.sh
node render.js --frame 450
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
