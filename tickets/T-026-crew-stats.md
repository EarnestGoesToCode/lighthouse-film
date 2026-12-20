Status: in progress (qwen-1)

# T-026: Crew statistics from the dispatch logs

## Goal
Every dispatch run already leaves a JSONL log in `.crew/<worker>/logs/`
holding one `step_finish` event per model step, each with a token count.
Nobody reads them. Collect them into one `out/stats.json` so the human can
see what the local workers actually did — runs, steps, tokens, hours, which
tickets — without asking anyone. Node only; this ticket touches no src/ file.

## Files this ticket may touch
- crew/stats.mjs
- test/stats.test.js

Read first (do not edit): crew/dispatch.mjs (it writes these logs and
already parses `step_finish`), src/scene.js (`FRAMES`), tickets/TEMPLATE.md.

## Spec (use these exact names; the dashboard ticket depends on this schema)
Node is allowed here. `crew/stats.mjs` exports two pure helpers and runs as
a CLI.

**`readLog(text)`** -> `{ steps, tokensIn, tokensOut, costUsd, firstTs, lastTs }`
for the contents of one JSONL log. Walk the lines; a line that does not
parse as JSON is skipped silently (logs can be cut off mid-write). Every
event with a numeric `timestamp` updates `firstTs` (the smallest) and
`lastTs` (the largest). Every event whose `type` is `"step_finish"` adds 1
to `steps`, `part.tokens.input` to `tokensIn`, `part.tokens.output` to
`tokensOut` and `part.cost` to `costUsd`, each treated as 0 when missing.
With no usable line at all, `firstTs` and `lastTs` are both 0.

**`countStatuses(firstLines)`** -> `{ total, done, inProgress, open }` for an
array of the first lines of ticket files. A line is counted by what follows
`Status:` once trimmed: exactly `done`, a string starting `in progress`, or
anything else as `open`. `total` is the array's length.

**CLI**: `node crew/stats.mjs [--out PATH] [--with-tests]`, default
`--out out/stats.json`. It writes this exact shape:

```
{
  "generatedAt": "<ISO 8601>",
  "workers": [
    { "name": "qwen-1", "runs": 7, "steps": 179, "tokensIn": 730000,
      "tokensOut": 323000, "costUsd": 0, "modelSeconds": 9540,
      "tickets": ["T-012", "T-014"] }
  ],
  "totals": { "runs": 0, "steps": 0, "tokensIn": 0, "tokensOut": 0,
              "costUsd": 0, "modelSeconds": 0 },
  "tickets": { "total": 0, "done": 0, "inProgress": 0, "open": 0 },
  "frames": { "written": 0, "total": 900, "film": false },
  "tests": null,
  "boss": null
}
```

- One entry in `workers` per directory under `.crew/` that has a `logs/`
  folder, sorted by name. `runs` is its number of `*.jsonl` logs;
  `modelSeconds` is the sum over logs of `(lastTs - firstTs) / 1000`,
  rounded; `tickets` is the sorted unique set of `T-NNN` taken from the
  start of each log's filename.
- `totals` sums every worker.
- `tickets` comes from `countStatuses` over the first line of each
  `tickets/T-*.md`.
- `frames.written` counts `out/frame-*.png`; `frames.total` is `FRAMES`
  imported from src/scene.js; `frames.film` is whether `out/film.mp4` exists.
- `tests` stays `null` unless `--with-tests` is given, in which case run
  `./test.sh`, and set `{ "pass": N, "fail": N }` from its summary lines
  (the `# pass N` and `# fail N` lines), or `null` if they cannot be read.
- `boss` is the parsed contents of `.crew/boss.json` when that file exists
  and parses, else `null`. Nothing in this tool writes it: it is where a
  boss of any make records its own cost, which it alone knows.
- Missing `.crew/`, missing `out/` or zero workers are all fine: the file is
  still written, with empty arrays and zeroes.
- It also prints a short plain-text table to stdout, one line per worker
  plus a total, so it is useful on its own.
- Importing the module must render and write nothing. Guard the CLI on
  `process.argv[1]` ending with `stats.mjs`.

## Done when
- The test command below passes (whole suite).
- Tests cover: `readLog` on a handmade JSONL string with two `step_finish`
  events sums steps and both token fields and takes the first and last
  timestamps; a malformed line in the middle is skipped and does not throw;
  missing `tokens`, missing `cost` and missing `timestamp` are treated as 0;
  an empty string gives all zeroes. `countStatuses` counts `Status: done`,
  `Status: in progress (qwen-2)` and `Status: open`, trims whitespace, and
  treats an unknown value as open. Importing the module writes no file.
- `node crew/stats.mjs` writes `out/stats.json` matching the shape above for
  this repo, and `node crew/stats.mjs --with-tests` fills `tests`. Say both
  outputs in the report, including the totals it printed.

## Test
```
./test.sh
node crew/stats.mjs && node crew/stats.mjs --with-tests
```

## Notes from the boss
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
