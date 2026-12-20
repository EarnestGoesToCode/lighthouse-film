Status: in progress (qwen-1)

# T-030: The boss is called the director

## Goal
These are films. The person in the chair is a director, not a boss. Rename
the role everywhere it appears — the contract, the kickoff, the readme, the
cost file, the stats field and the dashboard section — so one word is used
throughout. No behaviour changes.

## Files this ticket may touch
- AGENTS.md
- CLAUDE.md
- KICKOFF.txt
- README.md
- BRIEF.md
- crew/stats.mjs
- dashboard.html
- test/stats.test.js
- test/dashboard.test.js

Read first (do not edit): crew/dispatch.mjs, tickets/TEMPLATE.md.

## Spec
- Every use of "boss" as the role becomes "director", in prose and in code,
  including headings, comments and variable names. Keep the sentences
  otherwise as they are: this is a rename, not a rewrite.
- `.crew/boss.json` becomes `.crew/director.json`. `crew/stats.mjs` reads
  the new name and the `boss` key in `out/stats.json` becomes `director`.
  Read only the new filename — the old one is not supported and does not
  need a fallback.
- `dashboard.html`'s "Boss" heading becomes "Director" and it reads
  `stats.director`.
- `tickets/TEMPLATE.md` keeps its `## Notes from the boss` heading as
  `## Notes from the director`. Tickets already written are history: leave
  every file in tickets/ alone except TEMPLATE.md, which is not on your
  file list — so do NOT touch tickets/ at all. The director will handle it.
- `AGENTS.md` keeps its structure and every rule. Only the word changes.
  The sentence about what the role must be able to do, and the sentence
  that no agent can measure its own cost from inside, both stay.

## Done when
- The test command below passes (whole suite). `test/stats.test.js` and
  `test/dashboard.test.js` mention the old name — update only what the
  rename moves, and say in the report which assertions you changed.
- `grep -rin '\bboss\b' AGENTS.md CLAUDE.md KICKOFF.txt README.md BRIEF.md
  crew/ dashboard.html src/ test/ tools/ render.js index.html` finds
  nothing. Say what it found in the report, and note that tickets/ is
  excluded on purpose.
- `node crew/stats.mjs` still writes `out/stats.json`, now with a
  `director` key, and the key is `null` when `.crew/director.json` is
  absent.
- A test that `dashboard.html` references `director` and not `boss`.

## Test
```
./test.sh
node crew/stats.mjs
```

## Notes from the boss
- Prose and two small code spots. Change no rendering code.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
